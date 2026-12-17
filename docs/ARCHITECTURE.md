# Architecture: how the app stores data (v0.2)

Goal: data is **safe, private, fast**, and the app stays light over the years, because **each calendar year gets its own database file**. When you choose an older year, the app opens that file on demand.

---

## 1. Where things live (v0.2: web app)

> v0.1 was an Electron desktop app. Unsigned desktop installers are blocked by macOS Gatekeeper and Windows Smart App Control, and signing costs money every year, so from v0.2 Finwise is a **web app (PWA)** served free from GitHub Pages. The data model below is unchanged; only where the files are kept changed.

| What | Where | In git? |
|------|-------|---------|
| **Source code** | this GitHub repo | ✅ |
| **The app** | `https://<owner>.github.io/finwise/`, cached by the browser's service worker so it opens offline | built from git |
| **Your data, copy 1 (always)** | the browser's IndexedDB database `finwise` (per browser, per computer) | ❌ never |
| **Your data, copy 2 (optional)** | **Finwise** folder in the user's own Google Drive | ❌ never |
| **Your data, copy 3 (optional)** | a local folder the user picks (Chrome/Edge only) | ❌ never |
| **App preferences** | browser `localStorage` (`finwise.prefs`): theme, font, colours, last budget | ❌ |

Updates replace only the app files; the data copies are never touched by an update.

## 2. Inside the data folder

```
Finwise/
└── budgets/
    └── family-budget-7f3a/           one folder per budget file (e.g. "Family Budget")
        ├── budget.json              name, currency, number format, created, format version
        ├── main.sqlite              ALWAYS LOADED: accounts, categories, payees, rules,
        │                            yearly plans (Needs/Wants/Investment %), dashboard layout,
        │                            year-opening balances, monthly summary totals
        ├── years/
        │   ├── 2026.sqlite          CURRENT YEAR: its transactions + monthly assignments
        │   ├── 2025.sqlite          older year: opened only when you pick 2025
        │   └── 2024.sqlite
        └── backups/
            ├── daily/2026-12-16.zip        last 30 kept
            └── yearly/year-end-2025.zip    never auto-deleted
```

**Why SQLite?** A single file per database, no server, very reliable against crashes (every change is a transaction), used by phones, browsers and Actual itself. Encryption can be added later (SQLCipher) without changing the design.

## 3. What lives where

| Data | File | Why |
|------|------|-----|
| Accounts (on/off budget, type, opening balance) | `main.sqlite` | Shared by every year |
| Category tree (Bucket → Group → Category), planned amounts, Recurring flag | `main.sqlite` | One shared list for all years |
| Payees, rules, tags | `main.sqlite` | Shared |
| Budget plan per year (monthly amount, Needs/Wants/Investment %) | `main.sqlite` | Small, needed for multi-year charts |
| **Year-opening snapshot**: each account's balance and each category's carried-over amount on 1 Jan | `main.sqlite` | Lets the current year start without opening older files |
| **Monthly summary**: totals per month × category and month × account | `main.sqlite` | Multi-year widgets (net worth over 5 years, trends) read this, **without opening old year files** |
| Transactions (with splits and transfers) | `years/<year>.sqlite` | The bulk of the data |
| Monthly assignments (envelope amounts per category per month) | `years/<year>.sqlite` | Belongs to the year |

## 4. Year rollover (automatic)

At the **first launch on or after 1 January**:

1. Take the **yearly backup** of the full budget (`backups/yearly/year-end-2026.zip`) and offer to save a copy where you choose.
2. Calculate the **opening snapshot for the new year**: account balances and category carry-overs at 31 Dec, stored in `main.sqlite`.
3. Create the empty `years/2027.sqlite` and open it. 2026 is closed and no longer loaded.
4. Show a one-line notice: *"Happy 2027! Your 2026 data is saved and backed up. Pick 2026 in the year menu any time."*

Nothing is asked. It takes about a second.

## 5. Working with an older year

- The **Year ▾** menu (Budget page and Reports) lists every year file. Picking 2025 opens `2025.sqlite` alongside the current year. Opening is instant at personal-budget sizes.
- **Late entries are allowed.** A December bill entered on 5 January goes into the 2026 file. The app then **recalculates the 2027 opening snapshot automatically**, so balances are always correct.
- Optional **Lock year** (Settings → Data): locked years are read-only, which prevents accidental edits. Unlock any time.
- A **transfer that crosses years** (e.g. sent 31 Dec, received 2 Jan) is stored as two linked halves, one in each year file.

## 6. How this links to export, import and backup

| Action | What actually happens |
|--------|-----------------------|
| **Export a year** | Copies `years/2026.sqlite` + the shared parts of `main.sqlite` it needs + `manifest.json` into `<budget>-2026.zip`. You choose where to save it. |
| **Export everything** | Zips the whole budget folder + `manifest.json`. |
| **Import our export** | Full: becomes a new budget. Year: becomes a new budget **or** replaces that year in an existing budget (an automatic backup is taken first). |
| **Import from Actual** | Reads Actual's export zip (`db.sqlite` + `metadata.json`), maps accounts, categories, payees and transactions, and asks you to put each Actual category group into Needs, Wants or Investment. Then it is split into year files as above. |
| **Daily backup** | Zips the budget folder (only changed files) into `backups/daily/`. Also copies it to your second backup folder if set. |

## 7. Safety rules built into the design

