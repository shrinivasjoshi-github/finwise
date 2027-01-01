# Architecture: how the app stores data

Goal: data is **safe, private, fast**, and the app stays light over the years, because **each calendar year gets its own database file**. When you choose an older year, the app opens that file on demand.

---

## 1. Where things live (v0.2: web app)

> v0.1 was a desktop app with installers. Unsigned installers are blocked by macOS Gatekeeper and Windows Smart App Control, and signing costs money every year, so from v0.2 Finwise is a **web app (PWA)** served free from GitHub Pages. The data model below is unchanged; only where the files are kept changed.

| What | Where | In git? |
|------|-------|---------|
| **Source code** | this GitHub repo | ✅ |
| **The app** | `https://<owner>.github.io/finwise/`, cached by the browser's service worker so it opens offline | built from git |
| **Your data, copy 1 (always)** | the browser's IndexedDB database `finwise` (per browser, per computer) | ❌ never |
| **Your data, copy 2 (optional)** | **Finwise** folder in the user's own Google Drive | ❌ never |
| **Your data, copy 3 (optional)** | a local folder the user picks (Chrome/Edge only) | ❌ never |
| **App preferences** | browser `localStorage` (`finwise.prefs`): theme, font, row spacing, colours, last budget | ❌ |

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
| Accounts (everyday = on budget / long-term = off budget, type, opening balance) | `main.sqlite` | Shared by every year |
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
- Replacing a year and starting from scratch always take a backup first. Deleting entries or categories does so unless the user unticks it; deleting a budget offers a download instead, since its backups go too.
- **Bulk deletes** (`BudgetStore.deleteEntries`, `deleteAllCategories`, `startFromScratch`) load every year first so year openings can be recalculated through to today. They run inside `act()`, so they can be undone.
- **Setting an account to zero** (`clearBalance` in `src/core/budget.ts`) works the same way. An adjustment is a normal entry with the fixed category id `adjustment`: it changes the account and To Budget, but not income or spending.
- **Undo and lazy years:** a year opened after an edit is added to the existing undo steps, so undoing that edit never empties the year.

## 8. App lock and encryption (planned)

The original plan (v0.1) kept the data key in the macOS Keychain / Windows Credential Manager. A web app has neither, so the lock will be redesigned for the browser:

- a **random 256-bit data key** encrypts the SQLite files in browser storage (Web Crypto, AES-GCM), so the files stay strong even with a short PIN;
- the key is wrapped with a key derived from the **PIN** (and separately from the **6-digit master PIN** for recovery and for backups that restore anywhere), or unlocked with a **passkey** (Touch ID / Windows Hello);
- the optional **Drive password** that already exists (§11) protects the Google Drive copy today.

## 9. Honest trade-off

A personal budget has about **2,000–5,000 transactions a year**, and SQLite handles hundreds of thousands easily. So the yearly split is less about speed and more about:
- keeping the daily file **small and quick to back up**,
- making **year export / backup / archive a simple file copy**,
- **protecting old years**: a problem in the current file can't damage previous years.

The cost is a little extra logic (opening snapshots, cross-year transfers, monthly summaries), which this design already covers.

---

## 10. Implementation notes

**SQLite engine: sql.js (WebAssembly).** SQLite compiled to WebAssembly runs the same way in the browser and in the tests (Node), with no native code to build.

| Layer | Where | Job |
|---|---|---|
| `src/core/` | browser and tests | Budget maths, the year files, export/import, backups, sync logic. Data is held in memory while the app runs and written back as SQLite files. |
| `src/platform/idb.ts` | browser | Stores the files in IndexedDB (always available, no prompts). |
| `src/platform/drive.ts`, `folder.ts` | browser | Google Drive API and the optional local folder (see §11). |
| `src/sw.js` | service worker | Caches the app for offline use and detects new versions. |

Saving: every change marks `main.sqlite` and/or the affected `years/<year>.sqlite` as dirty; they are written about 250 ms later (autosave). Only changed files are rewritten.

Trade-off: the whole of a loaded year lives in memory. A household's year (a few thousand transactions) is well under a few MB, so this is not a problem; years you don't open are not loaded.

**Money** is stored as whole numbers of the smallest unit (paise / cents), never as floating point.

**Encryption at rest in the browser** (app lock) is still planned; the optional Drive password (§11) already encrypts the Drive copy.

## 11. Google Drive sync

Code: `src/core/sync.ts` (logic, no browser APIs, fully unit-tested with an in-memory Drive) and `src/platform/drive.ts` (Drive REST API + Google Identity Services).

- **Local first.** `SyncedFileStore` wraps the IndexedDB store. Every write lands in IndexedDB immediately; the path is added to a persisted *dirty* list and uploaded ~15 s after the last edit, on page hide, and when the connection returns. An edit made while an upload is running stays queued, so the newer copy goes up next.
- **Permission.** Only `drive.file`: Finwise sees just the files it created. Each file carries `appProperties` `fw=1`, `fwpath=<finwise path>`, `fwenc=0|1`; folders mirror the paths under *My Drive/Finwise*.
- **Versions.** For each path the device remembers the Drive `version` it last synced (*base*). On sync:
  - remote version = base → nothing to fetch;
  - remote changed, local not dirty → download (budget.json, main.sqlite and the current and previous year eagerly; older years and backups lazily on first read);
  - only the version number moved but Drive's `md5Checksum` is the one this device last saw → not a change (Drive sometimes bumps versions on its own);
  - remote changed **and** local dirty → **conflict** unless the bytes are identical. Nothing is overwritten until the user picks *Keep the version I'm working on* (default) or *Use the Google Drive version instead* (a backup is made first). The question waits until the user pauses;
  - removed in Drive and not dirty here → removed here.
- **Deleting.** Drive files are moved to the Drive trash. `removeFrom(paths, 'both' | 'local' | 'remote')` can delete only one copy: a local-only delete keeps the Drive copy listed and fetched on demand; a Drive-only delete leaves the local file without a *base*, so it isn't uploaded again.
- **First connection** on a device: everything already in the browser is treated as new and uploaded; files only in Drive are downloaded.
- **Open budget changed elsewhere** → the app reloads it from the new files. If the budget was deleted there, the app closes it without saving it back.
- **Encryption (optional).** PBKDF2-SHA256 (310,000 rounds) → AES-GCM-256 via Web Crypto. A check file `.finwise-key.json` (salt + encrypted known text) lets other devices verify the password. The password and key never leave the browser; the key is kept only in memory.
- **Sign-in** is a Google token in memory (about 1 hour). When it expires, changes keep saving locally and the sidebar offers *Connect to Google Drive*.
- **Offline app.** `src/sw.js` (filled in at build time with the version and file list) caches the app. A new version installs in the background and waits; the app shows *A new version is ready → Reload*.
- **Security.** The published page has a Content Security Policy that allows scripts only from Finwise itself and Google sign-in, and network connections only to Google's APIs.
