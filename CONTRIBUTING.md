# Contributing to Stypeless

Thanks for helping improve open-source multilingual dictation.

## Development

```bash
npm install
npm test
npm run dev
```

The web studio starts at `http://127.0.0.1:3000`.

## Project layout

- `packages/core` — deterministic ZH-TW / JA / EN / VI cleanup, glossary, PII, translation, and model catalog
- `apps/web` — Dictation Studio and enterprise console
- `apps/desktop` — Electron companion for global-hotkey dictation
- `helm/` — Kubernetes chart
- `docker-compose.yml` — self-host stack with optional local ASR/LLM profiles
- `scripts/setup-local.sh` and `scripts/setup-local.ps1` — local $0 bootstrap

## Pull requests

1. Keep changes focused and typed.
2. Add or update tests for pipeline, PII, glossary, Vietnamese cleanup, provider routing, or API behavior.
3. Run `npm run version:check`, `npm test`, `npm run lint`, and `npm run build` before opening a PR.
4. Keep versions aligned with [docs/RELEASE.md](docs/RELEASE.md) and update `CHANGELOG.md` for user-facing changes.
5. Do not commit secrets, production database URLs, or real personal data.

## Code style

- TypeScript for core and web
- Prefer local-first inference that works with zero API keys
- Preserve Traditional Chinese (Taiwan) output, Japanese register controls, and Vietnamese diacritics
