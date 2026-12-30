# Easy Pockie

**Free personal finance tracker with no sign-up — a mobile-first PWA in English, French, German, Italian, Portuguese, and Spanish.**

[Open the app on GitHub Pages](https://deltalab-tech.github.io/easy-pockie/) · Version **1.4.1** · [MIT License](LICENSE)

Easy Pockie runs directly in your phone or computer browser, with no server and no account: all data stays in the device's `localStorage` and can be split across **multiple users** on the same device. The app can be installed as a PWA, works offline after the first visit, and unlocks every feature with no subscription, ads, or limits.

English is the primary language: the interface is available in English, French, German, Italian, Portuguese, and Spanish, browser language detection recognizes those languages, and English is the default and fallback whenever a language is unknown.

## Quick start

1. Open **[deltalab-tech.github.io/easy-pockie](https://deltalab-tech.github.io/easy-pockie/)** on your phone or computer.
2. **Android (Chrome)**: menu **⋮ → Install app** (or **Add to Home screen**).
3. **iPhone/iPad (Safari)**: **Share → Add to Home Screen**.
4. On first launch, enter your name, choose the main language and currency, and under **Choose how to start** pick how to begin: **Explore with sample data** is selected by default, and **Start from scratch** appears first in the list. After the first online load, the app opens offline.

## Features

- **Entries**: expenses, income, and transfers between accounts, with a configurable calculator keypad (supports expressions like `12+3×4`; it can be hidden or replaced by the device's native keyboard in **More → Settings → Appearance**, and only the virtual keypad has calculator functions) and an editable amount field where digits flow right to left with live thousands grouping, locale decimal and thousands separators, currency decimal places and the currency’s decimal limit (place the cursor to fix digits without clearing everything), past/today/tomorrow/future dates with a **Date** picker that opens the calendar on desktop too, description, category, tags, location, notes, and recurrence. Expenses on a credit card account can be split into installments, creating monthly entries with `(1/N)`, `(2/N)`… in the description for every installment. Each expense or income can be recorded in a different operation currency from the account and is converted at the exchange rate for the entry date; transfers can use different source and destination currencies. Transfers include an optional fee with a dynamic label in the fee currency, a fixed currency symbol inside the field, and a compact **Deduct from: Origin/Destiny** control on the same line; the fee currency follows Origin (source currency) or Destiny (destination currency). Rates shown in conversion lines and rate chips include the rate date, and transfer previews keep the rate date and quote while the debited and credited amounts appear next to the amount field. Deleting an installment or recurring entry lets you choose to delete only the selected entry, that entry and the following ones, or for installments all installments including previous ones, keeping past entries unless all installments are chosen. Future entries stay pending and feed the cash-flow projection; when their date arrives, the app asks you to confirm whether they were **completed** or **not done**.
- **Entry search and filters**: the search box accepts several terms separated by commas, each shown as a removable tag, and lists the entries that contain all of them; collapsible filters narrow by type, account, category, tag, and period.
- **Analysis (Charts, cash flow and accounts)**: the **Analysis** menu has sub-menus **Charts**, **Cash flow** and **Accounts**. Switch between **List** and **Calendar** in Entries, browse months, and tap a day to view or add entries. Cash flow shows today's balance, projected 30-day income and expenses, a projected balance for the current month and the next 6 months, a monthly cash flow for the current month and the next 3 months, and upcoming entries for the next 90 days with an option to expand and show all future entries. Collapsible filters by expenses/income, account, category, tag, and start/end period override those defaults. Accounts shows, for the chosen month, the total balance and its change, each account's balance and share, its income, expenses and transfers, and its balance over the last six months.
- **Accounts**: multiple types (cash, checking, savings, credit card, investments, other), with opening balance, icon, color, archiving, and real-time balances; drag the handle of an account (or use the up and down keys on it) to reorder, and the same order is used in account selectors. For credit cards, the initial balance is shown and saved with a minus sign by default, with a **Positive balance** checkbox that shows and saves a plus sign instead; backups never contain a positive credit card balance. Credit card accounts can also set the bill closing day, payment due day, and a linked account; when a bill closes, the app totals the period's purchases and schedules a transfer from the linked account to the card on the due date (or on the closing date when no due day is set). Adding, editing, or removing a purchase that belongs to an already closed bill first asks for confirmation, showing the current and the new payment amount.
- **Multi-currency with cryptocurrencies**: 33 fiat currencies and 40 cryptocurrencies, each with its own decimals (e.g. 8 for BTC, 6 for ETH), listed alphabetically, with USD as the default main currency, configurable main currency (changing it never alters the currency or amount of entries and investment operations, only totals and conversions), enabled currencies, and automatic exchange-rate updates from Yahoo Finance when the app opens (manual editing also available). Entries dated in the past use the historical Yahoo Finance rate for that date (with the latest saved rates as fallback when offline), and the entry form shows the rate and conversion before saving. With Bitcoin as the main currency, the balance card in **Overview** and **Accounts** offers a toggle between **Bitcoin** and **Sats** without changing stored values.
- **Receipts in entries**: photograph or choose a receipt image directly in **New entry** (expense, income, or transfer) after confirming a consent pop-up (which can be set to not show again); a progress notice shows while AI reads the image. The image is sent only to the AI provider to extract merchant, date, total, currency, items, location, and suggested installments; accounts and categories are not part of the AI request (the category is only suggested locally), and the image is **not stored** on the device or in backups. When a location is filled, **More details** opens automatically. Only the extracted receipt details are saved with the entry.
- **Bank statement and card bill import**: read OFX/QFX files (bank statements or credit card bills) and CSV/TXT files with date, description, and amount (or separate debit/credit columns), review each entry in the preview, convert currency at the current rate, and skip duplicates. Each recent import can be deleted with a checkbox list of its derived entries so you choose which entries to remove and which to keep.
- **Inconsistencies**: automatic checks (duplicates, invalid accounts/receipts, negative balances, overdue credit card bills, over-budget categories) plus an optional AI analysis that requires an internet connection and asks for consent before sending data. Planned future entries are not flagged as errors, nor is the amount owed on a credit card before its bill is due (set the closing and due days of the card to be told about overdue bills).
- **Optional AI**: two providers (a preconfigured free LLM or an OpenAI-compatible custom API, which can also point to Gemini's OpenAI-compatible endpoint). **Inconsistencies** and **Account evaluation** analyses and receipt reading are triggered manually and each shows a consent pop-up stating that an internet connection is required and naming the services or address that will receive the data; it is shown again when that destination changes. The pop-up can be hidden after the first confirmation.
- **Budgets**: monthly budgets by category or overall, with start/end periods, progress, remaining amount, and overspend alerts.
- **Investments**: record stocks, ETFs, investment funds, REITs, bonds, term deposits, options, certificates and warrants, commodities, private pensions, cryptocurrencies and others, each with its own fields (exchange, manager and benchmark, issuer, index, rate and maturity, or underlying, strike, call/put, bought/sold, contract size and strategy). Contributions, proceeds, redemptions and rolls are linked to the asset; type two of quantity, unit value and total to get the third, and tap any of them to recalculate it from the other two. Fees and taxes have their own field, so every result is shown gross and net, and a finished investment keeps its closing result. The month view shows invested, redeemed, proceeds, fees, value and return, and charts show weights by asset, type and account, the portfolio evolution and the accumulated return.
- **Investments and accounts**: contributions and redemptions change the balance of the chosen account without counting as expense or income; proceeds count as income. **Opening position** records what you already own without changing any balance. Net worth is the balance of all accounts plus the current value of the assets.
- **Investment prices**: with a Yahoo Finance symbol, prices are fetched automatically (only the symbol, the period and the text typed in the symbol search are sent, never quantities or amounts). Leave the symbol empty to keep the price by hand. Any value can also be typed by hand. A month without a price uses the last known one, with a notice. Returns are time-weighted, so contributions and redemptions do not distort them. Once an option or a bond passes its maturity and is still open, the app shows a notice and offers to close it at zero or with the amount received. For options, **Exercise** / **I was assigned** proposes both operations (closing the option and buying or selling the underlying asset at the strike) and records them only after you confirm. You choose whether the premium stays in the option's result or moves to the price of the underlying asset (average cost in a purchase, sale value in a sale); the last choice is suggested next time. Also, when the underlying asset is in the portfolio, the app fetches its close on the expiration day (or uses a price saved near it) and says which outcome is more likely. Nothing is closed automatically. Taxes are not calculated, and stock splits must be reflected by editing the recorded operations.
- **Recurrences**: daily, weekly, monthly, yearly, or custom (every N days/weeks/months/years), with optional occurrence count and end date, pause (after confirming how many future unconfirmed entries will be deleted; entries up to today and confirmed ones are kept), next date, materialized upcoming occurrences (created as pending entries so they appear in the entry list, calendar, cash flow and upcoming lists), recurrence options editable directly from each occurrence and from the recurring entry sheet, automatic posting of due occurrences when the app opens, and manual **Post now**.
- **Overview and analysis**: total balance, accounts, monthly income/expenses/result, "how much can I spend", spending by category, six-month trend, largest expenses, previous-month comparison, charts, and cash-flow projection.
- **Privacy display**: an eye button in the header of Overview (with Budgets and Recurrences), Entries, Analysis (Charts, Cash flow and Accounts), Investments and Accounts hides or shows all monetary values only (forms stay visible). Values start hidden by default; **More → Settings → Appearance** can disable that default while keeping the button. This default-hiding preference is local to the device and is not included in backups or Google Drive sync.
- **Number and date formats**: **More → Settings → Appearance** sets the decimal separator (point or comma) and the date format (`DD-MM-YYYY`, `MM-DD-YYYY` or `YYYY-MM-DD`). Until you choose, the usual ones of the language are selected. Both go with the backup. Dates are typed in that order, and the calendar opens from the icon (on touch screens, from the whole field).
- **Languages and theme**: only English and the languages you choose are downloaded; choosing another one for the first time needs an internet connection, and it then works offline. English, French, German, Italian, Portuguese, and Spanish across the interface, dates, currencies, and CSV; new-user onboarding uses a supported browser language when available; light, dark, or system theme.
- **Multiple users on the same device**: each user has their own data, settings, theme, language, currencies, AI, Google Drive, PIN, and passkeys. The start screen shows each user's name and avatar and lets you create a new user, unlock with PIN/passkey when enabled, use **Sign out / Lock** without erasing data, and **erase all data for the signed-in user only**.
- **App lock**: per-user 4–8 digit numeric PIN, required when opening the app, tapping **Lock now**, selecting a protected user, and after an inactivity delay of 1, 5 or 10 minutes (or never) chosen in **Profile**; optional passkey (WebAuthn).
- **Backup and data**: export/import the active user's JSON backup, export a ZIP with entries and investments as CSV, and optionally sync with Google Drive (details below). The inactivity delay, reconnect-notice preference and hide-values-by-default setting stay on the device and are not included in backups or sync.
- **PWA**: installable, with a service worker and offline launch after the first visit.
- **Automatic responsive layout**: detects phones, tablets, and desktops from the screen width and adapts automatically — bottom navigation and single-column cards on phones, a wider two-column dashboard on tablets, and a left sidebar with a two-column dashboard on desktops.

## Usage guide

### Getting started

- On first launch, enter your name, choose the main language and main currency, and under **Choose how to start** pick **Explore with sample data** (selected by default, with ready-made entries, accounts, budgets, and investments so you can try the app first) or **Start from scratch** (listed first, creates two basic accounts with a zero balance). Then tap **Get started**.
- In **More → Accounts**, add accounts with an opening balance, currency, icon, and color. In **More → Categories** and **More → Tags**, customize your classifications.
- The **New entry** button is always available at the bottom of the screen.

### Entries, calendar, and cash flow

- In **New entry**, choose **Expense**, **Income**, or **Transfer**, enter the amount on the keypad (supports `+`, `-`, `×`, and `÷`), and pick date, account, category, tags, location, and notes. Amounts accept direct typing from the keyboard and format thousands separators as you type; when a decimal separator is used with decimals, the decimal separator is formatted using the locale and the currency’s maximum decimal places (for example 2 for BRL, 0 for JPY, 8 for BTC). The virtual keypad can be hidden with the keyboard button below the `1` key (the **Save** button stays visible) or turned off in **More → Settings → Appearance** to use the device's native keyboard; only the virtual keypad has calculator functions. Expenses on a credit card account offer a **Number of installments** field that creates one monthly entry per installment with `(1/N)` in the description. When you choose a recurrence you can set the interval, an optional number of times and/or an end date; upcoming occurrences are created as pending entries so they are visible right away in the entry list, calendar and cash flow. Opening a recurring entry shows the recurrence options for the series (frequency, interval, number of times, end date and active) while the other fields change only that occurrence. Deleting an installment or recurring entry asks whether to delete only the selected entry or the selected and following ones, showing how many entries and which period are affected; for installments there is also an option to delete all installments including previous ones.
- In expense and income entries, **Operation currency** lets you enter the amount in a currency other than the account's; the form converts it to the account currency and to the main currency using the rate for the chosen date (the rate line and date are shown before saving). Transfers have a **Fee in {currency} (optional)** field with a fixed currency symbol inside the field; use the compact **Deduct from: Origin/Destiny** control on the same line to choose whether the fee is added on top (Origin) or deducted from the received amount (Destiny). Changing Origin/Destiny changes the fee currency to the source or destination currency. Transfers also choose **Source currency** and **Destination currency**, show debited and credited amounts next to the amount field, and keep only the rate date and quote on the rate line.
- Past dates count toward balances and history and use the historical Yahoo Finance rate for the conversion when currencies differ. Future dates are saved as pending, receive a **future** badge, and stay out of the balance until confirmed.
- When a future entry's date arrives, the app shows an alert and opens **Confirm entries**, where each item can be marked **Completed** (counts in balances, budgets, and charts) or **Not done** (excluded from totals and can be reopened later), or edited.
- In **Entries**, switch between **List** and **Calendar**. In the calendar, colored dots indicate activity: green for income, red for expenses, and blue for transfers; future entries are outlined. Tap a day to view entries for that date or add a new one with that date pre-filled.
- In the **Entries** search, type a comma (or press Enter) to turn the text into a term: `food, wallet` lists the entries that contain both. Tap a term to remove it. **Filters** expands the type, account, category, tag, and period filters; choosing a period switches the month selector to all months.
- Open **Analysis** in the navigation (or **View cash flow** from the Overview card) and use the **Charts**, **Cash flow** and **Accounts** sub-menus at the top of the page. In Cash flow, the projected balance covers the current month and the next 6 months, the monthly cash flow covers the current month and the next 3 months, and upcoming entries cover the next 90 days with a control below to expand and show all future entries. Tap **Filters** to expand them and narrow by expenses/income, account, category, tag, and start/end date (with a type, category or tag filter, balances count only the filtered entries); filters override those defaults and **Clear filters** restores them. Account transfers do not change total balance; archived accounts, paused recurrences, and not-done entries are excluded from the projection.

### Receipts in entries

1. Create or edit an entry (expense, income, or transfer).
2. In the **Receipt (optional)** section, tap **Photograph receipt** (opens the rear camera on phones) or **Choose from gallery**. On the first use, a pop-up explains that the image is sent to the configured AI provider over the internet and asks for consent; check **Don't show this notice again** to stop showing it. Configure the AI provider in **More → AI** first if prompted. The image is compressed in memory and sent only to the configured AI provider to extract merchant/description, date, total amount, currency, items, location, and suggested installments; accounts and categories are not sent to AI (the category is suggested locally), and the image is **not saved** in the browser, in the user data, or in backups. A progress notice is shown while AI reads the receipt after choosing the camera or gallery.
3. Suggested fields are filled automatically, **More details** opens when a location is found, and the installment count is suggested when the receipt shows installments.
4. Review and correct the suggested fields before saving. If AI cannot read the receipt or fails, an error is shown and no image is stored; fill in the fields manually.
5. **Save** stores only the entry and the extracted receipt details, linked to each other. For transfers, the receipt is stored without a category.
6. Editing an entry with a receipt loads and updates its data on save. Use **Remove receipt** to unlink and delete the receipt, or delete the entry to remove its linked receipt as well.

Limitations: direct camera capture works best on phones; on computers the button opens a file picker. Automatic AI reading depends on a vision-capable provider and an internet connection; the image is sent directly to that provider.

### Importing bank statements and card bills

1. Open **More → Statements** and choose a `.ofx`, `.qfx`, `.csv`, or `.txt` file (up to 5 MB). The file is processed only in the browser.
2. Supported formats:
   - **OFX/QFX**: reads `CURDEF`, `ACCTID`, `STMTTRN`, `DTPOSTED`, `TRNAMT`, `FITID`, `NAME`, and `MEMO`. The type is detected as a credit card when `ACCTTYPE` or the file name indicates a card/bill.
   - **CSV/TXT**: detects the delimiter (`;`, `,`, tab, or `|`) and looks for headers in Portuguese, English, Spanish, German, French, or Italian (date, description/merchant/history, amount, debit, credit, type, category). Without a recognized header, it infers columns from position and content.
   - Values such as `1,234.56`, `1.234,56`, in parentheses, or with a minus sign are recognized; credits/refunds become income and debits/purchases become expenses.
   - When a card bill lists purchases as positive amounts, the preview turns on **Flip signs** by itself; you can change it. When the day and month could be swapped, choose the **Date format in the file** in the preview; one format applies to the whole file.
   - UTF-8 and Windows-1252/Latin-1 files are decoded correctly.
3. In the **preview**, review the statement type (account or card), destination account, currency, selection of each row, description, and suggested category. If the statement currency differs from the account currency, amounts are converted at the current rate and the rate used is shown in the preview.
4. Already imported entries (same `FITID`, date, and amount, or same date/amount/description) appear as **Duplicate** and stay unchecked, so they can be safely skipped when re-importing the same file.
5. Recent imports appear under **Recent imports** with file name, account, format, item count, and date. Use the trash button on an import to delete its record together with a checkbox list of the entries created by it; unchecked entries are kept and only the import record is removed for them.

### Fiat currencies, cryptocurrencies, rates, and sats

- In **More → Settings → Fiat currencies and exchange rates**, choose the main currency, enable the currencies you use, and adjust rates manually if desired.
- **Automatic updates**: when the app opens, exchange rates for all fiat currencies and cryptocurrencies are fetched from Yahoo Finance (with public CORS proxies, since the browser cannot call Yahoo directly) and recalculated against the main currency. The last update status and an **Update rates now** button are on the same screen.
- **If the fetch fails** (no internet, proxy block, or provider outage), previous rates are kept, nothing is reset to zero, and a notice shows the date and time of the last rate update in use. Rates remain manually editable; the next successful automatic update replaces them with market values.
- **Sats (satoshis)**: when Bitcoin (BTC) is the main currency, the balance card in **Overview** and **More → Accounts** shows a **Bitcoin | Sats** toggle. In **Sats**, BTC values are displayed as satoshis (1 BTC = 100,000,000 sats) across all screens. This is display-only: values remain stored in BTC; choosing **Bitcoin** restores the `₿` format. Switching the main currency to anything other than BTC resets the display to Bitcoin.

### Artificial intelligence (optional)

AI is **entirely optional** and does not interfere with normal use. It only runs when you tap an analysis button or capture a receipt. API keys stay in this browser, and the required data is sent directly from your browser to the chosen provider, with no intermediary server from the app. The **Inconsistencies** and **Account evaluation** analyses and receipt reading require an internet connection and show a consent pop-up before sending data; checking **Don't show this notice again** remembers your choice.

In **More → AI**, choose a provider:

1. **Preconfigured free LLM** (default): no key or configuration needed. For text, the app tries LLM7 (`mistral-Nemo-Instruct-2407`), AI Horde (community models `Apertus`, `MeroMero`, and `Gemma`), and Pollinations through a public CORS proxy in sequence. For receipt photos, it tries AI Horde with vision models first and then LLM7 (`gemma4:31b`). Because these are free models run by volunteers, queues, daily limits, and instability can occur; if a provider fails, the app automatically moves to the next one (the whole call times out after about 2 minutes). In this mode, your financial summary or receipt photo is sent to those community providers; for more predictability, use a custom API.
2. **Custom API (OpenAI-compatible)**: enter the base URL without `/chat/completions` (e.g. `https://api.openai.com/v1`, `https://openrouter.ai/api/v1`, `https://api.groq.com/openai/v1`, `https://generativelanguage.googleapis.com/v1beta/openai` for Google Gemini's OpenAI-compatible API, or `http://localhost:11434/v1` for local Ollama), the API key (optional for local services), and the model (e.g. `gpt-4o-mini`). Use a vision-capable model for receipts.

There is no dedicated Google Gemini sign-in option: Google's OAuth flow for Gemini requires a Google Cloud project with the Generative Language API enabled, an OAuth client and consent-screen configuration (sensitive-scope verification in production), and the browser-only Google Identity Services flow does not issue refresh tokens; it is not a simpler or free plug-and-play connection than an API key. If you have a Gemini API key, use the custom API option with the OpenAI-compatible endpoint above. Existing settings that used the former Gemini option are migrated automatically to the custom API with that endpoint (or to free mode when no key was stored).

Use **Test connection** to confirm the provider responds. Changes are saved automatically.

Analyses have no feature switches: they are available whenever a provider is configured and are triggered manually:

- **Receipt reading**: tapping **Photograph receipt** or **Choose from gallery** asks for consent before opening the camera or gallery; AI tries to extract merchant, date, total, currency, and items, and the image is sent only to AI and is not stored.
- **Inconsistencies**: sends a summary of your entries, accounts, budgets, and local checks so AI can flag suspicious patterns, duplicates, and recording errors.
- **Account evaluation**: AI generates a summary with a financial health score (0–100), strengths, risks, and recommendations based on balances, the last three months of cash flow, top spending categories, and budgets. The local metrics card always remains visible.

Responses are suggestions only: nothing is changed automatically, so review them before acting. API keys are not shown in plain text on screen but are stored in local storage. By default they are **not** included in exported JSON backups or backups sent to Google Drive; to include them, enable **Include API keys in exports and sync** in **More → Backup → Data and settings**. When importing a backup without keys, the device's current keys are preserved.

### Multiple users and app lock

- **Start screen**: when the app opens without an active session (or after **Sign out / Lock**), it shows the user list with initials avatars, names, and PIN badges. Tap your name: users without a lock enter directly; users with a PIN see the PIN field and, when enabled, the passkey option.
- **Create new user**: tap **Create new user** on the start screen (or **More → Profile → Create new user**). The form opens with a **New user** badge and a **Cancel** button to go back without creating anything, and it uses the browser language whenever that language is supported (otherwise the current app language). If the name is empty, the app uses **User** (or **User 2**, **User 3**, …). Manually typed duplicate names are allowed; use different names for easier selection.
- **Sign out / Lock**: in **More → Profile**. It signs out of the current session without erasing any data or the user's saved Google Drive session, and returns to the user list. To keep the current user and only require the PIN, use **Lock now** in the **App lock** card.
- **Erase all my data**: in **More → Profile → Erase my data**, with confirmation. It removes only the signed-in user and everything belonging to them on this device (entries, accounts, budgets, recurrences, receipts, settings, API keys, Client ID, stored Google Drive session, PIN, and passkey option) and revokes the Drive session. Other users are unaffected. If this was the last user, the app returns to the welcome screen.
- **PIN lock**: in **More → Profile → App lock**, enable **Enable PIN lock** and choose a 4–8 digit numeric PIN. With the lock enabled, the app asks for the PIN when opening or reloading, tapping **Lock now**, selecting a protected user on the start screen, and after inactivity for the delay chosen in **Lock after inactivity** (1 minute by default, 5 minutes, 10 minutes, or **Do not lock automatically**). After 5 wrong attempts, unlocking that user is disabled for 30 seconds, even if the app is reloaded.
- **Passkey**: on browsers that support WebAuthn over HTTPS or `localhost`, **Unlock with a passkey** adds **Use passkey** to the lock screen, next to the PIN. The browser decides where the passkey is kept (the device, a password manager, a phone, or a security key) and how it is confirmed (fingerprint, face, or device PIN). The option and the public passkey ids are synced with the backup, so another device can use the same passkey as soon as a PIN is set there, when the password manager syncs it, or add another one. The PIN always keeps working.
- **Change PIN** and **Disable lock** require the current PIN. The PIN is stored as a salted hash in this device's `localStorage`, per user. The lock, PIN, inactivity delay, reconnect-notice dismissal, and hide-values-by-default preference are local only: they are never included in exported JSON or Google Drive backups and are never overwritten when importing a backup. The lock protects access to the interface; it does not encrypt `localStorage` data — on a shared device, also use the system screen lock.

### Data, backup, and restore

- **JSON backup**: in **More → Backup → Data and settings**, tap **Export data and settings (JSON)** to download a file with the active user's data (entries, accounts, categories, tags, budgets, recurrences, receipts details without images, imports) and settings (theme, currencies, profile, and AI). The file is named `easy-pockie-backup-YYYY-MM-DD-HH-MM-SS.json`. Exchange rates and fetched investment prices are not included and never start a new backup: the device keeps its own on restore and updates them from Yahoo Finance. Prices typed by hand are included. The file never depends on regional settings: dates are ISO (`YYYY-MM-DD`), numbers use a decimal point, and currencies use their codes. On restore, the main currency comes from the backup and the device's language is kept. To restore, use **Import data and settings (JSON)** — the active user's current data is replaced after confirmation.
- The custom API key is included in the JSON and Drive backup only when **Include API keys in exports and sync** is enabled; when disabled (default), it stays on this device and is preserved when importing a backup without keys. The PIN is never included. Credit card balances are normalized to negative values in backups (positive local card balances are preserved on the device but not exported or synced).
- **Spreadsheets**: in **More → Backup → Spreadsheets (CSV)**, **Export spreadsheets (ZIP with CSV files)** creates a ZIP with one CSV of the entries and, when there are investments, another with every investment operation and the current value or closing result of each asset, gross and net. Headers, numbers, and types follow the active language. It is meant for Excel/Sheets; to restore data use the JSON file or Google Drive, which keep everything.
- **Backup password** (optional, available while the app lock is on; an existing password can always be removed): in **More → Backup → Data and settings**, set a password of at least 8 characters to encrypt exported JSON files and the Google Drive backup (AES-256-GCM, with the key derived by PBKDF2-SHA-256, 600,000 iterations). The device keeps only the derived key, so exports and sync do not ask for the password; it is requested when opening the backup on a device that does not have that key. Changing or removing the password asks for the current one; **I forgot the password** allows it after a warning and, when the app lock is on, the PIN. **A forgotten password cannot be recovered**, so files already exported with it stay locked. Each device needs the password set: receiving an encrypted Drive backup sets it automatically. Data stored in the browser itself is not encrypted.
- **CSV export**: dates are always ISO (`YYYY-MM-DD`); headers follow the app's language, and the decimal separator follows the one chosen in **Settings** or else the language. Excel and similar programs show dates in the format of the computer when they open a CSV; to see `YYYY-MM-DD` there, format the column as `yyyy-mm-dd`.
- **Sample data**: chosen on first launch or when creating a new user. Values are shown while it is active, and hiding them by default is turned on again when it is deleted. While sample data is active, **Overview** shows a highlighted notice right below the header with a **Delete sample data** button to remove all sample entries, accounts, budgets, recurrences, and investments before you start entering real data (after confirmation, it resets to two clean accounts). The notice disappears once the sample data is deleted or you start from scratch.
- Data lives only in this browser. Clearing site data erases everything; to move data to another device, use the JSON backup or Google Drive.

## Google Drive sync

Sync is **optional** and uses Google sign-in (Google Identity Services) and the Google Drive REST API. The backup is stored in `appDataFolder`, a private app folder that does not appear in the user's regular Drive, as a single file named `easy-pockie-backup-YYYY-MM-DD-HH-MM-SS.json` after the time of the last upload. A backup made by an older version under its former file name is found and renamed on the next upload.

### One-time setup

1. Go to the [Google Cloud Console](https://console.cloud.google.com/) and create (or choose) a project.
2. In **APIs & Services → Library**, enable the **Google Drive API**.
3. In **APIs & Services → OAuth consent screen**, configure the app (**External** user type and basic details).
4. In **APIs & Services → Credentials → Create credentials → OAuth client ID**, choose **Web application**.
5. Under **Authorized JavaScript origins**, add the **exact** origin where the app is opened (no path and no trailing slash):
   - `https://deltalab-tech.github.io` — for the app published on GitHub Pages (do not include `/easy-pockie`);
   - `http://localhost:4173` — for testing with `npm run preview`;
   - `http://localhost:5173` — for testing with `npm run dev`;
   - or your own server's HTTPS domain, for example `https://finance.example.com`.
6. Choose who can sign in, under **APIs & Services → OAuth consent screen → Audience**:
   - **Testing** (initial status): add your own Google account, and any other you intend to use, under **Test users**. Only they can sign in, and Google ends each authorization after 7 days.
   - **In production** (recommended for continued use): no list of accounts and no 7-day limit. See [Move the Google app to production](#move-the-google-app-to-production).
7. Copy the generated Client ID (it ends in `.apps.googleusercontent.com`).
8. Open the app, go to **More → Backup → Google Drive sync**, paste the Client ID into **OAuth client ID (Google Cloud)**, and tap **Connect Google Drive**. Authorize with your Google account.

### Move the Google app to production

This changes only who can authorize the sign-in and for how long. It does not publish your data: each person reaches only their own Drive.

1. Make sure the home page and the privacy policy are already online, because Google asks for both addresses.
2. In **OAuth consent screen → Branding**, fill in:

   | Field | Value for this repository |
   |---|---|
   | App name | `Easy Pockie` |
   | User support email | an address of yours; people who authorize the app may see it |
   | Application home page | `https://deltalab-tech.github.io/easy-pockie/` |
   | Application privacy policy link | `https://deltalab-tech.github.io/easy-pockie/privacy.html` |
   | Application terms of service link | `https://deltalab-tech.github.io/easy-pockie/terms.html` |
   | Authorized domains | `deltalab-tech.github.io` |
   | Developer contact information | your email |

   If you host your own copy, use your own addresses and review the text of the policy. A logo is optional and usually makes Google verify the brand before showing it.
3. In **OAuth consent screen → Audience**, click **Publish app** and confirm. **Back to testing**, on the same page, undoes it.
4. In the app, tap **Disconnect** and connect Google Drive again, so that the authorization is issued in production.

The app only asks for `openid`, `email` and `drive.appdata`. Google lists `drive.appdata` as a [non-sensitive scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), so the review for sensitive scopes should not apply. Google may still ask to verify the brand (name, logo and domain) or show an unverified app notice. If it requires the home page to link to the privacy policy, note that this link is in **More → Settings → About**. The hourly renewal described below still applies in production.

### Daily use

- When connected, the card shows the connected email and the buttons **Send to Drive**, **Download from Drive**, **Delete backup** (in red, replacing the connect button), and **Disconnect**.
- **Send to Drive** overwrites the remote backup with the active user's current data.
- **Download from Drive** downloads the remote backup and replaces the active user's local data, always after confirmation.
- **Comparing versions**: each upload is tagged with a random id of this browser and user and with the time of the last data change. The app only asks which version to keep when the backup in Drive came from somewhere else (another device or user); it then shows when the data was last changed on each side, not when the file was uploaded, and highlights the newer one. A backup sent by this same browser never triggers the question, and changes made while disconnected are sent after reconnecting. Files sent by older versions have no tag and are recognized by their upload time.
- **Delete backup** removes only the backup file from Drive after confirmation; local data and the Google connection stay active.
- **Sync automatically** (on by default): while connected, changes are uploaded to Drive about 2.5 seconds after each change. Automatic price and exchange-rate updates alone do not create a new upload. A failed upload is retried at growing intervals (up to 5 minutes) and when the internet connection returns; changes not sent before closing the app are sent the next time it opens. There is no background sync while the app is closed.
- **Google session**: Google gives browser-only apps an access token that lasts about 1 hour and no refresh token. The token is saved per user in this browser. Once it expires, the app does nothing until there are changes to send; it then renews the token on the next click or tap, because browsers block the small Google window needed for it at any other moment. The same account is used, without the consent page. A network problem only postpones the renewal. If Google or the browser refuses it, the Drive card offers **Reconnect Google Drive** and a notice opens with **Ignore** and **Connect to Google Drive** (and a **Don't show this notice again** checkbox). The notice is not shown while offline or after a deliberate disconnect.
- **Disconnect** ends the Google session, revokes the token, and removes the saved session for that user; the Client ID, auto-sync preference, and last sync date remain saved for the user.
- The uploaded backup contains only the active user's data at that moment (no PIN and no other local users; API keys follow the inclusion setting described above).

### Limitations and caveats

- **Google does not accept non-localhost HTTP origins.** Sign-in works at `http://localhost:4173` (or `http://localhost:5173`) on a computer and at any published HTTPS address, but not at `http://192.168.x.x` when accessing from a phone on the local network. To connect from a phone, use the app published over HTTPS (such as GitHub Pages) or a server with HTTPS.
- You must provide your own OAuth Client ID; the app ships with no fixed credentials.
- To avoid frequent reconnections, allow pop-ups for the app's address and [move the Google app to production](#move-the-google-app-to-production). A connection that never expires would need a server to keep the refresh token, which this app does not have.
- There is no conflict merging and no real-time sync between devices. If another device changed the backup since the last sync, automatic sync stops and asks which version to keep instead of overwriting it. Connecting asks the same when the backup came from another device; to sync between two devices, connect on the one with the newest data and send, then connect on the other and receive before editing. Choosing **Ignore and adjust manually** sends and receives nothing: automatic sync stays paused on that device until you upload, download, or turn **Sync automatically** off and on in **More → Backup**.
- There is **one backup file per Google account**. If two local users connect to the same Google account, they share that file and are asked which version to keep whenever the other one changes it; in that case use different Google accounts or the JSON backup.

### Common Drive issues

- **"Access blocked" / `Error 403: access_denied`**: this comes from the Google OAuth consent screen, not from the app. In **Testing**, only the accounts listed under **OAuth consent screen → Audience → Test users** can sign in. Add your account there or [move the app to production](#move-the-google-app-to-production), wait a minute, and try **Connect Google Drive** again.
- **Sign-in denied or origin error**: make sure the exact origin (scheme + host + port, no path) is listed under **Authorized JavaScript origins** for the same Client ID pasted into the app. Changes in Google Cloud can take a few minutes to propagate.
- **"No backup found on Google Drive"**: tap **Send to Drive** first.
- **"Google session expired" / reconnect needed**: the renewal was refused (pop-up blocked or closed, access revoked, or expired consent). Allow pop-ups for the app's address and tap reconnect. Your local data is not affected.
- **"To switch to external production, provide a valid app name, support email and URLs"**: Google needs the branding details first; see [Move the Google app to production](#move-the-google-app-to-production).
- **Failed to load Google script**: check your internet connection, ad blockers, or privacy extensions.
- **Drive API disabled**: confirm the Google Drive API is enabled in the project.

## Run locally

Requires **Node.js 22.12 or newer** (Node.js 24 LTS recommended).

```bash
npm install
npm run dev
```

- Open `http://localhost:5173` on your computer.
- To access from a phone on the same Wi-Fi network, run `npm run dev -- --host` and open the network address shown in the terminal (something like `http://192.168.x.x:5173`) on your phone. On that local-network HTTP address, the app works, but **no** PWA installation/offline mode (service worker), passkeys, or Google Drive sign-in are available; for those features use `localhost` on the computer itself or publish over HTTPS.
- To build and serve the production version (the one that registers the service worker / PWA):

```bash
npm run build
npm run preview -- --host
```

Open `http://localhost:4173` on your computer or the network address shown on your phone.

## Publish and install on other servers

### GitHub Pages

The repository includes [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). On every push to the `main` branch (or a manual run in **Actions → Deploy to GitHub Pages**), it installs dependencies with `npm ci`, runs the tests, builds with `npm run build`, and publishes `dist/` to GitHub Pages.

- Published URL: **[deltalab-tech.github.io/easy-pockie](https://deltalab-tech.github.io/easy-pockie/)**
- In **Settings → Pages**, the source must be **GitHub Actions**.
- The first deploy takes a few minutes. Once published, add `https://deltalab-tech.github.io` to the Google Cloud authorized JavaScript origins to enable Drive.

To release a new version, update the number in `package.json`, `package-lock.json`, the top of this file and `more.aboutPwa` in the six `src/lib/messages.*.ts` files, then push to `main`. Installed copies update the next time they are opened with an internet connection; if the old version still shows, close and open the app again.

### Other servers or static hosting

To use on any other HTTPS server (Nginx, Apache, Netlify, Vercel, Cloudflare Pages, etc.) or locally:

```bash
npm run build
```

Upload **the entire contents of the `dist/` folder** to your host. The app uses relative paths (`base: './'`), so it works both at a domain root and in a subfolder, and requires no Node server, database, environment variables, or secrets. Use HTTPS so PWA installation, offline mode, passkeys, and Google Drive work. After publishing on a new domain, add that domain's HTTPS origin to the Google Cloud **Authorized JavaScript origins** to use Drive, and review `public/privacy.html` and `public/terms.html`, which name GitHub Pages as the host and this repository as the contact.

To install as an app: on Android/Chrome use **Install app** or **Add to Home screen**; on iPhone/Safari use **Share → Add to Home Screen**. After the first load, the app opens offline.

## Privacy and local storage

The [privacy policy](https://deltalab-tech.github.io/easy-pockie/privacy.html) is a static page in English ([`public/privacy.html`](public/privacy.html)), linked from **More → Settings → About** next to the [terms of use](https://deltalab-tech.github.io/easy-pockie/terms.html) ([`public/terms.html`](public/terms.html)). Update the text and date of the policy whenever the app starts to send data to another service.

- Data stays only in this browser's `localStorage`: the user list and active session live in `easy-pockie.users.v1`, each user lives in `easy-pockie.user.<id>`, and each user's saved Google Drive session lives in `easy-pockie.drive.<id>`, and a random id that identifies this browser in Drive backups lives in `easy-pockie.device`. Data saved by older versions under other key names (see `src/lib/legacyNames.ts`) is migrated automatically on launch. Clearing site data erases everything.
- If `localStorage` is full, the user's data is kept in the browser's larger IndexedDB storage instead. If neither can be written, a notice offers a backup export.
- Changes made in one tab appear in the other open tabs of the same browser.
- A profile whose saved data cannot be read is kept, with a notice to download a copy or remove it.
- Each browser/device has its own data; without Google Drive, use the JSON backup to move data between them.
- Statement files are processed only in the browser; nothing is uploaded when importing a statement. Receipt images are never stored: they are sent only to the AI provider when AI receipt reading is enabled and discarded after extraction (if AI fails, no image is kept). Content sent to an AI feature (financial summary or receipt image when AI receipt reading is enabled) goes directly to the chosen provider — in free mode, to community providers such as AI Horde, LLM7, and Pollinations.
- The app lock (PIN) stays only on this device, per user, and is never included in exports or backups; only the passkey option is synced.
- Exchange rates and investment prices are fetched from Yahoo Finance through public CORS proxies, which see the requested symbols, the periods and the text typed in the symbol search, never amounts or quantities. Assets with a symbol always get their prices automatically.
- There is no app-owned login, automatic bank connection, billing, ads, or telemetry. Google Drive is optional, accessed only when you connect your account and enter a Client ID. The current access token is saved per user in this browser's `localStorage` so the connection survives reloads, closing the browser, and signing out and back in; it is renewed when there are changes to send, and it is removed and revoked when you tap **Disconnect**, erase the user's data, or revoke access on the Google side.

## Development and tests

```bash
npm test
npm run build
```

- `npm test` runs the Vitest suite (keypad/expression rules, dates and recurrences, budgets, balances, entry status, cash flow, currencies and sats, translations, CSV, sample data, automatic device detection, exchange rates, localized number/date parsing, OFX/CSV import, categorization, inconsistency checks, AI, backup, PIN lock, Google Drive, and user profiles).
- `npm run build` runs `tsc --noEmit` and generates `dist/`.
- The GitHub Pages workflow runs `npm ci`, `npm test`, and `npm run build` before publishing. Pull requests run the same checks.

### Structure

- `src/types.ts` — data model.
- `src/data/defaults.ts` — default categories, tags, accounts, sample data, and name localization.
- `src/lib/` — pure rules: fiat currencies and cryptocurrencies (`currencies.ts`), Yahoo rates (`rates.ts`), dates, keypad math, budgets, recurrences, statistics, entry status (`entryStatus.ts`), cash flow (`cashflow.ts`), investments (`investments.ts`, `investmentsCsv.ts`, `assetDraft.ts`, `assetPrices.ts`, `assetSearch.ts`), ZIP files (`zip.ts`), main-currency change (`mainCurrency.ts`), CSV, i18n, device detection (`device.ts`), statement import (`importers.ts`), receipts and AI (`ai.ts`, `receipt.ts`, `analysis.ts`, `categorize.ts`, `parse.ts`), credit card installments and bill scheduling (`installments.ts`, `creditCard.ts`), app lock (`appLock.ts`), user profiles (`profiles.ts`), and Google Drive (`drive.ts`).
- `src/components/` — UI components (sheets, entry keypad, charts, lists, calendar, pending confirmation, currency picker, Bitcoin/Sats toggle, `EntrySheet`, `AppLockCard`, `LockScreen`, `ImportsPanel`, and `AiPanel`).
- `src/screens/` — screens (Onboarding, Overview, Entries, Planning, Analysis, Investments, More).
- `src/store.tsx` — global state, profiles and session, persistence, localization, and actions.
- `public/` — PWA manifest, service worker, and icons.
- `.github/workflows/deploy.yml` — tests, build, and GitHub Pages deployment.
- `.github/workflows/ci.yml` — tests and build on pull requests.

## License

Released under the **MIT License**. See [LICENSE](LICENSE) for the full terms.
