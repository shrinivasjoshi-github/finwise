# Changelog

## 0.2.1 — Google Drive sign-in is on

- **Sign in with Google** now works: keep your budget in the *Finwise* folder of your own Google Drive and use it on any computer
- Privacy policy published at https://shrinivasjoshi-github.github.io/finwise/privacy.html
- Settings → Security explains where your data lives and what Google Drive access Finwise has
- Removed leftovers of the desktop version (second backup folder setting, old desktop texts); the v0.1.0 desktop installers are no longer offered
- Requirements and architecture documents updated for the web app


## 0.2.0 — Finwise becomes a web app

**Use it anywhere, nothing to install**
- Finwise now runs in the browser at https://shrinivasjoshi-github.github.io/finwise/ (Chrome, Edge, Brave, Safari, Firefox; Mac and Windows)
- Install as an app from the browser; works offline
- Automatic updates: "A new version of Finwise is ready → Reload"
- The app is about 2 MB instead of 120–210 MB installers, with no macOS or Windows security warnings

**Your data**
- Always saved in the browser first (works offline); the browser is asked to keep it permanently
- Optional **Google Drive sync** to a *Finwise* folder in your own Drive (permission limited to files Finwise creates); use the same budget on several computers
- Changes made on two computers are detected; you choose which version to keep
- Optional password protection of the Drive copy (encrypted in the browser)
- Optional local folder copy (Chrome and Edge)
- Weekly reminder to download a backup when no other copy exists
- Older years and backups load from Drive only when needed

**Removed**
- Desktop installers (.dmg, .exe, AppImage) and the Electron desktop shell


## 0.1.0 — first release

**Budgeting**
- Needs / Wants / Investment yearly plan (monthly amount + percentages); years without a plan use the nearest earlier year
- Envelope (default) and Tracking budget types
- 3-month Budget view with To Budget and bucket bars per month; Fill from plan; Recurring grid; quick category edits
- Categories with planned amounts, recurring flag and due day

**Accounts and transactions**
- On-budget and off-budget accounts of every type; change later with recalculation
- Transactions, transfers (with Investment category for on → off budget), split transactions, cleared flag, search
- Payee memory; undo / redo

**Import / export / backup**
- CSV import with column matching and duplicate detection
- Import from Actual Budget export (.zip) with bucket mapping
- Full and year-wise export (.zip with manifest and checksums); import as new budget or replace a year
- One SQLite file per year with automatic 1 January rollover and yearly backup
- Daily backups (30 kept), manual backup, second backup folder, restore as new budget, lock a year

**Reports**
- Dashboard with 12 widgets, drag to reorder, resize, add/remove; monthly / quarterly / yearly views

**Settings**
- Currency, number and date format, hide decimals; themes (Light, Soft light, Dark, System); fonts (Inter, Calibri/Carlito, System); bucket colours

**Not yet**: app lock and encryption, rules, schedules, Excel/OFX import (v0.2).
