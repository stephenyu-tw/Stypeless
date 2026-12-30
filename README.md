# Stypeless

Local-first ($0) enterprise voice input and AI dictation for **Traditional Chinese (`zh-TW`)**, **English (`en`)**, **Japanese (`ja`)**, and **Vietnamese (`vi`)**, including mixed code-switching.

Stypeless is MIT-licensed and self-hostable. The default path uses on-device ASR + LLM servers. If those servers are offline and no cloud key is set, the deterministic rule engine still cleans transcripts and the UI shows a one-command setup banner.

## Why Stypeless

- First-class zh-TW Taiwan phrasing, Japanese keigo, Vietnamese diacritics/register, and EN business tone
- Filler removal, self-correction, glossary enforcement, PII redaction, and per-app style profiles
- Local-first model catalog: Qwen3-ASR-1.7B / 0.6B, language specialists, Ollama `qwen3:8b` or flagship MoE models
- Optional Cloud Turbo with Groq, OpenAI, or Anthropic
- Desktop companion with global hotkeys, floating capsule, and clipboard-safe paste-back
- Docker Compose and Helm packaging for private deployment

## Quick start

```bash
npm install
npm test
npm run dev
```

Open `http://127.0.0.1:3000`. Use a built-in sample if you do not have a microphone.

### 100% local, $0 API cost

```bash
bash scripts/setup-local.sh          # macOS / Linux
powershell -File scripts/setup-local.ps1   # Windows
```

The wizard detects RAM, pulls `qwen3:8b` on 8–16 GB machines or `qwen4:35b-a3b` on 24 GB+ machines, and prints the Qwen3-ASR / whisper.cpp commands.

## Model catalog (Apache 2.0)

| Role | Model |
| --- | --- |
| Default 4-language ASR | `Qwen3-ASR-1.7B` (`mlx-community/Qwen3-ASR-1.7B-8bit` on Apple Silicon) |
| Lightweight ASR | `Qwen3-ASR-0.6B` |
| Vietnamese specialists | `g-group-ai-lab/gipformer-65M-rnnt`, `vinai/PhoWhisper-large` |
| Japanese specialist | `Fun-ASR-Nano-Multilingual` |
| Universal ASR fallback | `whisper-large-v3-turbo` via whisper.cpp (`LOCAL_ASR_URL`, default `http://127.0.0.1:8178/v1/audio/transcriptions`) |
| Laptop polish LLM | `qwen3:8b`, `gemma4:e4b`, `gemma4:12b` |
| Flagship polish LLM | `qwen4:35b-a3b`, `qwen3.6:35b-a3b`, `gemma4:26b-a4b` |
| Japanese keigo LLM | Qwen3 Swallow 8B / 32B |

Live health: `GET /api/providers/health`.

## Monorepo

| Path | Purpose |
| --- | --- |
| `packages/core` | Multilingual post-processing engine and model catalog |
| `apps/web` | Dictation Studio and enterprise console |
| `apps/desktop` | Electron companion (`.dmg` / `.zip` / NSIS `.exe` / portable) |
| `helm/stypeless` | Kubernetes chart (`helm/voxforge` remains as a compatibility alias) |
| `docker-compose.yml` | Self-host stack |
| `scripts/setup-local.sh` / `.ps1` | One-command local bootstrap |

## Desktop companion

```bash
npm start -w @stypeless/desktop
npm run dist -w @stypeless/desktop
```

Default toggle: `Ctrl/Cmd+Shift+Space`. Push-to-talk: hold `Alt+Space` / `Option+Space` to talk, release to transcribe and paste.

macOS builds include the Stypeless icon, microphone entitlements, a menu bar tray, Launch at Login, and a small Swift helper for native paste, Accessibility context, and hold-to-talk. Grant **Microphone** and **Accessibility** when prompted. Apple Events remain as a fallback if the native helper is unavailable. Developer ID builds also enable Hardened Runtime, `notarytool` notarization, and stapling. Unsigned CI/local builds are ad-hoc sealed without Hardened Runtime so the app can load `Electron Framework.framework` and `codesign --verify --deep --strict` still succeeds. See [docs/RELEASE.md](docs/RELEASE.md).

```bash
npm run asr:local     # keep local ASR warm on :8178
npm run bench         # cold vs warm latency harness
npm run version:check
```

## Backward compatibility

Existing `VOXFORGE_STUDIO_URL`, `VOXFORGE_LOCAL_ASR_URL`, and `postgres://voxforge:voxforge@...` values still work. Glossary import continues to accept the former product name as an alias.

## License

MIT. See [LICENSE](LICENSE), [SECURITY.md](SECURITY.md), and [CONTRIBUTING.md](CONTRIBUTING.md).

Also available in [繁體中文](README.zh-TW.md), [日本語](README.ja.md), and [Tiếng Việt](README.vi.md).
