# Requirements (v0.17)

> This is Finwise's planning document. It records what was decided and why; items marked P1/P2 are for later releases. What actually shipped is listed in [CHANGELOG.md](CHANGELOG.md).
> App name: **Finwise** (financial + wisdom). The display name can change later, see REPO-6.

**What it is:** a free budgeting **web app** for Mac and Windows (any modern browser), built from scratch. Nothing to install; it can be installed from the browser as an app, works offline, and can keep its data in the user's own Google Drive.
It combines:
- **Actual Budget's** capabilities (envelope budgeting, accounts, rules, schedules, reports, imports), and
- the core logic of the author's earlier personal finance spreadsheet tool: a monthly budget split into **Needs / Wants / Investment** percentages, with category-level planned vs. actual, recurring tracking and analysis tabs.

**What changed in v0.17**: accounts can be deleted, active or closed (ACC-11e to ACC-11g).

**What changed in v0.16**: side menu totals Available balance + Long-term accounts = Total net worth (ACC-5c); "on budget / off budget" are shown as Everyday / Long-term accounts; month box for Tracking budgets (NWI-19); opening balances are not income (NWI-19a). Older text below still says on-budget and off-budget.

**What changed in v0.15**: the All / Standard / Custom report views were removed again in favour of one page (REP-1a); notes about accounts moved out of the side menu (ACC-5d, ACC-11c).

**What changed in v0.14**: closing an account or setting it to zero asks to adjust, move or force (ACC-11a to ACC-11d); side menu, Reports and To Budget always agree (ACC-5d); report views All / Standard / Custom (REP-1a).

**What changed in v0.13**: new look with a soft blue-grey dark theme (UX-3 to UX-5); welcome page that explains where data is kept (UX-12); sample budget banner (UX-13); row spacing choice (UX-14).

**What changed in v0.12**: Settings → Danger zone (DAT-8 to DAT-8f); files deleted from Google Drive go to its trash (DAT-7e).

**What changed in v0.11**: click a Spent amount to see and add that category's transactions (NWI-10c); wider category column and fixed month width (NWI-8a); report widgets can be moved (REP-2a).

**What changed in v0.10**: Budget page made closer to Actual (month ⋮ menu with copy / zero / 3-6-12 month averages instead of "Fill from plan"; Actual-style month summary; readable bucket lines; no plan text next to categories; A→Z categories), net worth defaults to *without off-budget*, calmer Drive saving (NWI-10a/b, SET-3b, ACC-5c, DAT-7, DAT-7a).

**What changed in v0.9** (after v0.1 shipped as a desktop app):
- **Delivery changed from desktop installers to a web app (PWA) on GitHub Pages.** Unsigned `.dmg`/`.exe` installers were blocked by macOS Gatekeeper and Windows 11 Smart App Control; signing costs money every year, and asking users to change security settings is not acceptable. Electron and the installers were removed (G2, §6, §9).
- **Storage:** browser storage first, plus optional **Google Drive sync** (`drive.file` permission only), optional local folder (Chrome/Edge) and backup download. Replaces the desktop data folder and "second backup location" (DAT-1, DAT-3b, new DAT-7).
- **Updates:** version-based. A `v*` tag publishes; open copies show "A new version is ready → Reload" (PLT-5).
- App lock requirements stay, but the Keychain / computer-login parts must be redesigned for the browser (DAT-5a, DAT-5b).

**What changed in v0.8**: app named **Finwise** with a logo (`assets/`); README gets "How Finwise was made" (built with Claude) and a full **Disclaimer** (REPO-10, REPO-11).

**What changed in v0.7** (mock v2 review):
- Report figures are mid-size: between Actual's very large numbers and mock v2's small ones (UX-2a).
- **About** gains source code, licence, bug/feature/question links and a **Support (donate)** button; a **Help menu** in the sidebar (SET-9, SET-11).
- README gains **Bugs & ideas**, **Support the project** and **Terms of use** sections (REPO-7–9).
- Two more widgets from Actual: Budget overview, Age of money (W17, W18).

**What changed in v0.6**:
- **Budget type** like Actual: Envelope (default) or Tracking, chosen in Settings (NWI-12).
- On/off budget can be **changed later in Edit account** (ACC-2).
- **App lock**: 4-digit PIN, encrypted files, reset through your computer login, auto-lock after 5 minutes of inactivity (DAT-5).
- The app name can change later (REPO-6).

**What changed in v0.5** (review of 16 Dec, second round):
- **Wants = slate blue**, and all bucket colours can be changed in Settings (UX-6).
- **Settings layout = Actual's**: a list of sections on the left, the section's cards on the right (§3.11).
- **Import from Actual** (its export zip, and its CSV) added; the old-tool importer dropped (§3.7).
- **One database file per year**, with automatic rollover on 1 January and older years opened on demand: see [ARCHITECTURE.md](ARCHITECTURE.md) (§3.9).

