## Summary

-

## Version / release impact

- [ ] `package.json` versions stay aligned (`npm run version:check`)
- [ ] `CHANGELOG.md` updated when the change is user-facing
- [ ] No secrets, certificates, or personal data committed

## Test plan

- [ ] `npm test`
- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm run build`
- [ ] Desktop packaging validation (`npm run validate -w @stypeless/desktop`)
- [ ] If this is a release PR: tag will be `vX.Y.Z` matching `package.json`

## macOS / local dictation (when touched)

- [ ] Unsigned builds are ad-hoc sealed (`codesign --verify --deep --strict`)
- [ ] Developer ID / notarization secrets documented if signing flow changed
- [ ] Local ASR stays warm; stop-to-paste telemetry still emitted
