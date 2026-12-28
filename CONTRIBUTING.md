# Contributing to VoxForge

Thanks for helping improve open-source multilingual dictation.

## Development

```bash
npm install
npm test
npm run dev
```

The web studio starts at `http://127.0.0.1:3000`.

## Project layout

- `packages/core` — deterministic ZH-TW / JA / EN cleanup, glossary, PII, and translation
- `apps/web` — Dictation Studio and enterprise console
- `apps/desktop` — Electron companion for global-hotkey dictation
- `helm/` — Kubernetes chart
- `docker-compose.yml` — self-host stack with optional local ASR/LLM profiles

## Pull requests

1. Keep changes focused and typed.
2. Add or update tests for pipeline, PII, glossary, or API behavior.
3. Run `npm test` and `npm run build` before opening a PR.
4. Do not commit secrets, production database URLs, or real personal data.

## Code style

- TypeScript for core and web
- Prefer deterministic pipeline behavior that works with zero API keys
- Preserve Traditional Chinese (Taiwan) output and Japanese register controls
