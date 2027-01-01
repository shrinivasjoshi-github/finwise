# Changelog

## 0.5.6 — Clearer limit, planned and spent

- **Month box:** Needs, Wants and Investment now show three amounts: your limit, what you planned and what you spent. The only % left is your limit. In the bar, light is planned, solid is spent and the full bar is your limit
- **Table:** the percentages have a heading, **% of plan**: each one is a share of your whole monthly plan
- **Fixed:** with 3 months in a small window, amounts touched the edge of the month box
- The sample budget uses the same plan in both years, so its figures are easier to follow

## 0.5.5 — Planned % of your plan

- **Budget page:** each planned amount shows its share of your monthly plan, for Needs / Wants / Investment, every group and every category
- **Month box:** Needs, Wants and Investment show the same planned % next to the name
- Needs or Wants turns red when you plan more than its limit
- The % is left out where there is no room for it, for example with 3 months in a small window
- **Fixed:** the + or − in the month box could drop onto its own line

## 0.5.4 — Bigger Finwise name

- The Finwise logo and name in the side menu are bigger, with a separator line below
- **Fixed:** separator lines in the side menu disappeared in short windows

## 0.5.3 — Delete an account

- **Delete account** is in Edit account, next to Close account, for both active and closed accounts
- Finwise suggests closing first, because deleting also removes the account's past entries from your budget and Reports
- If the account still has money, you choose: move it to another account or remove it too
- Other accounts keep their balances: the other side of a transfer stays as a normal entry
- A backup is made first, and you can undo until you close Finwise

## 0.5.2 — Clearer balances and month box

- **Side menu:** three lines that add up: **Available balance** (bank, cash, cards) + **Long-term accounts** (PF, PPF, FD, funds, loans) = **Total net worth**. They replace Current balance and the With / Without off-budget switch
- On-budget accounts are now called **Everyday accounts** and off-budget ones **Long-term accounts**. They work as before
- **Fixed:** Current balance could show zero because of a hidden setting. The "Include in Current balance" setting is gone
- **Month box (Tracking budgets):** shows how the month went: Started with, Income, Spent, Invested and what is left. "Saved" is gone. Uncategorised entries get their own line, so it always adds up
- **Fixed:** opening balances were counted as income on the Budget page and in Reports
- **Fixed:** "Ignore it and force zero" could make Income too low, and removing uncategorised money from a closed account made To Budget too low in Envelope budgets
- Long category names have more room when 1 or 2 months are shown, and show the full name when you point at them

## 0.5.1 — Simpler reports and side menu

- **Reports** is one page again. The All, Standard and Custom buttons are gone, and **Add widget** and **Reset layout** are always there. Your own layout is kept
- **Add widget** marks the widgets already on your page with **✓ Added**, so the same one isn't added twice
- The side menu shows only accounts and amounts. A closed account that still has money is now shown under **Alerts** in Reports and on that account's own page, with the same **Fix this** link

## 0.5.0 — Balances that agree, and report views

- **Fixed:** an account closed with money still in it was left out of the side menu but still counted in Reports. They now show the same net worth
- **Closing an account that has money** now asks what to do with it: **adjust** it to zero with one entry, **move** it to another account, or **ignore it and force zero** without an entry
- **Set balance to zero** is in every account's Edit window, with the same three choices. All of them can be undone
- If you closed an account with money before this version, the side menu shows it with a **Fix this** link, because the money is still counted in To Budget. Nothing is changed until you choose
- The side menu says when an account is **not counted** in Current balance
- **Reports** has three views: **All** (every report on one screen), **Standard** (the main five) and **Custom** (your own layout, where you add, move and resize). Finwise remembers your choice, and a layout you already changed opens in Custom
- **Fixed:** money in an account dated before the budget's first year was missing from To Budget
- **Fixed:** adding an account dated in an earlier year, or changing an old opening balance, could leave this year's balance wrong. Existing budgets are corrected once when opened, so To Budget may change if yours was affected
- **Fixed:** a new account now becomes the primary one if the old primary account is closed

