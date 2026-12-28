# Security Policy

## Supported versions

Security fixes are applied to the latest `main` branch and the latest tagged release.

## Reporting a vulnerability

Please report suspected vulnerabilities privately to the repository maintainers. Do not open a public issue for undisclosed security problems.

Include:

- Affected component (`packages/core`, `apps/web`, `apps/desktop`, Helm, or Docker)
- Reproduction steps
- Impact assessment
- Any suggested fix

We aim to acknowledge reports within 5 business days.

## Security design notes

- Published Stypeless web deployments use the host identity gate. The app does not implement its own password login.
- API routes that read or write tenant data require a verified viewer.
- PII redaction runs before optional external LLM calls and before audit detail is stored when enabled.
- Zero-data-retention mode skips persisting raw audio and transcripts.
- Model-router health checks reject non-HTTP schemes, metadata hosts, and link-local addresses.
- Desktop paste uses the local clipboard and OS accessibility APIs; it does not upload audio unless a remote ASR endpoint is configured.
