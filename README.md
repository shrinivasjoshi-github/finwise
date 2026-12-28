<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-wordmark-dark.svg">
    <img src="assets/logo-wordmark-light.svg" alt="Finwise" width="360">
  </picture>
</p>

# Finwise

*Financial + wisdom.* **Private budgeting built around Needs, Wants and Investment. A free web app for Mac and Windows: nothing to install, works offline, keeps your data with you.**

<p align="center"><a href="https://shrinivasjoshi-github.github.io/finwise/"><b>▶ Open Finwise</b></a></p>

Plan your month top-down (*"₹1,00,000: 50% Needs, 20% Wants, 30% Investment"*), then give every rupee a job bottom-up with envelope budgeting. Finwise shows where the two agree, where you overspent and how much you really invested.

Your data stays with you: in your browser, and in **your own Google Drive** if you choose. Finwise has no server, no Finwise account and no bank logins.

> **Use at your own risk.** Finwise is free software provided as is, with no warranty. Please read the [Disclaimer](#%EF%B8%8F-disclaimer) before relying on it.

> Status: **v0.2.** Finwise is a web app with optional Google Drive sync. Expect rough edges. See the [Roadmap](#%EF%B8%8F-roadmap).

---

## ✨ Features

**Budgeting**
- **Needs / Wants / Investment split**: set a monthly budget and percentages per year; every category group belongs to one bucket
- **Two budget styles**: **Envelope** (default; leftovers roll over, overspending comes out of next month) or **Tracking** (plan vs. spent, each month fresh)
- **3-month view**: the last two months and this month side by side, each with To Budget and bucket bars (spent vs. target)
- **Month menu (⋮)**: copy last month's budget, set budgets to zero, or set them to the 3, 6 or 12 month average of what you spent
- Months keep the same comfortable width whether you show 1, 2 or 3 of them. Each shows Available funds, Overspent last month, Budgeted and **To Budget**, plus how Needs / Wants / Investment compare with your plan (amount and %)
- Categories are listed **alphabetically** within each group (numbers sort naturally: D2 before D10)
- **Recurring** button: rent, EMIs, SIPs and bills by month, showing paid, missed and due
- **Click a Spent amount** on the Budget page to see that category's transactions for the month and add a new one with the category and month already filled in
- Quick edits on the Budget page (right-click or ⋯): rename, move, hide, set planned amount, mark recurring, delete

**Accounts and transactions**
- Every kind of account: bank, cash, credit card, UPI wallet, PPF, EPF, NPS, mutual funds, stocks, FD, gold, loans, property
- Each account is **on-budget** (spendable) or **off-budget** (tracked for net worth); change it later in Edit account
- Fast keyboard entry, payee memory, transfers, split transactions, cleared flag, search
- **Undo / redo** (⌘Z / Ctrl+Z) for every change
- Transfers from an on-budget account to an off-budget one (e.g. bank → PPF) with an Investment category count as **invested**
- Net worth **without** (default) or **with** off-budget accounts

**Import, no bank login needed**
- Bank statement **CSV** import with column matching and **duplicate detection**
- **Import from Actual Budget** (its *Export data* `.zip`): accounts, categories, transactions, splits, transfers and budget amounts; you choose the bucket for each category group
- Excel, OFX/QIF and rules *(planned)*

**Reports dashboard**
- Widgets you can add, remove, drag to reorder and resize: Summary, Monthly spending trend, This month trend, Needs/Wants/Investment vs plan, Cash flow (3-month average), Net worth, Net worth summary, Alerts, Spending patterns, Savings rate, Top categories, Recurring status
- View by month, quarter or year, for any year

**Private and safe**
- **Works offline.** Every change is saved in your browser first; no internet needed
- **Google Drive sync (optional):** your budget is kept in a *Finwise* folder in **your own** Google Drive and works on any computer. Finwise can only see the files it creates
- **Password-protect the Drive copy (optional):** files are encrypted in your browser before upload
- **Changed on two computers?** Finwise asks which version to keep (default: the one you're working on) and never overwrites silently. It waits until you pause instead of interrupting your typing
- **Local folder copy** in Chrome and Edge; a one-click **backup download** in every browser
- Each budget is a small set of SQLite files, **one per year**; older years load only when you open them
- Automatic rollover on 1 January, with a **yearly backup** that is never deleted automatically
- Autosave, **daily backups** (last 30 kept), manual backup, restore as a new budget
- **Export the whole budget or a single year** and import it anywhere
- Lock a year against accidental changes
- **Danger zone** (Settings): delete old backups, the entries of a month or year, all categories, or the whole budget, or **start from scratch** with balances you choose. Finwise shows exactly what will go and asks you to type a word to confirm. Locked years are protected, and files deleted from Google Drive go to its trash
- No telemetry, no ads, no Finwise server

**Make it yours**
- Currency selector, Indian / International / European number format, date format, hide decimals
- Light, Soft light, Dark or System theme; Inter, Calibri or system font; bucket colours

## ▶ Open Finwise

**[https://shrinivasjoshi-github.github.io/finwise/](https://shrinivasjoshi-github.github.io/finwise/)**

Nothing to download and no security warnings. It works in **Chrome, Edge, Brave, Safari and Firefox** on Mac and Windows.

**Install it as an app (optional, recommended):** it gets its own icon and window and opens even without internet.

| Browser | How |
|---|---|
| Chrome, Edge, Brave | Click the **Install** icon at the right of the address bar (or menu ⋮ → *Install Finwise*) |
| Safari on Mac | **File → Add to Dock** |
| Firefox | Bookmark it; Firefox has no install option on desktop |

**Updates are automatic.** When a new version is released, Finwise shows **"A new version of Finwise is ready → Reload"**. Your data is not touched by updates. Every version is listed on the [Releases page](https://github.com/shrinivasjoshi-github/finwise/releases).

> Phones: Finwise opens on phones too, but the screens are designed for computers for now.

## 🚀 Getting started

1. **Open Finwise** and, if you like, **Sign in with Google** to keep your budget in your Google Drive.
2. **Create a budget**, or click **Explore with sample data** to try Finwise with made-up numbers first.
3. **Pick your currency** in Settings → General (₹ INR by default).
4. **Add accounts**: *on-budget* for everyday money, *off-budget* for PPF, mutual funds, loans and so on.
5. **Set your plan** in Settings → Budget: monthly budget plus Needs / Wants / Investment % for the year.
6. **Adjust categories** in Settings → Categories (a starter set is included), give them planned amounts, then use a month's **⋮** menu on the Budget page (e.g. *Copy last month's budget*) or type amounts directly.
7. **Add or import transactions** and watch each bucket fill up.

Coming from Actual Budget? In Actual choose **Settings → Export data**, then in Finwise choose **Import from Actual Budget** on the start screen.

## 💾 Where your data is saved

| Copy | When | Notes |
|---|---|---|
| **This browser** | Always, instantly | Works offline. Clearing your browser's *site data* for Finwise deletes this copy, so keep one of the others too |
| **Google Drive** | If you sign in; about 15 seconds after you stop editing, and when you close the tab | In the **Finwise** folder of your My Drive. Install [Google Drive for Desktop](https://www.google.com/drive/download/) to also see these files as normal files on your computer |
| **Local folder** | If you choose one (Chrome and Edge only) | Every change is also written to that folder |
| **Backup file** | When you click *Download backup* | Works in every browser. Finwise reminds you weekly if you have no other copy |

All of this is in **Settings → Data & backups**.

```
Finwise/
  budgets/<budget>/budget.json        name and format version
  budgets/<budget>/main.sqlite        accounts, categories, plans, settings
  budgets/<budget>/years/2026.sqlite  one file per year: transactions and budget amounts
  backups/<budget>/daily|yearly|manual/*.zip
```

**New computer?** Open Finwise and sign in with the same Google account; your budgets appear. Without Google Drive, use **Export everything** and then **Import Finwise export** on the new computer. Please don't edit or move the files in the Drive folder by hand. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 🛠️ Build from source

Requires **Node.js 22 LTS** and Git.

```bash
git clone https://github.com/shrinivasjoshi-github/finwise.git
cd finwise
npm install
npm run dev        # run Finwise at http://localhost:5183 while you change the code
npm test           # run the tests
npm run build      # build the web app into ./dist
npm run preview    # try the built app (offline mode and updates work here)
```

Google Drive sign-in needs a Google OAuth client ID in `VITE_GOOGLE_CLIENT_ID` (for example in a `.env.local` file). Without it, Finwise works fully but without Drive.

### Publishing a new version

```bash
npm version patch          # 0.2.0 → 0.2.1 (use minor for new features)
git push --follow-tags
```

The `v*` tag starts GitHub Actions: it tests, builds and publishes the web app to GitHub Pages and creates a Release with the link. Open copies of Finwise then show the **Reload** prompt. Pushing to `main` without a tag only runs the tests; users get nothing until you tag a version.

## 🗺️ Roadmap

| Version | Planned |
|---|---|
| v0.1 | Budgets, on/off-budget accounts, transactions, transfers, splits, undo; N/W/I plan; Envelope + Tracking; 3-month view; Recurring; CSV + Actual import; full and year export/import; yearly files with rollover; backups; reports dashboard |
| v0.2 | Web app: no install, works offline, automatic updates; Google Drive sync with conflict handling; optional password-protected Drive copy; local folder copy; backup reminder |
| **v0.3** (this) | Danger zone: delete backups, entries, categories or a budget, and start from scratch |
| Next | App lock (PIN), phone-friendly screens, rules, schedules, reconcile, Excel and OFX/QIF import, more widgets |
| Later | Tags, goals, custom reports, phone companion (to be decided) |

Full planning document: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md).

## 🐞 Bugs, ideas and questions

Feedback is very welcome.

| I want to… | Where |
|---|---|
| Report a bug | [Open a bug report](https://github.com/shrinivasjoshi-github/finwise/issues/new?template=bug_report.yml) |
| Suggest a feature | [Open a feature request](https://github.com/shrinivasjoshi-github/finwise/issues/new?template=feature_request.yml) |
| Ask a question or share an idea | [GitHub Discussions](https://github.com/shrinivasjoshi-github/finwise/discussions) |

You can also use **Help → Report a bug / Request a feature** in the app's sidebar. **Nothing from your budget is ever sent.** Please don't paste real account numbers or amounts into public issues.

Security problems: please report them privately as described in [SECURITY.md](SECURITY.md), not in a public issue.

## 🤝 Contributing

Pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first. For bigger changes, open an issue to discuss the idea before you start.

## ♥ Support the project

Finwise is **free**, with no ads, no tracking, no paid tier and nothing locked. If it saves you time or money and you'd like to say thanks:

- ⭐ **Star the repo**: free, and helps others find it
- ♥ **Donate**: *(link coming soon)*
- 🗣️ **Tell a friend**, or share how you use it in Discussions

Donations are completely optional and never unlock anything.

## 📜 Terms of use

- **Free to use** for personal or commercial purposes, forever.
- **Free to copy, change and share** the code, as long as the licence notice stays with it ([MIT licence](LICENSE)).
- **Your data is yours.** It stays in your browser and, if you choose, in your own Google Drive. Finwise has no servers, no Finwise accounts and no tracking.
- **Privacy:** see the [privacy policy](https://shrinivasjoshi-github.github.io/finwise/privacy.html).
- **No warranty, no liability, not financial advice.** See the [Disclaimer](#%EF%B8%8F-disclaimer) below.

## 🎨 The logo

<img src="assets/logo.svg" alt="Finwise icon" width="64" align="left" style="margin-right:12px">

The Finwise icon is three **rising bars** in the bucket colours (blue for **Needs**, slate blue for **Wants**, teal for **Investment**): money given a job and growing over time. The purple **spark** above them is the *wisdom* in *Fin + wise*. The navy rounded square matches the app's sidebar.

The logo was **created with AI** (Claude) for this project. It needs **no credit or attribution**: use it freely, under the same MIT licence as the code.

<br clear="left">

## 💡 How Finwise was made

- **The idea** comes from general, widely used budgeting practice (the Needs / Wants / Investment split and envelope budgeting) and from the author's own experience of managing a household budget over the years.
- **Inspired by** [Actual Budget](https://actualbudget.org/). Finwise is an independent project, shares no code with Actual and is not affiliated with it.
- **Design and code** were created by the author **together with [Claude](https://claude.com/claude-code)**, Anthropic's AI assistant, used as a co-developer for requirements, design, code and documentation. Every change was reviewed and accepted by the author.
- Built with React, TypeScript, Vite, [sql.js](https://github.com/sql-js/sql.js), [fflate](https://github.com/101arrowz/fflate) and [Papa Parse](https://www.papaparse.com/). Fonts: [Inter](https://rsms.me/inter/) and [Carlito](https://github.com/googlefonts/carlito) (SIL Open Font Licence).

## ⚠️ Disclaimer

**Please read before using Finwise.**

1. **No warranty.** Finwise is provided **"as is"**, without warranty of any kind, express or implied, including fitness for a particular purpose, accuracy or freedom from bugs (see the [MIT licence](LICENSE)).
2. **No liability.** The author(s) and contributors are **not responsible or liable** for any loss, damage, cost or consequence arising from using, or being unable to use, Finwise. That includes **data loss or corruption, wrong calculations, missed payments, financial decisions, or security incidents**.
3. **Not financial advice.** Finwise is a record-keeping tool. Nothing it shows (targets, percentages, reports, alerts) is financial, investment, tax or legal advice. Consult a qualified professional for those.
4. **Your responsibility.** You are responsible for the data you enter, for **checking important numbers** against your bank and official statements, and for **keeping backups**. Finwise makes backups automatically, but please also keep a copy somewhere else (Google Drive, a local folder or a downloaded backup).
5. **Security limits.** Finwise has no app lock yet: anyone who can use your computer and browser can open it. If you use Google Drive, the security of your budget there depends on your Google account, so use a strong password and 2-step verification. The optional Drive password cannot be recovered if you forget it.
6. **AI-assisted code.** Parts of Finwise were written with the help of an AI assistant. The code is reviewed and tested, but like any software it may contain mistakes. Report anything suspicious through [Issues](https://github.com/shrinivasjoshi-github/finwise/issues).
7. **Third-party files.** Imports from banks or other apps (CSV, Actual exports) depend on those files being correct. Always review the import preview and your balances after importing.

By using Finwise you accept these terms.

## 📄 License

[MIT](LICENSE) © 2026 Finwise contributors
