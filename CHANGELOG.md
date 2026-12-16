# Changelog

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
