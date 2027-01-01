<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-wordmark-dark.svg">
    <img src="assets/logo-wordmark-light.svg" alt="Finwise" width="360">
  </picture>
</p>

# Finwise

*Financial + wisdom.* **Private budgeting built around Needs, Wants and Investment. A free web app for Mac and Windows: nothing to install, works offline, keeps your data with you.**

<p align="center"><a href="https://shrinivasjoshi-github.github.io/finwise/"><b>▶ Open Finwise</b></a></p>

Plan your month top-down (*"₹1,00,000: 50% Needs, 20% Wants, 30% Investment"*), then give every rupee a job with envelope budgeting. Finwise shows where the two agree, where you overspent and how much you really invested.

Your data stays in your browser, and in **your own Google Drive** if you choose. There is no Finwise server, account, bank login, telemetry or ads.

> **v0.5: expect rough edges, and use at your own risk.** Please read the [Disclaimer](#%EF%B8%8F-disclaimer) before relying on Finwise.

## ✨ Features

**Budgeting**
- **Needs / Wants / Investment**: a monthly budget and percentages for each year; every category group belongs to one bucket
- **Envelope** (default: leftovers roll over, overspending comes out of next month) or **Tracking** (plan vs. spent, each month fresh)
- **1 to 3 months side by side**, each with To Budget and how every bucket compares with your plan
- **Month menu (⋮)**: copy last month, set to zero, or use your 3, 6 or 12 month average spending
- **Click a Spent amount** to see that category's transactions and add one; right-click a category to rename, move, hide, plan or delete it
- **Recurring**: rent, EMIs, SIPs and bills by month, showing paid, missed and due

**Accounts and transactions**
- Bank, cash, cards, UPI wallets, PPF, EPF, NPS, mutual funds, stocks, FDs, gold, loans and property
- **Everyday** accounts (spendable, in your budget) and **long-term** accounts (net worth only), changeable later. Available balance + long-term = total net worth
- Transfers to long-term accounts with an Investment category (e.g. bank → PPF) count as **invested**
- Fast keyboard entry, payee memory, transfers, splits, cleared flag, search, and **undo / redo** for every change

**Import and reports**
- Bank statement **CSV** with column matching and duplicate detection
- **Import from Actual Budget**: accounts, categories, transactions, splits, transfers and budget amounts
- **Reports dashboard** by month, quarter or year: 12 widgets to add, remove, move and resize, including spending trends, cash flow, net worth, savings rate and alerts

**Private and safe**
- **Works offline**, with every change saved at once
- **Google Drive sync (optional)**: use your budget on any computer. Finwise sees only the files it creates, and can encrypt them with a password before upload
- **Changed on two computers?** Finwise asks which version to keep and never overwrites silently
- **Backups**: daily (last 30 kept), yearly (never deleted automatically) and manual; restore as a new budget
- **Export and import** a whole budget or a single year; lock a year against accidental changes
- **Danger zone** (Settings): delete backups, a month or year of entries, all categories or the whole budget, or **start from scratch**. You see what will go and type a word to confirm. Locked years are protected, and deleted Drive files go to Drive's trash

**Make it yours**: currency, number and date formats, hidden decimals, Light / Soft light / Dark / System theme, fonts, row spacing and bucket colours.

## 🚀 Getting started

1. **[Open Finwise](https://shrinivasjoshi-github.github.io/finwise/)** in Chrome, Edge, Brave, Safari or Firefox. Sign in with Google if you want Drive sync.
2. **Create a budget**, or try **Explore with sample data** first.
3. **Set your currency** in Settings → General (₹ INR by default), and your **monthly budget and N/W/I %** in Settings → Budget.
4. **Add accounts**: everyday for bank, cash and cards, long-term for PPF, mutual funds, loans and so on.
5. **Adjust the starter categories** in Settings → Categories, then type budget amounts or use a month's **⋮** menu.
6. **Add or import transactions** and watch each bucket fill up.

**Coming from Actual Budget?** Use **Settings → Export data** there, then **Import from Actual Budget** on Finwise's start screen.

**Install it as an app (optional, recommended)** for its own icon and window:
- **Chrome, Edge, Brave**: the **Install** icon in the address bar, or menu ⋮ → *Install Finwise*
- **Safari on Mac**: **File → Add to Dock**
- **Firefox**: no install option on desktop, so bookmark it

**Updates are automatic**: click **Reload** when Finwise says *A new version is ready*. Your data is not touched. All versions are on the [Releases page](https://github.com/shrinivasjoshi-github/finwise/releases). Finwise opens on phones, but the screens are designed for computers for now.

## 💾 Where your data is saved

| Copy | When | Notes |
|---|---|---|
| **This browser** | Always, instantly | Clearing Finwise's *site data* deletes this copy, so keep one of the others too |
| **Google Drive** | If you sign in: about 15 seconds after you stop editing, and when you close the tab | In the **Finwise** folder of My Drive. [Google Drive for Desktop](https://www.google.com/drive/download/) also shows it as normal files on your computer |
| **Local folder** | If you choose one (Chrome and Edge only) | Every change is also written there |
| **Backup file** | When you click *Download backup* | Works in every browser, with a weekly reminder if you have no other copy |

Manage these in **Settings → Data & backups**.

**New computer?** Sign in with the same Google account and your budgets appear. Without Drive, use **Export everything**, then **Import Finwise export**.

Each budget is a small set of SQLite files, one per year. Please don't edit or move them in Drive by hand. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 🗺️ Roadmap

- **Next**: app lock (PIN), phone-friendly screens, rules, schedules, reconcile, Excel and OFX/QIF import, more widgets
- **Later**: tags, goals, custom reports, phone companion (to be decided)

Shipped so far: [docs/CHANGELOG.md](docs/CHANGELOG.md). Full plan: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md).

## 🛠️ Build from source

Requires **Node.js 22 LTS** and Git.

```bash
git clone https://github.com/shrinivasjoshi-github/finwise.git
cd finwise
npm install
npm run dev        # http://localhost:5183
npm test           # run the tests
npm run build      # build into ./dist
npm run preview    # try the built app (offline mode and updates work here)
```

Google Drive sign-in needs a Google OAuth client ID in `VITE_GOOGLE_CLIENT_ID` (e.g. in `.env.local`). Everything else works without it.

**Publish a version:** add its section to `docs/CHANGELOG.md`, then run `npm version patch` (or `minor` for new features) and `git push --follow-tags`. The `v*` tag makes GitHub Actions test, build, deploy to GitHub Pages and create a Release. Pushing `main` without a tag only runs the tests.

## 🐞 Feedback and contributing

- [Report a bug](https://github.com/shrinivasjoshi-github/finwise/issues/new?template=bug_report.yml), [request a feature](https://github.com/shrinivasjoshi-github/finwise/issues/new?template=feature_request.yml) or [ask a question](https://github.com/shrinivasjoshi-github/finwise/issues/new?template=question.yml), here or from **Help** in the app. **Nothing from your budget is ever sent.** Please don't post real account numbers or amounts.
- **Security problems**: report them privately, as described in [docs/SECURITY.md](docs/SECURITY.md).
- **Pull requests** are welcome: read [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md), and open an issue first for bigger changes.

## ♥ Support the project

Finwise is free, with no paid tier and nothing locked. To say thanks, ⭐ **star the repo**, 🗣️ **tell a friend** or ♥ **donate** *(link coming soon)*. Donations are optional and never unlock anything.

## 💡 How Finwise was made

- **The idea** comes from widely used budgeting practice and the author's own experience of managing a household budget.
- **Inspired by** [Actual Budget](https://actualbudget.org/). Finwise is independent, shares no code with it and is not affiliated with it.
- **Design and code** were created by the author **together with [Claude](https://claude.com/claude-code)**, Anthropic's AI assistant, used as a co-developer for requirements, design, code and documentation. Every change was reviewed and accepted by the author.
- **The logo** was created with AI (Claude): three rising bars for Needs, Wants and Investment, and a spark for wisdom. Use it freely under the MIT licence, with no credit needed.
- **Built with** React, TypeScript, Vite, [sql.js](https://github.com/sql-js/sql.js), [fflate](https://github.com/101arrowz/fflate) and [Papa Parse](https://www.papaparse.com/). Fonts: [Inter](https://rsms.me/inter/) and [Carlito](https://github.com/googlefonts/carlito) (SIL Open Font Licence).

## ⚠️ Disclaimer

**Please read before using Finwise. By using it you accept these terms.**

1. **No warranty.** Finwise is provided **"as is"**, without warranty of any kind, express or implied, including fitness for a particular purpose, accuracy or freedom from bugs.
2. **No liability.** The author(s) and contributors are **not responsible or liable** for any loss, damage, cost or consequence of using, or being unable to use, Finwise. That includes **data loss or corruption, wrong calculations, missed payments, financial decisions and security incidents**.
3. **Not financial advice.** Nothing Finwise shows is financial, investment, tax or legal advice. Consult a qualified professional for those.
4. **Your responsibility.** You are responsible for the data you enter, for **checking important numbers** against your bank and official statements, for reviewing imports, and for **keeping backups** somewhere else too.
5. **Security limits.** There is no app lock yet: anyone who can use your computer and browser can open Finwise. Your Drive copy is only as safe as your Google account, so use a strong password and 2-step verification. A forgotten Drive password cannot be recovered.
6. **AI-assisted code.** Parts of Finwise were written with an AI assistant. The code is reviewed and tested, but may contain mistakes. Please [report anything suspicious](https://github.com/shrinivasjoshi-github/finwise/issues).

## 📄 License and privacy

[MIT](LICENSE) © 2026 Finwise contributors. Free to use, copy, change and share, for personal or commercial purposes, as long as the licence notice stays with the code. Your data is yours: see the [privacy policy](https://shrinivasjoshi-github.github.io/finwise/privacy.html).