**What changed in v0.4** (review of 16 Dec):
- Widget list rewritten from the review list, plus a few more (§3.8).
- **Font choice in Settings**: Inter (Actual's font, default), Calibri-style, System (§3.10 UX-1).
- **Wants** colour is no longer orange; a new colour is pending (Q17).
- Soft light theme option added (UX-3a). Categories editable in Settings **and** quick-edit on the Budget page (SET-3a).
- Recurring opens with a **button** on the Budget page. Net worth with/without off-budget is a **toggle button**.
- 3-month view: one shared category list, three month columns (§4.3).
- Export is a **safety copy**. Import accepts only this app's own export files, and you choose where exports and yearly backups are saved (§3.7, §3.9).

**What changed in v0.3** (your review of the first mock):
1. Reports are a **dashboard of widgets** (like Actual), with a Monthly / Quarterly / Yearly view and a Year dropdown (§3.8).
2. Fonts, sizes and colours follow **Actual's theme** (§3.10).
3. **Recurring** is no longer a sidebar page. It is a switch on the Budget page and a report widget (§3.6).
4. New **Settings** page, Actual-style (§3.11). It holds the **currency selector**, **Categories** and the yearly **Budget plan** (Needs/Wants/Investment %).
5. **On budget / off budget** totals are spelled out: Current balance excludes off-budget, Net worth shown with and without off-budget (§3.2).
6. Budget page shows **3 months side by side** (2 months back + current), like Actual (§4.3).
7. **Year-wise export / import** between installations (§3.7), and a **yearly backup** for safety (§3.9).

References: [Actual Budget](https://actualbudget.org/) (feature reference only, no code reused) · old tool spec in the author's earlier spreadsheet project (not in this repo; called "old tool §x" below).

Priority key: **P0** = first release (v0.1) · **P1** = next · **P2** = later · **✗** = not doing · **?** = see open questions

---

## 1. Goals

| ID | Goal |
|----|------|
| G1 | **Local-first, private.** Everything works offline. Data stays with the user: in the browser, and optionally in **their own** Google Drive. No Finwise server, no Finwise account. |
| G2 | **Usable on Mac and Windows with no installer and no security warnings**: open a link; optionally install it as an app from the browser. Free to publish and free to use. |
| G3 | **Open source on GitHub** with README, license and build instructions. |
| G4 | **Actual-level budgeting** (Section 3) **+ Needs/Wants/Investment logic** (Section 4). |
| G5 | Replace the old browser-based tool and remove its workarounds (`file://` loading, folder-permission prompts, self-modifying `finance.js`). Finwise saves automatically to browser storage and Google Drive, with no permission prompts. |

## 2. Non-goals

| What | Why |
|------|-----|
| ✗ **Bank sync / connecting to real bank accounts** | Out of scope. It needs third-party providers, stored bank tokens and extra security work. Data comes in by typing it or **importing bank statement files** instead. |
| ✗ Cloud service run by us | Local-first. |
| ✗ Multi-user logins | Single household, single user (same as old tool). |
| ✗ Live stock/MF prices | Investment accounts hold the values you enter (P2: manual "update value" entries). |
| ✗ Native phone app at v1 | See Q8. |

---

## 3. Capabilities carried over from Actual

### 3.1 Budget files
| ID | Requirement | P |
|----|-------------|---|
| FIL-1 | Create, open, rename, close and delete **budget files**. Each file is one household's complete data. | P0 |
| FIL-2 | Currency set per budget file. Default **INR (₹)** with Indian grouping (`1,50,000`). Other currencies/formats selectable. | P0 |
| FIL-3 | Start-of-year and first-day-of-week settings. | P1 |

### 3.2 Accounts: all accounts, with on-budget / off-budget choice
| ID | Requirement | P |
|----|-------------|---|
| ACC-1 | Create accounts with a name, type, opening balance and date. Types: Savings, Current, Cash, Credit Card, Wallet/UPI, **PPF, Government savings scheme, EPF, NPS, Mutual Funds, Stocks/Demat, FD/RD, Gold, Loan, Property, Other**. | P0 |
| ACC-2 | **Every account is either On-budget or Off-budget**, chosen when it is created and **changeable later in Edit account** (with a warning that past budget months and To Budget are recalculated). Unlike Actual, which has no simple switch for this. | P0 |
| ACC-3 | **On-budget** accounts (bank, cash, credit card) hold spendable money. Their balance feeds "To Budget". | P0 |
| ACC-4 | **Off-budget** accounts (PPF, MF, stocks, loans, property) are tracked for net worth only. Their balances never feed "To Budget". | P0 |
| ACC-5 | Sidebar lists accounts in two groups, **On budget** and **Off budget**, each with a subtotal. | P0 |
| ACC-5a | When adding an account the user picks **On budget** or **Off budget**. The choice is suggested from the account type (bank/cash/card → On, PPF/MF/loan → Off) but the user decides. An off-budget account **never adds to the on-budget total or To Budget**. | P0 |
| ACC-5b | **Off-budget balances are calculated exactly like on-budget ones** (opening + transactions). Only where they are counted differs. | P0 |
| ACC-5c | Side menu totals, which always add up: **Available balance** (everyday accounts) + **Long-term accounts** (loans as negative) = **Total net worth**. No With / Without switch. | P0 |
| ACC-5d | **Totals agree everywhere**: the side menu and Reports show the same net worth. Accounts opened before the first year count in To Budget. The side menu shows only accounts and amounts. | P0 |
| ACC-6 | Balance is always **calculated** from opening balance + transactions, never stored (old tool §3.1). Shows cleared, uncleared and total. | P0 |
| ACC-7 | ~~Include in total checkbox per account~~ Removed in 0.5.2: one hidden tick could make the main figure wrong. | ✗ |
| ACC-8 | **Primary account ★**: the default "From" account when adding transactions (old tool). | P0 |
| ACC-9 | Optional details: account number, IFSC, branch, notes. | P1 |
| ACC-10 | **Reconcile** against a statement balance; create an adjustment transaction for any difference. | P1 |
| ACC-11 | Close / reopen an account. Closed accounts are hidden but their history stays. | P0 |
| ACC-11a | **Closing an account that has money asks what to do**: **Adjust** (one "Balance adjustment" entry, neither income nor spending, To Budget changes), **Move** (a transfer to another account) or **Ignore and force zero** (no entry; the opening balance is changed, so the past changes too). | P0 |
| ACC-11b | **Set balance to zero** in Edit account, with the same three choices. Undoable. | P0 |
| ACC-11c | An account closed with money before 0.5.0 is left out of net worth and shown in the Alerts widget and on that account's page with a **Fix this** link. Nothing is changed without the user choosing. | P0 |
| ACC-11d | Force is refused when it would change a locked year. | P0 |
| ACC-11e | **Delete an account**, active or closed, from Edit account. The dialog suggests closing instead, says how many entries will go, and allows both. | P0 |
| ACC-11f | Deleting an account that has money asks: **Move** it to another account or **Remove it too**. Adjust and force are not offered, because the entry or opening balance they change is deleted with the account. | P0 |
| ACC-11g | Deleting never changes another account's balance: the other side of its transfers stays as a plain entry (an investment category is kept). A backup is made first, it can be undone, and it is refused when it would change a locked year. | P0 |
| ACC-12 | Renaming an account updates everywhere automatically (old tool §7.29). Built in because transactions link to account IDs, not names. | P0 |

### 3.3 Transactions
| ID | Requirement | P |
|----|-------------|---|
| TXN-1 | Spreadsheet-like transaction table per account and for "All accounts". Fast keyboard entry: Tab between cells, Enter saves. | P0 |
| TXN-2 | Fields: date, payee, category, notes, tag, outflow, inflow, cleared ✓. | P0 |
| TXN-3 | **Transfers** between accounts as one linked pair. A transfer to an **off-budget** account needs a category (that is how investments are counted; see §4.4). | P0 |
| TXN-4 | **Split transactions** across several categories. | P0 |
| TXN-5 | Search and filters: date range, account, category, **bucket (Needs/Wants/Investment)**, payee, amount, tag, notes. Shows count and total of what is filtered (old tool §7.22). | P0 |
| TXN-6 | Sort newest/oldest first. Same-day entries keep the order they were entered (old tool §7.13). | P0 |
| TXN-7 | Group by month with collapsible month headers (old tool Ledger). | P1 |
| TXN-8 | Bulk select: change category, delete, mark cleared. | P1 |
| TXN-9 | **Undo / redo** for every change (Ctrl/Cmd+Z). | P0 |
| TXN-10 | Running balance column. | P1 |
| TXN-11 | After adding an entry, show a short confirmation of what was saved (old tool §7.24). | P0 |

### 3.4 Payees
| ID | Requirement | P |
|----|-------------|---|
| PAY-1 | Payee autocomplete; new payees created on the fly. | P0 |
| PAY-2 | Payee remembers last-used category ("predictive hints", old tool §7.9). | P0 |
| PAY-3 | Manage payees: rename, merge, delete. | P1 |

### 3.5 Rules (automation)
| ID | Requirement | P |
|----|-------------|---|
| RUL-1 | Rules: **if** payee / description / amount / account matches **then** set category, payee, notes or tag. | P1 |
| RUL-2 | Rules run automatically on imported transactions; can also be applied to existing ones. | P1 |
| RUL-3 | Offer to create a rule when you re-categorize an imported payee. | P2 |

### 3.6 Schedules + Recurring grid
| ID | Requirement | P |
|----|-------------|---|
| SCH-1 | **Schedules**: recurring bills, EMIs, SIPs and salary. Frequency monthly / weekly / yearly / every N, with start and end date. | P1 |
| SCH-2 | Upcoming and overdue schedules shown on the Budget and Overview pages; one click to "Post" one as a real transaction. | P1 |
| SCH-3 | **Recurring grid** (old tool §7.25–7.28): category × month (Jan–Dec) grid for categories flagged Recurring. Green = paid (from real transactions), red ⚠ = missed past month, grey = not due yet. Click a cell to post the payment. | P0 |
| SCH-3a | **No sidebar page for Recurring.** It opens from a **🔁 Recurring button** at the top of the Budget page (button again, or Back, returns to the budget), and is also available as a report widget (REP-W8). Categories are flagged Recurring in Settings → Categories. | P0 |
| SCH-4 | A paid cell counts matching expenses **and** transfers into a linked off-budget account (e.g. PPF). In the new design this comes from the category on the transfer, so no separate "linked account" field is needed. | P0 |

### 3.7 Import / export (replaces bank sync)
| ID | Requirement | P |
|----|-------------|---|
| IMP-1 | Import bank statements: **CSV** and **Excel (.xls/.xlsx)** with a column-mapping screen (date, description, debit, credit, balance). Mappings saved per bank. Indian banks mostly export XLS/CSV. | P0 |
| IMP-2 | Import **OFX / QFX / QIF** files. | P1 |
| IMP-3 | **Duplicate detection**: date + amount + description fuzzy match. Show "new / possible duplicate / skip" before saving. | P0 |
| IMP-4 | Imported rows go through Rules (RUL-2) and payee hints (PAY-2). | P1 |
| IMP-5 | **Import from Actual Budget**: accepts Actual's **Export data** file (`.zip` containing `db.sqlite` + `metadata.json`). Brings in accounts (with on/off budget), category groups and categories, payees, transactions (splits, transfers, cleared, notes), monthly budgeted amounts, schedules and rules where they map. A mapping step asks which **bucket (Needs / Wants / Investment)** each Actual category group belongs to, since Actual has no buckets. Shows a preview with counts and balances per account before saving; balances must match Actual's. | P0 |
| IMP-5a | Also accepts Actual's **per-account CSV export** (Date, Payee, Notes, Category, Amount) through the normal CSV importer with a ready-made Actual mapping. | P1 |
| IMP-5b | **Exporting back to Actual** is not supported (Actual's internal format is private to it). Our CSV export can be imported into Actual if ever needed. | ✗ |
| IMP-6 | **Export the whole budget file** (all years) as one `.zip` and import it on another computer as a new budget file. | P0 |
| IMP-6a | **Year-wise export**: Settings → Data → Export → pick a year (e.g. 2026). Produces `<file>-2026.<ext>.zip` containing that year's transactions, plus the accounts, categories and budget plan they use, plus each account's **opening balance on 1 Jan** so the year stands on its own. | P0 |
| IMP-6b | **Import accepts only this app's own export files** (full or year). Purpose: a safety copy you can bring back on the same or another computer. It is not a general merge tool (bank statements use IMP-1). | P0 |
| IMP-6b1 | Importing a **full export** creates a new budget file (never overwrites the open one). | P0 |
| IMP-6b2 | Importing a **year export**: create a new budget file from it, or add that year to an existing file. If the file already has data for that year, ask: **Replace this year** (a backup is taken first) or **Cancel**. A summary of what will change is shown first. | P0 (see Q20) |
| IMP-6b3 | **Save location**: every export asks where to save (Save As dialog), defaulting to the last folder used. | P0 |
| IMP-6c | Export files are **versioned** (`manifest.json` with format version, app version, year, row counts, checksum). A newer app always imports an older export. A checksum mismatch is reported instead of importing half a file. | P0 |
| IMP-6d | Human-readable exports: transactions for a year or date range as **CSV / Excel**. | P1 |
| IMP-7 | **Year Report** export (old tool feature). | P1 |

### 3.8 Reports: a dashboard of widgets (like Actual)
No report tabs. **Reports** is one dashboard made of **widgets (cards)** that you add, remove, resize and drag around, as in Actual.

| ID | Requirement | P |
|----|-------------|---|
| REP-1 | **Dashboard**: a grid of widgets. "+ Add widget" picks from the list below. Each widget can be moved (drag), resized, renamed, duplicated or removed (✕, with confirm). Layout is saved per budget file. | P0 |
| REP-1a | **One page, no separate views.** Reset layout brings back the 8 default widgets. Add widget lists all 12 and marks those already on the page with ✓ Added; they can't be added twice. | P0 |
| REP-2 | **Period bar at the top** of the dashboard: **Monthly · Quarterly · Yearly** grouping + **Year ▾** dropdown (+ month or quarter picker when Monthly/Quarterly is chosen). All widgets follow it unless a widget has its own period set. | P0 |
| REP-2a | **Moving widgets**: drag a widget by its **⠿ handle** onto another widget's place, or use the **← →** buttons that appear on hover. The new order is saved. | P0 |
| REP-3 | Clicking a widget opens it **full-size** with filters (accounts, buckets, categories), and clicking any bar or total shows its transactions. | P1 |
| REP-4 | A sensible **default dashboard** for new files (listed under the widget table). "Reset to default layout" in the ⋯ menu. | P0 |
| REP-5 | Several named dashboards (e.g. "Monthly check", "Year review"). | P2 |

**Widgets** (★ = from your list; ＋ = added by me)

| ID | Widget | Shows | P |
|----|--------|-------|---|
| REP-W1 | ★ **Year summary** | For the selected year: **total income, total expense, average per month, average per transaction**. Each figure can also be its own small card. | P0 |
| REP-W2 | ★ **Monthly spending trend** | Spending per month across the year, stacked by Needs / Wants / Investment, with the plan line. | P0 |
| REP-W3 | ★ **This month trend** | Cumulative spending day by day this month vs. last month and vs. the 3-month average (like Actual's "Spending analysis"). | P0 |
| REP-W4 | ★ **Cash flow (3-month average)** | Income vs. expense for recent months, with the 3-month average income, expense and net. | P0 |
| REP-W5 | ★ **Net worth** | Line over time; **With / Without off-budget** toggle button. | P0 |
| REP-W6 | ★ **Net worth summary** | Big figures: net worth now, change this month / year, on-budget vs. off-budget vs. loans. | P0 |
| REP-W7 | ★ **Patterns** | Category × month heatmap, Budget Discipline Score (0–100), best/worst month, investment consistency %. | P1 |
| REP-W8 | ＋ **Needs / Wants / Investment vs. plan** | Per bucket for the period: target, spent, % used, over/under. The core of your old tool. | P0 |
| REP-W9 | ＋ **Savings & investment rate** | Savings rate %, invested in period vs. target, by instrument. | P1 |
| REP-W10 | ＋ **Alerts** | Pacing warning ("Wants 87% used, 48% of month left") and "did you forget?" entries. | P0 |
| REP-W11 | ＋ **Top categories** | Top N categories or groups for the period, bar or pie. | P1 |
| REP-W12 | ＋ **Recurring status** | Compact paid / missed / due list for the period. | P1 |
| REP-W13 | ＋ **Year at a glance** | Per bucket: planned YTD, actual YTD, variance, projected year-end. | P1 |
| REP-W14 | ＋ **Calendar** | Month calendar with daily spend totals (Actual has this). | P2 |
| REP-W15 | ＋ **Custom report** | Choose group-by, chart type and filters; save as a widget. | P2 |
| REP-W16 | ＋ **Note** | Free text card. | P2 |
| REP-W17 | ＋ **Budget overview** (Actual) | Cumulative spending vs. budgeted through the month. | P2 |
| REP-W18 | ＋ **Age of money** (Actual) | Average days between money arriving and being spent. | P2 |

Default dashboard for a new file: W1, W2, W3, W4, W5, W6, W8, W10.

### 3.9 Data, backup and security
| ID | Requirement | P |
|----|-------------|---|
| DAT-1 | Data is stored as **SQLite** files, always first in the **browser's own storage** (IndexedDB), which works offline in every browser without prompts. The browser is asked to keep it permanently. Full design: [ARCHITECTURE.md](ARCHITECTURE.md). | P0 |
| DAT-1a | **One database file per calendar year** (`years/2026.sqlite`) plus one shared file (`main.sqlite`: accounts, categories, payees, plans, opening balances, monthly summaries). Only the shared file and the current year are loaded. | P0 |
| DAT-1b | **Automatic rollover** at the first launch on/after 1 January: yearly backup → opening balances for the new year → new year file. No questions asked; a one-line notice. | P0 |
| DAT-1c | **Older years open on demand** from the Year ▾ menu. Late entries into a past year are allowed, and the next year's opening balances are recalculated automatically. Optional **Lock year** makes a year read-only. | P0 / P1 (lock) |
| DAT-1d | Multi-year widgets (net worth over years, trends) use the monthly summaries in the shared file, so they don't need to open old year files. | P0 |
| DAT-2 | **Autosave on every change.** No Save button, no folder-permission prompts, no "unsaved changes" risk (old tool §4 problems go away). | P0 |
| DAT-3 | **Automatic backups**: on close and daily, keep the last 30. Restore from a list. | P0 |
| DAT-3a | **Yearly backup**: at the first open after a year ends (and also via "Back up now"), create a **full-file year-end backup** (e.g. `Year-end 2026`). Year-end backups are **never auto-deleted**. The app also offers to **save a copy where you choose** (Save As). This is a safety copy only; the app's own database stays the main store. | P0 |
| DAT-3b | **Copies outside the browser**: Google Drive (DAT-7), a **local folder** the user picks (Chrome and Edge only; Safari, Firefox and Brave don't allow it) and a one-click **Download backup** that works everywhere. Backups are stored with the data, so they reach Drive and the folder too. | P0 |
| DAT-3c | **Backup reminder**: if there is no Drive copy and no local folder, the sidebar reminds the user weekly to download a backup. | P0 |
| DAT-3d | **Restore on a fresh install**: the welcome screen offers "Restore from backup / Import file", which accepts a backup, a full export or a year export. | P0 |
| DAT-3e | Updating the app **never touches data**. Clearing the browser's site data deletes the browser copy, so the app explains this and recommends Drive or a backup. | P0 |
| DAT-4 | Money stored as whole paise (integers), never decimals, so totals never drift. | P0 |
| DAT-5 | **App lock** (Settings → Security): **Enable / Disable**, **Set PIN**, **Change PIN**, **Reset PIN**. PIN = **4 digits**. Off by default. | P1 |
| DAT-5a | **Lock screen + encrypted files.** With app lock on, all database files are encrypted (SQLCipher, AES-256). *To be redesigned for the web app:* there is no Keychain or Credential Manager in a browser, so the key must come from the PIN/master PIN (or a passkey). | P1 |
| DAT-5b | **Forgot PIN → Reset PIN.** *To be redesigned for the web app:* a browser cannot ask for the computer login directly; options are the master PIN (DAT-5f) or a passkey (Touch ID / Windows Hello via WebAuthn). | P1 |
| DAT-5c | **Auto-lock after inactivity**: default **5 minutes**; options 1 / 5 / 15 / 30 / 60 minutes / **Never**. Also locks when the computer sleeps or the screen locks. | P1 |
| DAT-5d | Wrong PIN 5 times → wait 30 seconds before trying again (grows with further failures). | P1 |
| DAT-5e | **Disable app lock**: asks for the PIN, then decrypts the files back to normal. | P1 |
| DAT-5f | **Master PIN (6 digits)**, set together with the app PIN. Backups and exports are encrypted with it, so they **restore on any computer** with the master PIN. It can also reset a forgotten app PIN. | P1 |
| DAT-5g | Two numbers only: **app PIN 4 digits** (daily unlock), **master PIN 6 digits** (backups, exports, recovery). Short PINs are a deliberate simplicity choice: they keep out casual access, not a determined attacker with the files (same trade-off as the old tool §4.9). | P1 |
| DAT-6 | Deletes always ask to confirm (old tool §9). | P0 |
| DAT-7 | **Google Drive sync (optional).** Sign in with Google; Finwise uses only the `drive.file` permission (it sees only files it creates) and keeps everything in a visible **Finwise** folder in the user's My Drive. Changes upload about **15 seconds after the last edit** (and when the tab is closed or hidden), and the status line stays steady while editing; offline changes upload when the connection returns. | P0 |
| DAT-7a | **Two computers:** if the same budget changed on both since the last sync, nothing is overwritten; the user chooses which version to keep. The default (first, highlighted) choice is **the version being worked on**; using the Drive version makes a backup first. The question waits until the user pauses (about 10 s without typing or clicking) so it never interrupts editing. | P0 |
| DAT-7b | **New computer:** sign in and the budgets appear. The current and previous year download at once; older years and backups download only when opened. | P0 |
| DAT-7c | **Optional Drive password:** files are encrypted in the browser (PBKDF2 + AES-GCM-256) before upload; other computers ask for the password once. A forgotten password cannot be recovered. | P1 |
| DAT-7d | Users without Google simply use the browser copy plus backups (DAT-3b). | P0 |
| DAT-7e | Files Finwise deletes from Google Drive go to the **Drive trash** (restorable for about 30 days), never straight to permanent deletion. | P0 |
| DAT-8 | **Settings → Danger zone.** Every action shows what will be deleted and needs a typed word (`DELETE`, `START AGAIN`, or the budget's name). Locked years block entry, category and start-from-scratch actions. If Google Drive was used on this device, it must be connected first (except for deleting backups on this computer only), because older years may be stored only there. | P0 |
| DAT-8a | **Delete backups** by year made and type, from this computer, Google Drive or both. Keeping the newest one is ticked by default. | P0 |
| DAT-8b | **Delete entries** of one month or one year, optionally with that period's budgeted amounts. Both sides of a transfer and all split lines go together. | P0 |
| DAT-8c | **Balances after deleting entries**: *Keep today's balances* (default; opening balances are adjusted), *Let balances change*, or *Start from zero* (year only). A table shows each account today and after. | P0 |
| DAT-8d | **Delete all categories**: keep the groups, delete them too, or go back to the starter list. Entries become uncategorised; budgeted amounts are removed. | P0 |
| DAT-8e | **Start from scratch**: removes all entries and budgeted amounts; keeps accounts, categories, plan, settings and backups. Each account starts with today's balance, zero or a typed amount, on a chosen date. A backup is always made first. | P0 |
| DAT-8f | **Delete this budget** with its backups, here and in Drive. Downloading a copy first is ticked by default. A copy open on another computer closes. Entry, category and start-from-scratch actions can be undone until the app is closed; deleting backups or a budget cannot. | P0 |

### 3.10 Look and feel: follows Actual's theme
Values taken from Actual's public source (`palette.ts`, `colors.ts`, `styles.ts`).

| ID | Requirement | P |
|----|-------------|---|
| UX-1 | **Font, changeable in Settings → Display**: **Inter** (Actual's font, bundled, **default**) · **Calibri** (used if installed on the computer, as on Windows/Office; otherwise **Carlito**, a free look-alike with identical spacing that we bundle) · **System** (Segoe UI on Windows, San Francisco on Mac). Numbers always use tabular figures so amounts line up. One font across the app and charts. | P0 |
| UX-1a | Text size: Small / Normal / Large (scales the sizes in UX-2). | P1 |
| UX-2a | **Report figures**: big numbers on widgets 34 px (24 px in narrow widgets) and 40 px for single-figure widgets. Income green, expenses red (as in Actual). Widget titles 14 px. | P0 |
| UX-2 | **Sizes like Actual**: body/table 13 px · small 12 px · tiny 10 px · section titles 15 px medium · page titles 20 px bold · big numbers 30 px semibold. | P0 |
| UX-3a | **Soft light** theme option: same as Light with page `#eeeff1` and cards `#fafafa`, for less glare. | P0 |
| UX-3 | **Light theme** (style inspired by shadcn/ui, no code copied): page `#fafafa` · cards `#ffffff` · text `#18181b` · secondary `#5a5a63` · faint `#6c6c75` · borders `#ededf0` · navy sidebar `#102a43` · accent `#7c3aed`. | P0 |
| UX-4 | **Dark theme**, soft blue-grey, never pure black or white: page `#1b2432` · cards `#232e3f` · hover `#2a3649` · borders `#303d51` · text `#dde4ec` · secondary `#a6b4c5` · sidebar `#141d2a` · accent `#7657cf`. | P0 |
| UX-5 | **Numbers**: positive `#15803d` · negative / overspent `#dc2626` · warning `#9a6700`. Dark theme: `#7ccfa4` / `#f09a9a` / `#e5c76b`. Text contrast is at least 4.5:1 in every theme. | P0 |
| UX-6 | **Bucket colours** (from Actual's chart palette, chosen not to clash with green/red/purple meanings): **Needs** blue `#2b8fed` · **Wants** slate blue `#5f91b8` · **Investment** teal `#45b29d` · Income gold `#b7861f`. | P0 |
| UX-6a | **Bucket colours are changeable** in Settings → Display (colour picker per bucket + "Reset to default"). The app warns if two buckets get the same or a very similar colour. | P1 |
| UX-7 | Theme choice: Light / Soft light / Dark / System as icon buttons (old tool §9), in Settings → Display and in the sidebar footer. | P0 |
| UX-8 | Icons for row actions: ✏️ edit, ✕ delete, ★ primary. | P0 |
| UX-9 | Keyboard shortcuts; command palette (Ctrl/Cmd+K). | P1 |
| UX-10 | Privacy mode: blur all amounts with one click. | P2 |
| UX-11 | Usable at 1280 px wide; resizable sidebar. | P0 |
| UX-12 | **Welcome page** states where data is kept (this browser; the user's own Google Drive only after signing in; never sent to the developer) with a link to the privacy policy. | P0 |
| UX-13 | **Sample budget** shows a banner saying its numbers are made up, with a button to start a real budget. | P0 |
| UX-14 | **Row spacing**: Comfortable (default) or Compact, in Settings → Display. | P1 |
| UX-15 | Side menu header: large Finwise logo and name, then a separator line, then the budget name and menu. Separator lines stay visible at every window height. | P1 |

### 3.11 Settings (Actual-style page)
Opened from **⚙ Settings** at the bottom of the sidebar (and the budget-name menu, as in Actual). Layout copies **Actual's Settings page** (your screenshot): page title "Settings", a **list of sections on the left** (icon + name, the selected one highlighted in the accent colour), and on the right the section's title followed by **cards**. Each card is a group of rows: label, one line of explanation, control on the right (dropdown, checkbox, button).

| ID | Section | Contents | P |
|----|---------|----------|---|
| SET-1 | **General** | Budget file name · **Currency selector** (₹ INR default, $, €, £, AED, SGD …; changes symbol, decimals and grouping) · Number format (Indian `1,50,000` / International `150,000` / European `150.000`) · Date format · First day of week · Hide decimals | P0 |
| SET-2 | **Budget plan** | One row per **year**: monthly budget, **Needs %**, **Wants %**, **Investment %** (warns unless they add to 100%) · Copy last year's plan | P0 |
| SET-3a | **Quick edit on the Budget page** | Right-click (or ⋯) a category or group on the Budget page: rename, add category, hide, delete, toggle 🔁 Recurring, set Planned. Same rules as Settings. | P0 |
| SET-3b | **Alphabetical order** | Categories are always listed A→Z within their group (natural number order: D2 before D10), on the Budget page, in Settings and in pickers. | P0 |
| SET-3 | **Categories** | Tree **Bucket → Group → Category**: add, rename, reorder (drag), move between groups/buckets, hide, delete (confirm; asks where to move existing transactions) · per category: Planned / month, 🔁 Recurring flag · **Income categories** list · Bucket summary: planned total vs. plan target (old tool §7.23) | P0 |
| SET-4 | **Accounts** | All accounts incl. closed: rename, type, On/Off budget, include in Current balance, ★ primary, reorder | P1 (also editable from the sidebar in P0) |
| SET-5 | **Display** | Theme (Light / Soft light / Dark / System) · **Font** (Inter / Calibri / System) · **Bucket colours** · Months shown on Budget page (1 / 2 / 3) · Compact rows | P0 |
| SET-6 | **Data** | Export (full / **year**, Save As to any folder), Import (this app's exports, **Actual exports**), Lock year, Backups list & restore, **Back up now**, second backup folder, data-folder location | P0 |
| SET-7 | **Payees & Rules** | Manage payees, merge; rules list | P1 |
| SET-8 | **Security** | App lock Enable/Disable · Set / Change / Reset app PIN (4 digits) · Set / Change master PIN (6 digits) · Auto-lock after (1–60 min / Never) (DAT-5) | P1 |
| SET-2a | **Budget type** | **Envelope** (default) or **Tracking**, as in Actual's Settings → Budget type (NWI-12) | P0 |
| SET-10 | **Tags** | Manage tags (as in Actual) | P1 |
| SET-9 | **About** | Version · update check (only contacts GitHub) · **Source code** link (GitHub) · **Licence** (MIT, free to use) · open-source credits · **Feedback**: Report a bug / Request a feature / Ask a question (GitHub Issues, pre-filled with app version + OS, **never budget data**) · **Support Finwise ♥** donate button + ⭐ Star on GitHub | P0 |
| SET-11 | **Help menu** (sidebar footer) | User guide · Keyboard shortcuts · Report a bug · Request a feature · Ask a question · Support Finwise · About | P0 |
| SET-12 | **Danger zone** | Delete backups, entries, all categories or the budget; start from scratch (DAT-8) | P0 |

---

## 4. The Needs / Wants / Investment logic (core of the app)

This is the part from your old tool that Actual does not have. It sits **on top of** Actual-style envelope budgeting.

### 4.1 Three buckets
| ID | Requirement | P |
|----|-------------|---|
| NWI-1 | Every expense category belongs to exactly one **bucket**: **Needs**, **Wants** or **Investment**. Income categories have no bucket. | P0 |
| NWI-2 | Categories are organised as **Bucket → Group (old "section", e.g. HOME, FOOD, Mutual Fund) → Category**. | P0 |
| NWI-3 | Each bucket has a fixed colour used everywhere (dots, bars, charts). | P0 |

### 4.2 Budget plan per year (top-down)
| ID | Requirement | P |
|----|-------------|---|
| NWI-4 | **Budget plan** per year (set in Settings → Budget plan, SET-2): monthly budget amount (e.g. ₹1,00,000) and split % (e.g. Needs 50 / Wants 20 / Investment 30). Warns if the split does not add up to 100%. | P0 |
| NWI-5 | Bucket **target** for a month = monthly budget × bucket % (e.g. ₹1,00,000 × 30% = ₹30,000). | P0 |
| NWI-6 | A year with no plan uses the nearest earlier year's plan (old tool `getBudgetConfig`). | P0 |
| NWI-7 | Optional per-month override of the monthly budget amount (e.g. bonus month). | P2 |

### 4.3 Envelope assignment per month (bottom-up, from Actual)
| ID | Requirement | P |
|----|-------------|---|
| NWI-8a | **3 months side by side** (like Actual): the Budget page shows **2 months back + current** (e.g. Oct · Nov · Dec). ‹ › arrows and a month strip move the window; 1 / 2 / 3 months selectable (fewer on narrow windows). **The category list appears once, on the left.** Each month keeps a **fixed comfortable width** (about 450 px; the category column about 300 px), so 1 or 2 months are not stretched across the screen. Each month column has its own To Budget and three figures per category: **Planned/Assigned · Spent · Available** (Actual: Budgeted · Spent · Balance). | P0 |
| NWI-8 | Each month, money is **assigned** to categories (Actual envelopes). Each category shows **Assigned / Spent / Available**. Available rolls into next month. | P0 |
| NWI-9 | **To Budget** = income received + last month's leftover − assigned. Goal: reach ₹0. | P0 |
| NWI-10 | Each category can have a **Planned / month** amount (old tool `planned`), set from its ⋯ menu or in Settings. It is not repeated next to each category on the Budget page (the Budgeted column already shows the amount). | P0 |
| NWI-10a | **Month menu (⋮)** on each month, like Actual: *Copy last month's budget* · *Set budgets to zero* · *Set budgets to 3 / 6 / 12 month average* (average spending of the previous months, rounded to whole units). Replaces the old "Fill from plan" button. | P0 |
| NWI-10c | **Click a Spent (or Received) amount** to open that category's transactions for that month. A new-transaction row opens with the **category and month already filled in** (today's date when it is the current month), so the user only types payee and amount. A *‹ Budget* button goes back. | P0 |
| NWI-19 | **Month box in Tracking budgets**: Started with + Income − Spent (Needs + Wants) − Invested, plus Other changes when there are any, = **Available balance** (running month) or **Left at month end**. Each month starts with what the last one ended with. | P0 |
| NWI-19a | **Opening balances are not income**, on the Budget page or in Reports. In Envelope budgets they still count in To Budget. | P0 |
| NWI-10b | **Month summary** like Actual: Available funds · Overspent in the previous month · Budgeted · **To Budget** (large). Below it, one readable line per bucket: colour dot, name, bar, *spent / target* and **% of target** (red when over). | P0 |
| NWI-11 | Overspending (Available below 0) shows red and can be covered by moving money from another category. | P0 |
| NWI-12 | **Budget type** per budget file, chosen in Settings, **same as Actual**: **Envelope** (default): assign income until To Budget = ₹0, leftovers roll over, overspending must be covered. **Tracking**: planned vs. actual per category, no rollover, no To Budget, overspending just shown. Switching type keeps all data. | P0 |
| NWI-12a | Needs / Wants / Investment targets, bucket summaries and widgets work the same in both types. | P0 |

### 4.4 How investment is counted
| ID | Requirement | P |
|----|-------------|---|
| NWI-13 | Money counts as **invested** when it is (a) an expense in an Investment category, **or** (b) a transfer from an on-budget account to an off-budget account with an Investment category (e.g. Salary account → PPF, category "PPF"). | P0 |
| NWI-14 | Transfers between two on-budget accounts count as nothing (moving your own money). This replaces the old "Major = Investment/Other" transfer field and the "linked account" field with one rule. | P0 |

### 4.5 Bucket summary everywhere
| ID | Requirement | P |
|----|-------------|---|
| NWI-15 | Budget page header shows, per bucket, **Target (top-down) vs. Assigned (bottom-up) vs. Spent**, with over/under highlighting (old tool §7.23 fix, now on the main page). | P0 |
| NWI-16 | Investment **above target is shown as positive** (green "extra invested"), while Needs/Wants above target are red. | P0 |
| NWI-17 | Bucket filter pills (All / Needs / Wants / Investment) on Budget, Transactions and report widgets, with a count and total. | P0 |
| NWI-18 | With 3 months shown, the bucket summary (Target / Assigned / Spent) sits at the top of **each month column**. | P0 |
| NWI-20 | **Planned %**: each planned amount (bucket, group, category) shows its share of that year's whole monthly plan, under the heading **% of plan**. Needs and Wants turn red above their limit. The month box shows Limit (Target for Investment), Planned and Spent as amounts, with the limit as the only %, so percentages with different meanings never sit side by side. Left out when nothing is planned or there is no room. | P1 |

---

## 5. (removed)

This section was intentionally removed.

---

## 6. Platform and distribution

| ID | Requirement | P |
|----|-------------|---|
| PLT-1 | **Web app (PWA)** published free on **GitHub Pages**: works in Chrome, Edge, Brave, Safari and Firefox on Mac and Windows. Installable from the browser (own icon and window). | P0 |
| PLT-2 | **Works offline**: a service worker caches the app; the data is local (DAT-1). | P0 |
| PLT-3 | **Publishing is version-based**: pushing a `v*` tag (e.g. `v0.2.1`) runs tests, deploys to GitHub Pages and creates a **GitHub Release** whose notes start with the app link. Pushing to `main` alone only runs the tests. | P0 |
| PLT-4 | **No code signing and no security warnings**: nothing is downloaded or installed, so macOS Gatekeeper and Windows Smart App Control are not involved. | P0 |
| PLT-5 | **Updates**: open copies detect a newly published version and show "A new version is ready → Reload". | P0 |
| PLT-6 | **Phones**: the app opens on phones, but phone-friendly screens are a later step. | P2 |
| PLT-7 | **Optional later:** a free Microsoft Store listing for Windows users who want a full app (Microsoft signs Store apps). | ? |

## 7. Repository

| ID | Requirement | P |
|----|-------------|---|
| REPO-7 | **Feedback channels**: GitHub Issues with three forms (Bug report, Feature request, Question; `.github/ISSUE_TEMPLATE/*.yml`), `docs/SECURITY.md` for private security reports. README has a "Feedback and contributing" section. | P0 |
| REPO-8 | **Donations**: README "Support the project" section + About button + `.github/FUNDING.yml` (shows GitHub's ♥ Sponsor button on the repo). Optional; never unlocks anything; no in-app nagging. Platform: see Q27. | P0 |
| REPO-9 | README **Terms of use** in plain words: free for personal and commercial use, MIT licence, your data stays local, no warranty, not financial advice. | P0 |
| REPO-10 | **Branding**: Finwise logo in `assets/` (`logo.svg` icon; `logo-wordmark-light.svg` / `-dark.svg`). The app icons for the web app (`public/icons/`, 192 and 512 px plus an Apple touch icon) are made from `logo.svg`. Shown in the sidebar, lock screen, About and the README. | P0 |
| REPO-11 | README: **How Finwise was made** (idea from general practice + the author's experience; inspired by Actual; design and code co-developed with Claude) and a **Disclaimer**: as-is, no warranty, no liability for data loss, wrong numbers or decisions, not financial advice, the user is responsible for checking and backups, PIN security limits, AI-assisted code. The About page links to it. | P0 |
| REPO-6 | **Renaming the app later is safe**: browser storage and the Drive files are identified by fixed internal keys (`finwise` storage, `fw*` file properties), not by the display name, so the name can change without moving data. A repo rename changes the web address, so it needs a redirect page. | P0 |
| REPO-1 | Public GitHub repo: `README.md` and `LICENSE` in the root; `CONTRIBUTING.md`, `SECURITY.md`, `PRIVACY.md` and `CHANGELOG.md` in `docs/`; issue templates. | P0 |
| REPO-2 | **Personal data is never committed.** The repo lives in its own folder, separate from your data files (see Q3). `.gitignore` blocks `*.json` data, `*.xlsx` and backups. | P0 |
| REPO-3 | CI on every push: lint, type-check, tests, build. | P0 |
| REPO-4 | Sample/demo budget with **fake** data for screenshots and testing. | P0 |

## 8. Non-functional

| ID | Requirement |
|----|-------------|
| NFR-1 | **No telemetry.** The only network traffic is loading the app from GitHub Pages and, if the user signs in, Google sign-in and the Google Drive API. A Content Security Policy enforces this. |
| NFR-2 | Opens a file with 50,000 transactions in under 2 seconds; typing in the table has no lag. |
| NFR-3 | No data loss on crash or power cut (SQLite transactions + backups). |
| NFR-4 | Tests for all money and bucket maths (§4) and every importer. |
| NFR-5 | The whole app stays small (about 2–3 MB) so it opens quickly. |

## 9. Proposed tech stack (my recommendation, Q4)

| Part | Choice | Why |
|------|--------|-----|
| Language | **TypeScript** | One language for everything; close to your old JS tool. |
| UI | **React** | Largest ecosystem; Actual uses it too. |
| Delivery | **Web app (PWA)** on GitHub Pages, built with Vite | Free, no installer, no signing, automatic updates. (v0.1 used Electron; dropped in v0.2.) |
| Database | **SQLite** via sql.js (WebAssembly) | Same files in the browser and in tests; one file per year. |
| Sync | **Google Drive API** + Google Identity Services | The user's own storage; no Finwise server. |
| Charts | Recharts | Simple React charts. |
| Tests | Vitest + Playwright | Unit + UI tests. |

## 10. Proposed releases

| Version | Contents |
|---------|----------|
| **v0.1** ✅ shipped | Budget files · all accounts with on/off-budget · transactions, transfers, splits, undo · Needs/Wants/Investment plan + 3-month envelope budget page · Recurring button · Settings (General/currency, Budget plan, Categories, Display, Data, About) · CSV/Excel import with duplicates · report dashboard with widgets W1–W6, W8, W10 · full + year-wise export/import · **import from Actual** · yearly database files with automatic rollover · daily + yearly backups with second location · Mac + Windows installers (since replaced by the web app) |
| **v0.2** ✅ shipped | Web app (PWA) on GitHub Pages · offline · automatic updates · Google Drive sync with conflict handling · optional Drive password · local folder copy · backup reminder |
| **v0.3** ✅ shipped | Danger zone: delete backups, entries, categories or a budget; start from scratch · Drive trash |
| **v0.4** ✅ shipped | New design and dark theme · welcome page with privacy message · sample banner · row spacing |
| **v0.5** ✅ shipped | Set to zero / close account choices · totals agree everywhere |
| Next | Rules, schedules, reconcile, widgets W7, W9, W11–W13, full-size widget view, OFX/QIF, Actual CSV import, Lock year, update check, app lock (if Q10 = yes) |
| v0.3 | Widgets W14–W16, multiple dashboards, privacy mode, command palette, bucket colour editing |
