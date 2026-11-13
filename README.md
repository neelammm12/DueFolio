# Duefolio

Duefolio is a self-hosted invoicing workspace for freelancers and small teams. Create invoices and estimates, organize client records, and track what has been paid and what is due. The app runs with Node.js and SQLite. It needs no third-party accounts, API keys, or paid services.

![Duefolio landing page](docs/screenshots/landing.png)

## Run locally

Install Node.js **22.14 or later**, then run these commands from the project directory.

```sh
npm --prefix client ci
npm run build
npm start
```

Open [http://localhost:5173](http://localhost:5173). Choose **Create account** to start a private workspace or open the demo to explore with example invoices. Sign-up uses an email address and a password of at least 12 characters. The address serves as a sign-in identifier.

[View the sign-up screen](docs/screenshots/signup.png).

![Duefolio workspace with cash-flow and receivables reports](docs/screenshots/overview.png)

## What you can do

| Area | Features |
| --- | --- |
| **Overview** | See outstanding balances, collections, due-soon invoices, and overdue balances by age. Switch currencies and report periods, inspect each month, and download the report as CSV. |
| **Invoices** | Issue invoices and bills, add line-item discounts and tax, duplicate documents, sort and filter the list, and export the filtered results. |
| **Quotes** | Create quotes or estimates, mark them as accepted, and convert them into invoice drafts. |
| **Payments** | Record partial and full payments received elsewhere, review recent activity, copy a payment reminder, and print a receipt for a fully paid invoice. |
| **Clients** | Search your directory, save billing and contact details, and jump to records from workspace search with **Ctrl+K** or **⌘K**. |
| **Exports** | Save invoices and quotes as PDF using the browser’s print dialog. Export or restore a full workspace as JSON. |
| **Account** | Sign up, log in, log out, and change your password from Settings. Changing the password signs out your other sessions. |

![Invoice detail with payment records and document actions](docs/screenshots/invoice.png)

[View the mobile workspace](docs/screenshots/mobile.png).

## Browser demo and private accounts

The demo stores its records in the current browser. A private account saves its workspace in the server’s SQLite database so you can sign in from another browser. If you already have a browser workspace, sign in and use **Settings → Import browser workspace** to copy it into your account. Import and backup restore replace the destination workspace after confirmation.

**Settings → Download backup** exports clients, documents, payments, and business settings. The database also holds accounts and sessions. For an operator backup, stop the server before copying the SQLite database or use a consistent SQLite backup.

## Development

Run `npm start` in one terminal for the API. Run `npm run dev` in another for the Vite development server at [http://localhost:5174](http://localhost:5174). The development server forwards API requests to port 5173.

```sh
npm test
npm run build
```

Tests cover document calculations, numbering, CSV handling, browser workspace migration, authentication, account isolation, and persistence across restarts.

## Self-hosting

The default server listens on loopback. For a network deployment, serve the app and API together behind an HTTPS reverse proxy, set the public origin and secure cookies, and store the database in a backed-up persistent directory.

| Variable | Purpose |
| --- | --- |
| `HOST` | Listener address. Defaults to `127.0.0.1`. |
| `PORT` | Listener port. Defaults to `5173`. |
| `DUEFOLIO_DB_PATH` | SQLite file path. Defaults to `server/data/duefolio.sqlite`. |
| `DUEFOLIO_PUBLIC_ORIGIN` | Exact public origin, such as `https://billing.example.com`. |
| `DUEFOLIO_SECURE_COOKIES` | Set to `1` when using HTTPS. |
| `DUEFOLIO_ALLOW_SIGNUP` | Set to `0` to close registration after creating accounts. |

Duefolio runs as a single-server application. Email verification, email-based password recovery, and team roles are outside this release. Payment entries are bookkeeping records.

## License

[MIT License](LICENSE.md).
