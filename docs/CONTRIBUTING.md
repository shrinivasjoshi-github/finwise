# Contributing to Finwise

Thanks for helping! A few simple rules keep Finwise reliable and private.

## Before you start
- For anything bigger than a small fix, **open an issue first** so we can agree on the idea.
- **Never commit real financial data.** Tests and screenshots use made-up numbers only (see `src/core/sample.ts`).

## Set up
```bash
npm install
npm run dev       # Finwise at http://localhost:5183
npm test          # unit tests (vitest)
npm run typecheck
npm run build && npm run preview   # the built app, with offline mode and update prompt
```

## Code layout
| Folder | What |
|---|---|
| `src/core/` | Budget maths, storage (SQLite via sql.js), import/export, backups. No UI code. **Every change here needs a test** in `tests/`. |
| `src/ui/` | React screens. |
| `src/core/sync.ts` | Google Drive sync: local-first, conflicts, optional encryption. Tested with an in-memory Drive. |
| `src/platform/` | Browser storage (IndexedDB), Google Drive API, local folder, service worker registration. |
| `src/sw.js` | Service worker template (offline cache + update detection), filled in at build time. |
| `docs/` | Requirements, architecture, changelog, privacy and security. |

## Rules
- Money is stored as **integer minor units** (paise/cents). Never use floating point for amounts.
- Keep the **file format backward compatible**. If you must change it, bump `FORMAT_VERSION` in `src/core/store.ts` and handle the old format.
- The only network calls allowed are Google sign-in and the Google Drive API, and only when the user signs in. No telemetry, no new runtime dependencies without discussing first.
- Run `npm test` and `npm run typecheck` before opening a pull request.

By contributing you agree that your contribution is licensed under the [MIT licence](../LICENSE).
