# BizERP Versioning Rules

Current base version: `5.0.0` (synced across `VERSION`, `erp-frontend/package.json`, `erp-backend/package.json`, and `erp-frontend/lib/version.ts`).

- **Small / incremental changes**: Increment the pointer (patch) digit up to `9`:
  - `5.0.0` → `5.0.1` → `5.0.2` → ... → `5.0.9`, then roll over to `5.1.0` → `5.1.1` → ... → `5.1.9` → `5.2.0` (up to `5.9.9`).
- **Major changes**: Increment the major version number and reset minor/patch to `.0.0` (e.g., `5.x.y` → `6.0.0`).
- Keep `VERSION`, `erp-frontend/package.json`, `erp-backend/package.json`, and `erp-frontend/lib/version.ts` synchronized on every release bump.
