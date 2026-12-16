# Contributing to Finwise

Thanks for helping! A few simple rules keep Finwise reliable and private.

## Before you start
- For anything bigger than a small fix, **open an issue first** so we can agree on the idea.
- **Never commit real financial data.** Tests and screenshots use made-up numbers only (see `src/core/sample.ts`).

## Set up
```bash
npm install
npm run dev       # desktop app
npm run dev:web   # UI in a browser, data kept in the browser
npm test          # unit tests (vitest)
npm run typecheck
```

## Code layout
| Folder | What |
|---|---|
| `src/core/` | Budget maths, storage (SQLite via sql.js), import/export, backups. No UI code. **Every change here needs a test** in `tests/`. |
| `src/ui/` | React screens. |
| `src/platform/` | The bridge to the desktop (Electron) or the browser preview. |
| `electron/` | Electron main process and preload. File access is limited to the data folder. |
| `docs/` | Requirements and architecture. |

## Rules
- Money is stored as **integer minor units** (paise/cents). Never use floating point for amounts.
- Keep the **file format backward compatible**. If you must change it, bump `FORMAT_VERSION` in `src/core/store.ts` and handle the old format.
- No network calls, no telemetry, no new runtime dependencies without discussing first.
- Run `npm test` and `npm run typecheck` before opening a pull request.

By contributing you agree that your contribution is licensed under the [MIT licence](LICENSE).