## 0.4.0 — New look

- **New design** on every page: cleaner cards, tables and buttons, with **To Budget** shown first in each month. The navy menu stays
- **New dark theme**: a soft blue-grey instead of near-black, with gentler text, red and green
- **New welcome page** that says where your data is kept: in this browser, and in your own Google Drive only if you sign in. It is never sent to the developer
- **Explore a sample budget** is easier to find, and a banner reminds you its numbers are made up. **Start my own budget** takes you back to the welcome page
- **Row spacing**: choose Comfortable or Compact in Settings → Display
- Income has its own colour in charts, so it no longer looks like Investment. A colour you picked yourself is kept
- **Fixed:** the privacy policy link could open the app instead of the policy

## 0.3.4 — Neutral examples

- Examples, sample data and account types no longer use the names of real banks, shops or companies. Your own accounts keep their names and types

## 0.3.3 — Ask a question, first-visit fix

- **Fixed:** the first time you opened Finwise in a browser, the page could reload by itself after a moment and undo your first click
- **Help → Ask a question** opens a short form on GitHub. Nothing from your budget is sent
- Shorter README, and the project documents now live in `docs/`

## 0.3.2 — Readable update message

- The **A new version is ready** message in the sidebar now has clear, readable colours in every theme and fits on one line

## 0.3.1 — Housekeeping

- Tidied the project's commit history. The app works exactly as in 0.3.0, and your data is not touched

## 0.3.0 — Danger zone

- **Settings → Danger zone**, with five actions. Each shows exactly what will go and asks you to type a word to confirm:
  - **Delete backups** by year and type, from this computer, Google Drive or both (keeps the newest one unless you untick it)
  - **Delete entries** of one month or one year, and choose whether balances stay as they are today, change, or start from zero
  - **Delete all categories**, keeping the groups, deleting them too, or going back to the starter list
  - **Start from scratch** with today's balances, zero, or amounts you type; a backup is always made first
  - **Delete this budget** with its backups, here and in Google Drive
- Deleting entries or categories and starting from scratch can be undone until you close Finwise
- Files deleted from Google Drive now go to the **Drive trash** (about 30 days) instead of being deleted for good. This includes old daily backups
- A budget deleted on one computer now closes on the others instead of being saved back
- **Fixed:** undoing a change made before you opened an older year could empty that older year

## 0.2.3 — Add spending straight from the budget

- **Click a Spent amount** on the Budget page: you see that category's transactions for the month, and a new row is ready with the category and month already filled in
- Months keep a fixed, comfortable width when you show 1 or 2 of them (no more stretching), and the category column is wider
- **Report widgets can be moved again:** drag the ⠿ handle, or use the ← → buttons on each widget
- README: Actual Budget is credited once instead of throughout


## 0.2.2 — Tidier budget page, calmer saving

- **Budget page closer to Actual:** each month has a **⋮ menu** with *Copy last month's budget*, *Set budgets to zero* and *Set budgets to 3 / 6 / 12 month average* (replaces "Fill from plan")
- Month summary like Actual: Available funds, Overspent last month, Budgeted and a large **To Budget**
- Needs / Wants / Investment lines are easier to read: amount, plan and % side by side
- Removed the small "plan" text next to every category (the Budgeted column already shows it)
- Categories are sorted **A→Z** within each group (D2 before D10)
- Wider sidebar so account names and balances fit
- Net worth now shows **Without off-budget** by default
- Report charts no longer stretch: text and bars keep their shape at any widget width
- **Calmer saving:** no "Saving…" flicker while typing; Google Drive uploads about 15 seconds after you stop editing
- **Changed on two computers:** the default choice is now *Keep the version I'm working on*, and the question waits until you pause instead of interrupting
- Fixed: an edit made during an upload could stay unsent until the next edit; Drive version bumps without a content change no longer cause a false "changed on two computers"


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
