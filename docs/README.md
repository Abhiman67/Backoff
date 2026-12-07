# Project docs

Use the README for the current product scope, local setup, integrations, and deployment steps. Use `design.md` for product and visual intent. Treat the source code as the implementation reference.

## Active guides

| Document | Use it for |
| --- | --- |
| [`desktop.md`](desktop.md) | Run and verify the first Electron development proof |
| [`desktop-release.md`](desktop-release.md) | Current Mac package, checksum, installation, signing, update and rollback |
| [`desktop-capabilities.md`](desktop-capabilities.md) | Mac and hosted-service responsibility boundaries |
| [`mac-app-verification.md`](mac-app-verification.md) | Dated test evidence and remaining checks |
| [`backups.md`](backups.md) | Back up and restore local and hosted data |
| [`e2e-qa.md`](e2e-qa.md) | Manually verify core user journeys before a release |
| [`launch-checklist.md`](launch-checklist.md) | Track production configuration and release checks |
| [`privacy.md`](privacy.md) | Check what the current code stores and deletes |
| [`route-inventory.md`](route-inventory.md) | Find route groups and commands to inspect route files |

## Archived material

`archive/plans` contains earlier product and implementation plans. The shipped work has changed since those plans were written. Do not treat them as active requirements.

`archive/history` contains dated baseline and staging reports. Their results describe those environments and dates only.

`archive/brand-explorations` contains unused identity concepts. The active mark is in `src/components/Logo.tsx` and `public/logo.svg`.
