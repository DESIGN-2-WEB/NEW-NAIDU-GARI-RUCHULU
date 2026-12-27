# New Naidu Gari Ruchulu: Billing POS

**Fast thermal-print billing and sales analytics for restaurant management.**

Family Restaurant, Old NH5 Road, Kosingpuram Junction, Palasa

---

## Contents

1. [Overview](#overview)
2. [Features](#features)
3. [Tech stack](#tech-stack)
4. [Local development](#local-development)
5. [Configuration](#configuration)
6. [Deploy to Vercel](#deploy-to-vercel)
7. [Restaurant settings](#restaurant-settings)
8. [Staff accounts](#staff-accounts)
9. [Printer setup](#printer-setup)
10. [Bills, reports and backups](#bills-reports-and-backups)
11. [Security](#security)
12. [Troubleshooting](#troubleshooting)
13. [Development](#development)
14. [Credits](#credits)

---

## Overview

A point-of-sale and counter billing system for New Naidu Gari Ruchulu. Staff
sign in, build a bill from the restaurant's menu, and print it on an 80 mm
thermal printer; the owner follows sales in an analytics dashboard and manages
the menu, the restaurant's details and staff accounts. A separate sys admin
link holds every account, backups and reports. Everything about the
restaurant, from its name and menu to its accounts, is kept in the database,
not in the code.

| Page | Path | Access | Purpose |
|---|---|---|---|
| Sign-in | `/billing/login` | staff | Choose an account and sign in |
| Billing | `/billing` | admin, cashier | Build a bill, print the receipt and token slip |
| Analytics | `/billing/analytics` | admin | Sales figures, charts, earnings by category, bill register, Excel report |
| Management | `/billing/management` | admin (cashier: *My account* only) | Restaurant details, cashier accounts, own password |
| Sys admin | `/sysadmin` | sys admin | Every account and password, Backup & restore, reports, settings |

## Features

### Billing counter

- **The menu as photo cards**, in the restaurant's menu order, each with its
  price and a picture loaded from a web link, readable in both themes.
- **Fast billing**: tap menu items (sizes such as solo / duo / family where an
  item has them), set quantities, table, payment, order type and a discount %.
  The **+** button adds a one-off item. **Print** saves the bill (so the slip
  carries its real number), then opens the print dialog.
- **Printed bill and token slip** for an **80 mm thermal printer** (e.g. TVS
  RP3200 Lite): bill number, date and time, items, totals and the closing lines
  from the settings (for example *"Thank you! Visit again"*), then the
  customer's token slip (items only) on its own page, so the cutter separates
  them. Set the printer up once; see [Printer setup](#printer-setup).

### Menu (admin, gear menu)

- **Categories**: add, delete, and **Category view**: drag the category
  buttons into a new order and save it.
- **Menu items**: add, edit, delete, and **Item view**: drag the items of a
  category into a new order and save it.
- **Add item is one form**: a name and a price make an ordinary item; adding a
  second size (e.g. solo / duo) makes it a group item automatically.
- The dialogs stay open for several changes in a row.

### Analytics (admin)

- Today / this week / this month / any date or range: revenue, number of bills,
  average bill, busiest hour, top items, payment methods and a 7-day trend.
- **Earnings by category**: what each menu category earned in the period
  (after bill discounts, so the categories add up to revenue), its share,
  items sold and bills.
- **Bill register** with search and sorting (over several days it sorts by
  day, then bill number), **Manage bill -> Print bill** (reprint any saved
  bill) or **Permanently delete bills**.
- **Excel sales report** for up to 6 months at a time: Summary, Daily Sales,
  Payment Methods, Order Types, Item Sales and the full Bill Register.

### Management (gear menu)

- The admin edits the restaurant's name, tagline, owner, address, phone
  numbers and an optional **GST number** (printed on every bill as *GSTIN*);
  adds and deletes **cashier** accounts and sets a new password for a cashier
  who forgot theirs; and changes their own password under **My account**.
  Cashiers see only *My account*.

### Sys admin (`/sysadmin`)

- Its own link and sign-in (the password only; there is one sys admin
  account), not shown on the staff login list.
- **Accounts**: every account, admins included. View any password (it hides
  again after 30 seconds), set a new one, add or delete accounts.
- **Backup & restore**: download a backup of the menu, categories, settings,
  accounts and the bills of up to 6 months; load one or several backup files
  back (see [Backups](#backup--restore)).
- **Reports**: the Excel sales report for any 6-month range.
- **Kill switch**: shuts every admin and cashier out of the billing portal
  (type `STOP` to confirm, with an optional message for staff) until it is
  turned off again. Every open billing screen is covered by the message
  within a few seconds, without a reload, and comes back the same way with an
  unfinished bill still on it. The server refuses staff as well; no data is
  touched and the sys admin page keeps working.
- **Restaurant details** and **My password**.

### Across the app

- **Works on phones, tablets and computers.**
- **Login page**: the restaurant's name, owner, address and phones beside the
  sign-in form, with the account last used on that device preselected.
- **Install as an app**: the login page has an *Install* button that installs
  the portal with the restaurant logo.
- **Dark and light theme** (gear menu -> Theme), with thin themed scrollbars.
- **Right-click is turned off** (except in text boxes), so the browser's menu
  is not opened by accident at the counter.

### Performance

- **Opens without waiting for the server.** The restaurant settings are kept
  on each device after the first visit, so the first screen appears at once
  while fresh settings load in the background.
- **Small first download.** Analytics, Management and the sys admin page are
  downloaded only when they are opened.
- **No background jobs.** Old bills are removed by a database index rather
  than a scheduled task.

## Tech stack

| Part | Built with |
|---|---|
| Web app | React 19, React Router 7, Vite 8, Chart.js 4, Axios, Lucide icons; Inter and Playfair Display fonts bundled |
| API | Python 3.12+, Flask 3, Flask-JWT-Extended (sign-in tokens), Flask-CORS, bcrypt, cryptography |
| Database | MongoDB Atlas (PyMongo) |
| Reports | openpyxl (Excel) |
| Hosting | Vercel: pages plus the API as a Python function |
| Installable app | A web app manifest and a small service worker |

## Local development

**You need:** Node.js 20.19+ (or 22.12+), Python 3.12+, and a MongoDB Atlas
database.

1. **Install**

   ```bash
   pip install -r requirements.txt
   npm install
   ```

2. **Settings**: copy `.env.example` to `.env` and fill in at least
   `MONGO_URI`, `JWT_SECRET_KEY` and `PASSWORD_VIEW_KEY` (see
   [Configuration](#configuration)). `.env` holds secrets and is never
   uploaded.

3. **Restaurant and accounts**: on a new database, enter the restaurant
   settings ([how](#restaurant-settings)) and create the accounts with their
   passwords ([how](#staff-accounts)). Nothing is created from the code.

4. **Start**, in two terminals:

   ```bash
   python app.py        # API on http://localhost:5000
   ```

   ```bash
   npm run dev          # web app on http://localhost:5173
   ```

   Open <http://localhost:5173/billing/login>. The web app passes `/api` on to
   the API, so everything runs from one address.

## Configuration

API settings come from `.env` locally, or from the host's environment
variables (see `.env.example`):

| Variable | Default | What it does |
|---|---|---|
| `MONGO_URI` | *(required)* | MongoDB connection string |
| `MONGO_DB_NAME` | *(from `MONGO_URI`)* | Only if the database name is not in `MONGO_URI` |
| `JWT_SECRET_KEY` | *(random each start)* | **Set it**, otherwise every restart signs all staff out |
| `PASSWORD_VIEW_KEY` | *(none)* | Locks the copy of each password the sys admin can view; the same value everywhere the API runs. Without it no password can be viewed |
| `JWT_EXPIRY_DAYS` | `30` | How long a sign-in lasts |
| `TZ_OFFSET_MINUTES` | `330` | Restaurant time zone (IST); decides "today" and the daily bill-number reset |
| `CORS_ORIGINS` | `*` | Only when the API runs at a different address from the pages |
| `DEBUG` | `false` | Developer's computer only, never on the internet |
| `PORT` / `HOST` | `5000` / `0.0.0.0` | Where `python app.py` listens |
| `MAX_UPLOAD_MB` | `8` | Largest request the API accepts |

Read when the web pages are built:

| Variable | When to set it |
|---|---|
| `VITE_API_URL` | Only if the API runs at a different address from the pages |
| `SITE_URL` | Only with your own domain (for link previews); Vercel knows its own address |

## Deploy to Vercel

The pages **and** the API run in one Vercel project at one https address.
`vercel.json` already sets everything up: the build, `/api/...` to the Python
function in `api/index.py`, the Mumbai region (next to the database) and the
security headers.

1. **Put the project on GitHub.** `.gitignore` keeps `.env`, `backups/`,
   `logs/` and `node_modules/` out. Keep the repository **private**.
2. **Import the repository in Vercel.** No build settings to change.
3. **Environment variables** (Vercel -> Settings -> Environment Variables), for
   **Production**:

   | Key | Value |
   |---|---|
   | `MONGO_URI` | from `.env` |
   | `JWT_SECRET_KEY` | from `.env` |
   | `PASSWORD_VIEW_KEY` | from `.env` (exactly the same value) |

   Do **not** add `VITE_API_URL` or `CORS_ORIGINS`.
4. **MongoDB Atlas -> Network Access:** allow `0.0.0.0/0`. Vercel has no fixed
   address, so a strong database password is what protects the data.
5. **Deploy**, then open `https://<your-project>.vercel.app/api/health`. It
   should say `"database": "connected"`.

**Updating the live site:** push to `main` on GitHub; Vercel rebuilds by itself
in under a minute. If pushes stop deploying, check Vercel -> Settings -> Git:
the repository must show as connected (reconnect it if it says *Project Link
not found*).

**Good to know**

- Vercel's free plan is for personal, non-commercial use; a business is
  expected to use **Pro**. On usage alone, one restaurant at up to 350 bills a
  day stays far inside the free limits.
- Vercel answers any single request or download with at most 4.5 MB, which is
  why reports and backups cover at most 6 months.
- After a quiet spell the first request takes 1 to 3 seconds longer while
  Vercel wakes the API up.

## Restaurant settings

Nothing about the restaurant is written in the code. One document in the
database (collection `settings`) holds everything the screens, bills and the
Excel report show, and the app loads it when it opens:

| Setting | What it is |
|---|---|
| `name` | Name printed on bills and in the headers |
| `title` | Name in browser tabs, the installed app and the Excel report |
| `shortName` | Short name under the installed app's icon |
| `tagline` | Line under the name, e.g. *Family Restaurant* |
| `location`, `owner` | The address and owner, shown on the login page and in the billing header |
| `phones` | Contact numbers printed on bills |
| `gstNumber` | GSTIN printed on bills (optional) |
| `credit` | Footer line |
| `receiptFooter` | Lines printed at the bottom of every bill (the first one large), e.g. `"Thank you!" "Visit again"` |
| `loginHeadline` | Login page headline, one value per line; `*stars*` highlight words |
| `loginFeatures` | Login page cards as `"icon\|title\|description"`; icons: `receipt`, `chart`, `menu`, `star`, `clock`, `users` |
| `paymentMethods` | Payment choices on a bill; the first is preselected |
| `orderTypes` | Order-type choices on a bill; the first is preselected |
| `tableCount` | Tables in the Table list (1 ... `tableCount`) |
| `sizeOrder` | Order the sizes of a group item are shown in (others follow, cheapest first) |
| `paymentAliases` | Payment names on older bills counted as another method in reports (e.g. `Cash / UPI` -> `Cash`) |

Name, tagline, owner, address, phones and GST number are edited on screen in
**Management -> Restaurant details** (admin) or the sys admin page. Everything
can also be seen or changed from the project folder:

```bash
python -m server.settings show
```

```bash
python -m server.settings set tagline "Family Restaurant"
```

Text with spaces goes in quotes; lists take several values;
`paymentAliases` takes `"old name=new name"` pairs. A change shows on every
screen the next time it is opened (the API keeps a copy for up to a minute).

## Staff accounts

| Role | Accounts | Can use |
|---|---|---|
| sys admin | exactly 1 | Everything an admin can, plus admin accounts, viewing and resetting every password, Backup & restore (`/sysadmin`) |
| admin | 1 or more | Billing, Analytics, menu and categories, deleting bills, restaurant details, cashier accounts |
| cashier | any | Billing and adding one-off items |

The accounts live only in the database. The staff login page lists every admin
and cashier that has a password; the sys admin is not listed and signs in at
`/sysadmin` with the password alone. The admin manages cashier accounts in
**Management -> Users**; the sys admin manages every account on the sys admin
page. Anyone changes their own password under **My account** / **My password**
(it asks for the current one first, and signs out the account's other
devices).

The sys admin account is created once, from the project folder (the typed
password is not shown):

```bash
python -m server.passwords set <email> --role sysadmin --username sysadmin
```

The same command adds or resets any account:

```bash
python -m server.passwords set <email> --role cashier
```

`python -m server.passwords list` shows every account and whether it has a
password (never the password itself).

## Printer setup

The bill prints from the browser, so the **print dialog and the printer's own
settings** decide the paper. Set them once; Chrome and Edge remember them for
that printer.

1. **In the print dialog** (press *Print* on a bill), choose the thermal
   printer, open **More settings** and set:
   - **Paper size:** the printer's 80 mm receipt / roll size
   - **Margins:** None
   - **Scale:** Default
   - **Headers and footers:** off (unticked)
2. **If blank paper still comes out after each slip**, open Windows **Settings
   -> Bluetooth & devices -> Printers & scanners -> *your printer* -> Printing
   preferences**, choose the same 80 mm receipt size there, and switch on the
   driver's option that stops at the end of the printed lines (names differ:
   *paper saving*, *reduce blank space*, *feed/cut at end of page*). Set the
   cutter to cut **after each page**, so the bill and the token slip come out
   separately.
3. Optional, for one-tap printing without the dialog: start Chrome on the
   counter PC with the `--kiosk-printing` option (add it to the end of the
   Chrome shortcut's *Target*); it then prints straight to the default printer
   with those settings.

## Bills, reports and backups

### Bill numbers

Bill numbers start again at **1 at midnight** (restaurant time, IST) and are
handed out one at a time, so two counters never get the same number.
`tests/bill_number_test.py` checks this. Because numbers repeat from day to
day, a bill is always opened by its date and number together.

### Keeping bills

Bills are **deleted automatically once they are older than 18 months**
(548 days). MongoDB does this itself through a TTL index on the bill's date
(`bill_retention`, created at start-up by `server/db.py`), checking about once
a minute, so it needs no scheduled job. To keep bills longer or shorter,
change `BILL_RETENTION_DAYS` in `server/db.py` and raise `SETUP_VERSION` in
`server/bootstrap.py`; the next start applies it. At 350 bills a day, 18 months
is about 190,000 bills, around 100 MB of the free plan's 512 MB.

The admin can also delete a bill at any time (Analytics -> Manage bill ->
**Permanently delete bills**).

### Excel report

Analytics -> download, or sys admin -> Reports; pick up to 6 months. Six
sheets: Summary, Daily Sales, Payment Methods, Order Types, Item Sales and the
full Bill Register, in a plain printable ledger style.

### Backup & restore

On the sys admin page, **Backup & restore**:

- **Download** a compressed `.json.gz` file with the menu, categories, settings
  and accounts (always in full) and the bills between two dates (up to 6
  months). Bills are kept 18 months, so three 6-month files cover all of them.
  The file contains password data: keep it somewhere private.
- **Restore** one or several backup files at once (e.g. a year as two 6-month
  files). A restore never deletes anything: missing bills and accounts are
  added; menu items, categories and settings are put back as they were in the
  file; existing accounts keep their passwords; bill numbering carries on; a
  sys admin account is never added. A copy of the current menu, settings and
  accounts is downloaded first, and the sys admin types `RESTORE` to confirm.

Downloading or restoring does not slow billing down: each request runs on its
own, and a 6-month file is small.

## Security

- **No secrets in the code.** Passwords are stored as bcrypt hashes in the
  database; keys live only in `.env` and the host's environment variables.
- **Every API route checks the role** (`@roles_required`); the server
  recalculates every bill's money.
- **Sign-in attempt limits**: 5 wrong passwords per account and address, or 20
  per address, block sign-in for 15 minutes. The sys admin link has its own
  limit, including a pause for everyone after 25 wrong passwords in 15
  minutes.
- **The staff login list shows names only**, never email addresses.
- **Changing a password signs out the account's other devices.**
- **Viewable passwords** (sys admin only) are kept locked with
  `PASSWORD_VIEW_KEY`, which is not in the database, so a copy of the database
  alone does not reveal them; every view is logged.
- **Security headers** on every page and API answer: no framing by other sites,
  no content sniffing, a strict referrer policy; API answers are never cached.
  A Content-Security-Policy (`vercel.json`) refuses inline scripts and code
  from other sites. If the API ever runs at another address
  (`VITE_API_URL`), add that address to `connect-src` there.
- **Crafted input is refused**: prices and quantities must be ordinary numbers
  within limits, names have a maximum length, and text in the Excel report can
  never become a formula. A cashier can add one-off items only.

## Troubleshooting

| Problem | What to do |
|---|---|
| *Database unavailable* / health check says disconnected | Check `MONGO_URI`; in Atlas -> Network Access allow your address (or `0.0.0.0/0` for Vercel) |
| Everyone was signed out after a restart | Set a fixed `JWT_SECRET_KEY` |
| Changes don't show on the live site | Check Vercel -> Deployments; if nothing was built, reconnect Vercel -> Settings -> Git. Close and reopen installed apps |
| *Too many sign-in attempts* | Wait 15 minutes, then use the right password |
| Sys admin passwords cannot be viewed | Set the same `PASSWORD_VIEW_KEY` locally and on Vercel; older passwords become viewable once they are set again |
| *Pick at most 6 months at a time* | Download reports and backups in parts of up to 6 months |
| No *Install* button | The portal is already installed on this device. On iPhone use Share -> *Add to Home Screen* |
| Bill prints with big gaps, the date or the web address | Do the [printer setup](#printer-setup) once on that PC |

## Development

<details>
<summary><b>Project structure</b></summary>

```
app.py                     start the API on a computer (python app.py)
api/index.py               the same API as one Vercel function
vercel.json                Vercel: build, /api routing, Mumbai region, caching, security headers
index.html                 page shell: title, description, link-preview tags (theme script: public/boot.js)
requirements.txt           Python packages      package.json   Node packages

server/                    Flask API
  __init__.py              create_app(): settings, CORS, sign-in tokens, security headers, routes
  config.py                every setting, read from the environment / .env
  db.py                    MongoDB connection, collections, indexes, bill retention
  api.py                   response format, @roles_required, sign-out on password change
  bootstrap.py             database indexes (once per SETUP_VERSION; nothing is seeded)
  settings.py              restaurant settings in the database + command line
  roles.py                 the roles (sysadmin, admin, cashier) and who manages whom
  passwords.py             command line: create accounts, set passwords
  security.py              bcrypt hashing, viewable-password lock, sign-in attempt limits
  restore.py               loading a backup file back (adds, never deletes)
  validation.py            bill checks; totals are recomputed on the server
  reports.py               the Excel workbook
  timeutil.py              UTC storage, restaurant "today", date ranges (6 months at most)
  routes/                  auth, backup, bills, menu, reports, system, users

src/                       React web app
  main.jsx, App.jsx        start-up and the routes (/billing, /sysadmin)
  api/                     client.js (Axios + sign-in), session.js (the stored sign-in), index.js (every API call)
  config/                  settings.js (restaurant settings from the API), portals.js, roles.js
  styles/                  index.css (colours, layout, print, scrollbars), components.css, shared.css,
                           theme.js, typography.js (Inter + Playfair Display)
  hooks/                   useMenu, useCart, useNumberGuard, usePageTitle
  components/              auth/ (login, route guard), layout/ (header, gear menu), ui/ (Select, popups, icons),
                           notifications/, menu/ (menu grid, Item view / Category view, drag and drop),
                           modals/, receipt/, settings/ (menu and category dialogs), management/
  pages/                   billing/ (BillingApp, BillingDashboard, ManagementPage, analytics/),
                           sysadmin/ (sign-in, accounts, Backup & restore, reports)
  utils/                   format, install, zoom, sizes, download, dateRange, contextMenu

public/                    icons, favicon, robots.txt, app manifest, service worker
brand/logo-original.jpg    the logo the icons are made from (scripts/make_app_icons.py)
tests/                     unit tests (bill numbers, security, crafted input, sys admin, backup ranges) and smoke_test.py
```

</details>

<details>
<summary><b>API reference</b></summary>

All responses are JSON: `{ "success": true, ... }` or
`{ "success": false, "error": "..." }` (downloads are files). Signed-in calls
send `Authorization: Bearer <token>` from a sign-in.

| Method | Path | Who |
|---|---|---|
| POST | `/api/auth/login` (account name or email + password) | anyone |
| POST | `/api/auth/sysadmin-login` (password only) | anyone |
| GET | `/api/auth/accounts` (the staff login list: names and roles) | anyone |
| GET / POST | `/api/auth/verify`, `/api/auth/logout` | signed in |
| POST | `/api/auth/password` (change your own; needs the current one) | signed in |
| GET | `/api/custom-items`, `/api/categories` (in menu order) | staff |
| POST | `/api/custom-items` | staff |
| PUT / DELETE | `/api/custom-items/<name>` | admin |
| PUT | `/api/custom-items-order` (Item view) | admin |
| POST / DELETE | `/api/categories`, `/api/categories/<name>` (deletes its items too) | admin |
| PUT | `/api/categories-order` (Category view) | admin |
| GET | `/api/bill-number` (next number, not used up) | staff |
| POST | `/api/bill` (save a bill) | staff |
| GET | `/api/bills`, `/api/bill/<id>` | staff |
| DELETE | `/api/bill/<id>/permanent-delete` | admin |
| GET | `/api/reports/sales.xlsx?from=YYYY-MM-DD&to=YYYY-MM-DD` (up to 6 months) | admin |
| GET | `/api/settings` (restaurant settings) | anyone |
| PUT | `/api/settings` (name, tagline, owner, address, phones, GSTIN) | admin |
| GET / POST | `/api/users` (list, add an account) | admin (cashiers), sys admin (all) |
| DELETE | `/api/users/<id>` (not yourself, not the last admin or sys admin) | admin (cashiers), sys admin (all) |
| PUT | `/api/users/<id>/password` (set a new password) | admin (cashiers), sys admin (all) |
| GET | `/api/users/<id>/password` (view a password) | sys admin |
| GET | `/api/backup?from=YYYY-MM-DD&to=YYYY-MM-DD` (up to 6 months) | sys admin |
| POST | `/api/backup/restore` (form field `file`) | sys admin |
| GET / PUT | `/api/killswitch` (`on`, `message`) | sys admin |
| GET | `/api/portal-status` (is the kill switch on) | public |
| GET | `/api/manifest.webmanifest` (install-app manifest) | anyone |
| GET | `/api/health` | anyone |

"Staff" means any signed-in account; the sys admin can use every admin route.

</details>

<details>
<summary><b>Conventions</b></summary>

- **Every API call goes through `src/api/index.js`**; components never build
  URLs.
- **The server owns the money**: subtotals, discounts and totals are
  recalculated from the items when a bill is saved.
- **Bills are addressed by `id`**, never by bill number (numbers restart daily).
- **Times are stored in UTC**; "today" is the restaurant's day.
- **No `alert()`, `confirm()` or native `<select>`**: messages use
  `useNotify()`, dropdowns use `Select` / `MenuPopup`.
- **Nothing about the restaurant is in the code**: it comes from the
  `settings` document and the accounts, categories and menu collections.
  `index.html` stays generic because link previews read it without running
  the app.
- **Nothing secret in the code**: passwords only in the database, keys only in
  `.env` / the host.
- **Roles are defined once**: `server/roles.py` and `src/config/roles.js`.
- **Colours are CSS variables** (dark on `:root`, light on
  `html[data-theme='light']`).
- The portal is a staff tool and **kept out of search engines** on purpose
  (`noindex`, `robots.txt`).

</details>

<details>
<summary><b>Testing</b></summary>

```bash
npm run lint && npm run build
```

```bash
python -m unittest discover tests -p "*test*.py"
```

Unit tests: bill numbers restart at midnight IST and never repeat across
counters (uses a scratch database it drops afterwards); sign-in attempt
limits; sign-out on password change; the sys admin role rules; viewable
password locking; backup date ranges.

The smoke test walks the whole flow (sign-in, roles, menu, settings, billing,
the bill register, permissions, the Excel report and menu editing). It saves
real bills, so run it against a **separate test database**, never the shop's:

1. Start a second API on a test database:
   `MONGO_DB_NAME=pos_smoketest PORT=5055 python app.py`
   (copy `settings`, `custom_items` and `categories` into it).
2. Create an admin and a cashier there with
   `python -m server.passwords set <email> --role ...` (same `MONGO_DB_NAME`);
   the test picks them from the login list.
3. Run it, then delete the test database:

```bash
SMOKE_BASE_URL=http://localhost:5055 SMOKE_ADMIN_PASSWORD=... SMOKE_STAFF_PASSWORD=... python tests/smoke_test.py
```

</details>

The full history of changes, fixes and decisions is in
[PROJECT_LOG.md](PROJECT_LOG.md).

## Credits

Built by D2W for **New Naidu Gari Ruchulu**, Old NH5 Road, Kosingpuram
Junction, Palasa. Menu photographs are loaded from their web addresses; most
come from Wikimedia Commons under their own free licences.

(c) 2026 D2W. All rights reserved.
