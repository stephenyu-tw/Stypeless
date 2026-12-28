# VoxForge

Open-source enterprise multilingual voice input and AI dictation for **Traditional Chinese (zh-TW)**, **Japanese**, and **English**, including CJK + English code-switching.

VoxForge is MIT-licensed and self-hostable. The web studio works with zero API keys through the browser Web Speech API and a deterministic cleanup engine. Optional OpenAI-compatible ASR and LLM backends can be plugged in for private or cloud inference.

## Why VoxForge

- First-class zh-TW normalization, Japanese keigo switching, and code-switching cleanup
- Filler removal, self-correction, glossary enforcement, PII redaction, and per-app style profiles
- Enterprise governance: roles, zero-data retention, local-only routing, audit logs, and cost comparison
- Desktop companion for global-hotkey dictation into any app
- Docker Compose and Helm packaging for private deployment

## Quick start

```bash
npm install
npm test
npm run dev
```

Open `http://127.0.0.1:3000`. Use a built-in sample if you do not have a microphone.

## Monorepo

| Path | Purpose |
| --- | --- |
| `packages/core` | Multilingual post-processing engine |
| `apps/web` | Dictation Studio and enterprise console |
| `apps/desktop` | Electron companion (`.dmg` / Windows installer / `.AppImage`) |
| `helm/` | Kubernetes chart |
| `docker-compose.yml` | Self-host stack |

## Optional model backends

Configure endpoints in **Model router**:

- Qwen3-ASR-1.7B / Qwen3-ASR-0.6B
- Fun-ASR-Nano-2512
- SenseVoiceSmall
- whisper.cpp
- Ollama / vLLM
- OpenAI-compatible cloud ASR/LLM

Local Compose profiles:

```bash
docker compose --profile qwen3 --profile whispercpp --profile vllm up
```

## Desktop companion

```bash
npm start -w @voxforge/desktop
npm run dist -w @voxforge/desktop
```

Default hotkey: `Ctrl/Cmd+Shift+Space`.

## License

MIT. See [LICENSE](LICENSE), [SECURITY.md](SECURITY.md), and [CONTRIBUTING.md](CONTRIBUTING.md).

Also available in [繁體中文](README.zh-TW.md) and [日本語](README.ja.md).
