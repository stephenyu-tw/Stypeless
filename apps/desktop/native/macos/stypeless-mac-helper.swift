import AppKit
import ApplicationServices
import Carbon.HIToolbox
import Foundation

/// Clean-room resident helper for Stypeless. Speaks newline-delimited JSON on stdin/stdout.
/// Commands: ping, paste, context, watchPtt, unwatchPtt, checkAccessibility, quit.

private let helperVersion = "1.0.1"
private let maxStdinLineBytes = 65_536
private let maxTitleChars = 500
private let maxSelectedChars = 2_000
private let axTimeoutSeconds: Float = 0.2

private struct HotkeySpec {
  var command = false
  var control = false
  var option = false
  var shift = false
  var keyCode: CGKeyCode = 49
}

private final class HelperState {
  var eventTap: CFMachPort?
  var runLoopSource: CFRunLoopSource?
  var hotkey = HotkeySpec()
  var watching = false
  var comboHeld = false
  var keyDown = false
}

private let state = HelperState()
private let stdoutLock = NSLock()

private func writeJSON(_ object: [String: Any]) {
  guard JSONSerialization.isValidJSONObject(object),
        let data = try? JSONSerialization.data(withJSONObject: object, options: []),
        var line = String(data: data, encoding: .utf8)
  else { return }
  line.append("\n")
  stdoutLock.lock()
  FileHandle.standardOutput.write(Data(line.utf8))
  stdoutLock.unlock()
}

private func reply(id: Any?, ok: Bool, extra: [String: Any] = [:]) {
  var payload: [String: Any] = ["ok": ok]
  if let id { payload["id"] = id }
  for (key, value) in extra { payload[key] = value }
  writeJSON(payload)
}

private func emit(_ event: String, extra: [String: Any] = [:]) {
  var payload: [String: Any] = ["event": event]
  for (key, value) in extra { payload[key] = value }
  writeJSON(payload)
}

private func axTrusted(prompt: Bool) -> Bool {
  let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: prompt] as CFDictionary
  return AXIsProcessTrustedWithOptions(options)
}

private func cap(_ text: String, _ limit: Int) -> String {
  if text.count <= limit { return text }
  return String(text.prefix(limit))
}

private func asElement(_ value: AnyObject?) -> AXUIElement? {
  guard let value else { return nil }
  guard CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
  return unsafeBitCast(value, to: AXUIElement.self)
}

private func keyCode(for raw: String) -> CGKeyCode? {
  let key = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
  let map: [String: CGKeyCode] = [
    "space": 49, "return": 36, "enter": 36, "tab": 48, "escape": 53, "esc": 53,
    "delete": 51, "backspace": 51, "up": 126, "down": 125, "left": 123, "right": 124,
    "a": 0, "b": 11, "c": 8, "d": 2, "e": 14, "f": 3, "g": 5, "h": 4, "i": 34,
    "j": 38, "k": 40, "l": 37, "m": 46, "n": 45, "o": 31, "p": 35, "q": 12,
    "r": 15, "s": 1, "t": 17, "u": 32, "v": 9, "w": 13, "x": 7, "y": 16, "z": 6,
    "0": 29, "1": 18, "2": 19, "3": 20, "4": 21, "5": 23, "6": 22, "7": 26,
    "8": 28, "9": 25, "f1": 122, "f2": 120, "f3": 99, "f4": 118, "f5": 96,
    "f6": 97, "f7": 98, "f8": 100, "f9": 101, "f10": 109, "f11": 103, "f12": 111,
  ]
  return map[key]
}

private func parseHotkey(_ accelerator: String) -> HotkeySpec? {
  var spec = HotkeySpec()
  var foundKey = false
  for part in accelerator.split(separator: "+") {
    let token = part.trimmingCharacters(in: .whitespacesAndNewlines)
    switch token.lowercased() {
    case "command", "cmd", "meta", "super", "commandorcontrol", "cmdorctrl":
      spec.command = true
    case "control", "ctrl":
      spec.control = true
    case "alt", "option":
      spec.option = true
    case "shift":
      spec.shift = true
    default:
      guard let code = keyCode(for: token) else { return nil }
      spec.keyCode = code
      foundKey = true
    }
  }
  return foundKey ? spec : nil
}

private func flagsMatch(_ flags: CGEventFlags, spec: HotkeySpec) -> Bool {
  let command = flags.contains(.maskCommand)
  let control = flags.contains(.maskControl)
  let option = flags.contains(.maskAlternate)
  let shift = flags.contains(.maskShift)
  return command == spec.command && control == spec.control && option == spec.option && shift == spec.shift
}