- **Autosave**: every edit is written immediately inside a database transaction. There is no Save button and no half-written files.
- **Money as integers** (paise), never decimals.
- Every record has a permanent ID, so renaming an account or category never breaks links.
- `manifest.json` in every export/backup carries a **format version + checksum**. Newer app versions always read older files. A damaged file is reported, never half-imported.
- Before any destructive action (replace year, restore backup, delete budget) the app takes an automatic backup first.

## 8. App lock and encryption (when enabled)

```
4-digit PIN ──unlocks──► key stored in macOS Keychain / Windows Credential Manager
                                │
                                ▼
                 random 256-bit data key ──encrypts──► main.sqlite + years/*.sqlite (SQLCipher)
```

- The **data key** is random and long, so the files are strong even though the PIN is short. The PIN only guards the key on *this* computer.
- **Forgot PIN:** the computer login (Touch ID / Windows Hello / password) proves it's you, then you set a new PIN. The data key doesn't change.
- **Copied files are useless elsewhere:** without this computer's keychain they can't be opened.
- **Backups and exports** are encrypted with the **6-digit master PIN** instead of the keychain key, so they restore on any computer. The master PIN can also reset a forgotten app PIN.
- **Disable app lock:** asks for the PIN, then rewrites the files unencrypted.

## 9. Honest trade-off

A personal budget has about **2,000–5,000 transactions a year**, and SQLite handles hundreds of thousands easily. So the yearly split is less about speed and more about:
- keeping the daily file **small and quick to back up**,
- making **year export / backup / archive a simple file copy**,
- **protecting old years**: a problem in the current file can't damage previous years.

The cost is a little extra logic (opening snapshots, cross-year transfers, monthly summaries), which this design already covers.

---

## 10. Implementation notes (v0.1)

**SQLite engine: sql.js (WebAssembly) instead of a native module.**
The plan named `better-sqlite3`. v0.1 uses [sql.js](https://github.com/sql-js/sql.js), SQLite compiled to WebAssembly, because:

- there is **no native code to rebuild** for each Electron version, CPU (Apple Silicon / Intel) and OS, so the macOS universal and Windows builds are simple and reliable;
- the same code runs in **tests** (Node) and in a **browser preview** (`npm run dev:web`), which makes the UI easy to check.

How it works:

| Layer | Where | Job |
|---|---|---|
| `src/core/` | renderer (and tests) | Budget maths, the year files, export/import, backups. Data is held in memory while the app runs and written back as SQLite files. |
| `electron/main.ts` | main process | Only reads and writes **bytes** inside the data folder (paths outside it are refused). Every write goes to a temp file, is flushed to disk, then renamed, so a crash never leaves half a file. |
| `electron/preload.ts` | bridge | Exposes just those file functions and the Save/Open dialogs. The page has no Node.js access (`contextIsolation`, `sandbox`, strict Content-Security-Policy). |

Saving: every change marks `main.sqlite` and/or the affected `years/<year>.sqlite` as dirty; they are written about 250 ms later (autosave). Only changed files are rewritten.

Trade-off: the whole of a loaded year lives in memory. A household's year (a few thousand transactions) is well under a few MB, so this is not a problem; years you don't open are not loaded.

**Money** is stored as whole numbers of the smallest unit (paise / cents), never as floating point.

**Encryption (v0.2)** will need an encrypted SQLite build for WebAssembly or file-level encryption of the `.sqlite` bytes before they are written; the file layout above does not change.


## 11. Google Drive sync (v0.2)

Code: `src/core/sync.ts` (logic, no browser APIs, fully unit-tested with an in-memory Drive) and `src/platform/drive.ts` (Drive REST API + Google Identity Services).

- **Local first.** `SyncedFileStore` wraps the IndexedDB store. Every write lands in IndexedDB immediately; the path is added to a persisted *dirty* list and uploaded ~4 s later, on page hide, and when the connection returns.
- **Permission.** Only `drive.file`: Finwise sees just the files it created. Each file carries `appProperties` `fw=1`, `fwpath=<finwise path>`, `fwenc=0|1`; folders mirror the paths under *My Drive/Finwise*.
- **Versions.** For each path the device remembers the Drive `version` it last synced (*base*). On sync:
  - remote version = base → nothing to fetch;
  - remote changed, local not dirty → download (budget.json, main.sqlite and the current and previous year eagerly; older years and backups lazily on first read);
  - remote changed **and** local dirty → **conflict** unless the bytes are identical. Nothing is overwritten until the user picks *Keep this computer's version* or *Use the Google Drive version* (a backup is made first in the second case);
  - removed in Drive and not dirty here → removed here.
- **First connection** on a device: everything already in the browser is treated as new and uploaded; files only in Drive are downloaded.
- **Open budget changed elsewhere** → the app reloads it from the new files.
- **Encryption (optional).** PBKDF2-SHA256 (310,000 rounds) → AES-GCM-256 via Web Crypto. A check file `.finwise-key.json` (salt + encrypted known text) lets other devices verify the password. The password and key never leave the browser; the key is kept only in memory.
- **Sign-in** is a Google token in memory (about 1 hour). When it expires, changes keep saving locally and the sidebar offers *Connect to Google Drive*.
- **Offline app.** `src/sw.js` (filled in at build time with the version and file list) caches the app. A new version installs in the background and waits; the app shows *A new version of Finwise is ready → Reload*.
- **Security.** The published page has a Content Security Policy that allows scripts only from Finwise itself and Google sign-in, and network connections only to Google's APIs.
