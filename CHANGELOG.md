# Changelog

All notable changes to Stypeless are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Resident macOS helper for native Cmd+V paste, Accessibility context, and true push-to-talk keydown/keyup, with `osascript` fallback when the helper is unavailable.
- Menu bar tray with Idle / Listening / Polishing status, Settings, Launch at Login, and Quit.
- Microphone/`AudioContext` pre-warm, 2048-sample AudioWorklet batches, and local leading/trailing silence trim before ASR.

### Changed
- Local-free dictation talks to the warmed local ASR backends before probing Studio.
- Stop no longer waits for an in-flight progressive transcription; stale partials are ignored and only the unsent tail (or a clean full buffer) is sent.
- LLM polish uses a short configurable timeout (default 3s) and falls back to deterministic rules-engine text.
- Stop waits for the AudioWorklet tail flush, progressive `sentChunks` updates are generation-scoped, the macOS helper is a universal macOS 11+ binary, and native paste no longer falls back to `osascript` after a helper timeout.

### Fixed
- Ad-hoc macOS builds no longer enable Hardened Runtime, which made `Stypeless.app` abort at launch with a dyld Team ID mismatch against `Electron Framework.framework`.
- Desktop HUD incremental transcription no longer drops audio captured during an in-flight request, repeats the previous partial, or inserts spaces between adjacent Chinese/Japanese segments.
- Packaged desktop offline fallback now loads a self-contained `@stypeless/core` bundle that includes `opencc-js`.
- Desktop ASR falls back to local Qwen (`:8000`) and whisper.cpp (`:8178`), Finder-launched apps can find Homebrew binaries, and a missing model shows a setup hint instead of a bare “No transcript”.
- Failed paste-back keeps the dictated text on the clipboard and asks macOS for Accessibility permission.
- Release DMGs are notarized and stapled after they are built, and `APPLE_API_KEY` accepts either a `.p8` path or key contents.
- Rapid double-paste restores the original clipboard, unavailable local ASR fails immediately, long LLM chunks stay within the token cap, and Settings includes a clickable local setup guide.
- Release DMGs keep the electron-builder signature instead of re-signing after the temporary keychain is gone, Gatekeeper verification fails closed on an unsigned DMG, and CJK punctuation no longer gets an extra join space.

## [0.2.0] - 2026-12-28

### Fixed
- macOS Gatekeeper rejection (`已損毀，無法打開`) caused by shipping the stock Electron `linker-signed` binary with `Sealed Resources=none` and `Info.plist=not bound`.
- Local dictation waited until recording stopped and then cold-loaded Whisper / Ollama. Local ASR now stays warm, and Studio/desktop can transcribe while recording.
- Desktop installer filenames used `1.1.0` while git tags were `v0.1.1` / `v0.1.2`.
- `v0.1.2` release publishing hit a 15-minute upload timeout and a `macos-15` runner queue stall.
- Over-eager filler, correction, list, keigo, and zh-TW rules that corrupted everyday sentences in all four languages.
- Desktop HUD `file://` pages now dictate through Electron IPC, with an in-process core fallback when the Next studio is offline.
- Pre-merge blockers: Electron ASR daemon now runs with `ELECTRON_RUN_AS_NODE`, stub transcripts require `STYPELESS_TEST_STUB=1`, whisper-server stays warm, AudioWorklet capture is connected, and packaged apps include `resources/core`.

### Added
- Full Developer ID signing, Hardened Runtime entitlements, `notarytool` notarization, and stapling when Apple secrets are configured.
- Ad-hoc sealing of unsigned/CI macOS bundles so `codesign --verify --deep --strict` succeeds.
- Stypeless `.icns` / `.ico` / `.png` application icons.
- Persistent local ASR daemon, startup warmup, Ollama `keep_alive`, progressive transcription, and stop-to-paste telemetry.
- `npm run bench` cold / warm / streaming latency harness for zh-TW / en / ja / vi.
- Desktop and Studio capture 16 kHz mono WAV through an AudioWorklet and send it to local ASR, including whisper.cpp `/inference`.
- Regression coverage for the Codex 4-language corruption cases, NFD Vietnamese detection, protected URLs/identifiers, and opt-in PII masking.
- `npm run version:check`, Keep a Changelog, PR template, and `docs/RELEASE.md`.

### Changed
- Canonical product version is now `0.2.0`, continuing the existing `v0.1.x` git tag line.

## [0.1.2] - 2026-12-28

### Changed
- Desktop release builds moved to `macos-15`. The GitHub Release remained a draft after the macOS job never acquired a runner and asset upload timed out.

## [0.1.1] - 2026-12-28

### Fixed
- Desktop packaging could not resolve a hoisted Electron install.

### Known issues
- The published `Stypeless-1.1.0-arm64.dmg` failed `codesign --verify` on Apple Silicon.

## [0.1.0] - 2026-12-28

### Added
- Initial local-first 4-language Stypeless dictation suite.