private func modifiersStillHeld(_ flags: CGEventFlags, spec: HotkeySpec) -> Bool {
  if spec.command && !flags.contains(.maskCommand) { return false }
  if spec.control && !flags.contains(.maskControl) { return false }
  if spec.option && !flags.contains(.maskAlternate) { return false }
  if spec.shift && !flags.contains(.maskShift) { return false }
  return true
}

private func comboStillHeld() -> Bool {
  let spec = state.hotkey
  let keyHeld = CGEventSource.keyState(.combinedSessionState, key: spec.keyCode)
  let flags = CGEventSource.flagsState(.combinedSessionState)
  return keyHeld && modifiersStillHeld(flags, spec: spec)
}

private func releaseHeldComboIfNeeded() {
  guard state.comboHeld else { return }
  if comboStillHeld() { return }
  state.comboHeld = false
  state.keyDown = false
  emit("ptt-up")
}

private func postPaste() -> Bool {
  guard axTrusted(prompt: false) else { return false }
  let source = CGEventSource(stateID: .hidSystemState)
  let keyDown = CGEvent(keyboardEventSource: source, virtualKey: 9, keyDown: true)
  let keyUp = CGEvent(keyboardEventSource: source, virtualKey: 9, keyDown: false)
  keyDown?.flags = .maskCommand
  keyUp?.flags = .maskCommand
  keyDown?.post(tap: .cghidEventTap)
  keyUp?.post(tap: .cghidEventTap)
  return keyDown != nil && keyUp != nil
}

private func axString(_ element: AXUIElement, _ attribute: String) -> String {
  var value: AnyObject?
  let result = AXUIElementCopyAttributeValue(element, attribute as CFString, &value)
  guard result == .success else { return "" }
  if let text = value as? String { return text }
  return ""
}

private func isSecureField(role: String, subrole: String) -> Bool {
  let haystack = "\(role) \(subrole)".lowercased()
  return haystack.contains("secure") || haystack.contains("password")
}

private func focusedContext() -> [String: Any] {
  let trusted = axTrusted(prompt: false)
  let app = NSWorkspace.shared.frontmostApplication
  var payload: [String: Any] = [
    "appName": cap(app?.localizedName ?? "", 200),
    "bundleId": cap(app?.bundleIdentifier ?? "", 200),
    "windowTitle": "",
    "role": "",
    "subrole": "",
    "selectedText": "",
    "trusted": trusted,
    "source": trusted ? "ax" : "workspace",
  ]
  guard trusted, let pid = app?.processIdentifier else { return payload }

  let appElement = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(appElement, axTimeoutSeconds)
  var focusedWindow: AnyObject?
  if AXUIElementCopyAttributeValue(appElement, kAXFocusedWindowAttribute as CFString, &focusedWindow) == .success,
     let window = asElement(focusedWindow) {
    AXUIElementSetMessagingTimeout(window, axTimeoutSeconds)
    payload["windowTitle"] = cap(axString(window, kAXTitleAttribute as String), maxTitleChars)
  }

  var focused: AnyObject?
  if AXUIElementCopyAttributeValue(appElement, kAXFocusedUIElementAttribute as CFString, &focused) == .success,
     let element = asElement(focused) {
    AXUIElementSetMessagingTimeout(element, axTimeoutSeconds)
    let role = axString(element, kAXRoleAttribute as String)
    let subrole = axString(element, kAXSubroleAttribute as String)
    payload["role"] = cap(role, 120)
    payload["subrole"] = cap(subrole, 120)
    if !isSecureField(role: role, subrole: subrole) {
      let selected = axString(element, kAXSelectedTextAttribute as String)
      if !selected.isEmpty { payload["selectedText"] = cap(selected, maxSelectedChars) }
    }
  }
  return payload
}

private func handleTap(proxy: CGEventTapProxy, type: CGEventType, event: CGEvent, refcon: UnsafeMutableRawPointer?) -> Unmanaged<CGEvent>? {
  if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
    if let tap = state.eventTap { CGEvent.tapEnable(tap: tap, enable: true) }
    releaseHeldComboIfNeeded()
    return Unmanaged.passUnretained(event)
  }
  guard state.watching else { return Unmanaged.passUnretained(event) }

  let flags = event.flags
  let keyCode = CGKeyCode(event.getIntegerValueField(.keyboardEventKeycode))
  let spec = state.hotkey

  if type == .keyDown && keyCode == spec.keyCode && flagsMatch(flags, spec: spec) {
    if !state.comboHeld {
      state.comboHeld = true
      state.keyDown = true
      emit("ptt-down")
    }
    return nil
  }

  if type == .keyUp && keyCode == spec.keyCode && state.comboHeld {
    state.keyDown = false
    state.comboHeld = false
    emit("ptt-up")
    return nil
  }

  if type == .flagsChanged && state.comboHeld && !modifiersStillHeld(flags, spec: spec) {
    state.comboHeld = false
    state.keyDown = false
    emit("ptt-up")
  }

  return Unmanaged.passUnretained(event)
}

private func stopWatching() {
  let wasHeld = state.comboHeld
  state.watching = false
  state.comboHeld = false
  state.keyDown = false
  if let tap = state.eventTap {
    CGEvent.tapEnable(tap: tap, enable: false)
  }
  if let source = state.runLoopSource {
    CFRunLoopRemoveSource(CFRunLoopGetMain(), source, .commonModes)
  }
  state.eventTap = nil
  state.runLoopSource = nil
  if wasHeld { emit("ptt-up") }
}

private func startWatching(accelerator: String) -> Bool {
  stopWatching()
  guard let spec = parseHotkey(accelerator) else { return false }
  state.hotkey = spec
  let mask =
    (1 << CGEventType.keyDown.rawValue) |
    (1 << CGEventType.keyUp.rawValue) |
    (1 << CGEventType.flagsChanged.rawValue)
  guard let tap = CGEvent.tapCreate(
    tap: .cgSessionEventTap,
    place: .headInsertEventTap,
    options: .defaultTap,
    eventsOfInterest: CGEventMask(mask),
    callback: handleTap,
    userInfo: nil
  ) else { return false }

  let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
  CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
  CGEvent.tapEnable(tap: tap, enable: true)
  state.eventTap = tap
  state.runLoopSource = source
  state.watching = true
  return true
}

private func handleCommand(_ object: [String: Any]) {
  let id = object["id"]
  let cmd = String(describing: object["cmd"] ?? "")
  switch cmd {
  case "ping":
    reply(id: id, ok: true, extra: ["version": helperVersion, "trusted": axTrusted(prompt: false)])
  case "checkAccessibility":
    let prompt = (object["prompt"] as? Bool) ?? false
    reply(id: id, ok: true, extra: ["trusted": axTrusted(prompt: prompt)])
  case "paste":
    if postPaste() {
      reply(id: id, ok: true)
    } else {
      reply(id: id, ok: false, extra: ["error": axTrusted(prompt: false) ? "paste_failed" : "accessibility_denied"])
    }
  case "context":
    DispatchQueue.global(qos: .userInitiated).async {
      let context = focusedContext()
      reply(id: id, ok: true, extra: ["context": context])
    }
  case "watchPtt":
    let hotkey = String(describing: object["hotkey"] ?? "Alt+Space")
    if startWatching(accelerator: hotkey) {
      reply(id: id, ok: true, extra: ["hotkey": hotkey])
    } else {
      reply(id: id, ok: false, extra: ["error": axTrusted(prompt: false) ? "ptt_tap_failed" : "accessibility_denied"])
    }
  case "unwatchPtt":
    stopWatching()
    reply(id: id, ok: true)
  case "quit":
    stopWatching()
    reply(id: id, ok: true)
    exit(0)
  default:
    reply(id: id, ok: false, extra: ["error": "unknown_cmd"])
  }
}

private func runOnce(_ args: [String]) {
  let cmd = args.first ?? "ping"
  handleCommand(["id": 1, "cmd": cmd, "hotkey": args.dropFirst().first ?? "Alt+Space"])
}

private func serve() {
  writeJSON(["event": "ready", "version": helperVersion, "trusted": axTrusted(prompt: false)])
  DispatchQueue.global(qos: .userInitiated).async {
    while let line = readLine(strippingNewline: true) {
      if line.utf8.count > maxStdinLineBytes {
        reply(id: nil, ok: false, extra: ["error": "line_too_long"])
        continue
      }
      let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
      if trimmed.isEmpty { continue }
      guard let data = trimmed.data(using: .utf8),
            let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
      else {
        reply(id: nil, ok: false, extra: ["error": "invalid_json"])
        continue
      }
      DispatchQueue.main.async {
        handleCommand(object)
      }
    }
    DispatchQueue.main.async {
      stopWatching()
      exit(0)
    }
  }
  RunLoop.main.run()
}

let args = Array(CommandLine.arguments.dropFirst())
if args.first == "serve" || args.isEmpty {
  serve()
} else {
  runOnce(args)
}
