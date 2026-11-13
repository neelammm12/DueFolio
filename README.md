<div align="center">

# Duefolio

### Self-Hosted Invoicing & Receivables Workspace

[![Node.js](https://img.shields.io/badge/Node.js-22.14%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19.2-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-7.3-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL%20Mode-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://sqlite.org/)
[![Zero Dependencies](https://img.shields.io/badge/Backend%20Deps-0%20Zero-success?style=flat-square)](#-tech-stack)
[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE.md)

<br />

<img src="preview.png" alt="Duefolio Workspace Dashboard" width="100%" />

<br />

**Duefolio** is a lightweight, self-hosted invoicing workspace built for freelancers and small studios. Create invoices and quotes, track client payments, and monitor cash-flow health with zero third-party subscriptions or cloud tracking.

</div>

---

## 🛠 Tech Stack

Duefolio pairs a modern React 19 interface with a zero-dependency Node.js and SQLite backend:

| Layer | Technology | Details |
| :--- | :--- | :--- |
| **Frontend** | React 19.2 • Vite 7.3 | Concurrent rendering, fast HMR, and tree-shaken production bundle |
| **Design & UI** | Lucide React • Variable Fonts | Lightweight SVG icons and self-hosted Inter & Manrope typography |
| **Backend Core** | Node.js (≥ 22.14) | Native ES modules and built-in standard libraries (`node:http`, `node:fs`) |
| **Dependencies** | Zero (0) external npm packages | Eliminates supply-chain risks and ensures maintenance-free operation |
| **Database** | Embedded SQLite (`node:sqlite`) | Built-in `DatabaseSync` in Write-Ahead Logging (`WAL`) mode with `STRICT` schemas |
| **Security & Auth** | `node:crypto` | `scrypt` password hashing ($N=65536$), `timingSafeEqual`, and strict CSP |
| **Documents** | Native CSS Print Media | Vector-sharp PDF invoices and receipts via browser print engine |

---

## ✨ Features

- **Receivables & Aging:** Track open balances across 30, 60, and 90+ day aging buckets.
- **Invoices & Quotes:** Issue invoices with custom tax and discounts; promote quotes in one click.
- **Payment Tracking:** Log partial and full payments, send reminders, and print receipts.
- **Client Directory:** Instant contact search with global keyboard shortcut (**⌘K** / **Ctrl+K**).
- **Multi-Currency:** Native support for 16 major currencies with localized formatting.
- **Data Ownership:** Run a private SQLite account or browser demo. Export/restore full JSON backups anytime.

---

## 🚀 Quickstart

**Prerequisites:** Node.js **22.14.0** or later.

```bash
# 1. Install client dependencies
npm --prefix client ci

# 2. Build frontend assets
npm run build

# 3. Start the server
npm start
```

Open **`http://localhost:5173`** in your browser to start your private workspace or explore the demo.

### Development & Tests

```bash
# Start Vite development server (:5174, proxies API to :5173)
npm run dev

# Run automated tests
npm test
```

---

## ⚙️ Configuration

Environment variables for self-hosting:

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `HOST` | `127.0.0.1` | Network interface address (`0.0.0.0` for containers) |
| `PORT` | `5173` | Server listener port |
| `DUEFOLIO_DB_PATH` | `server/data/duefolio.sqlite` | SQLite database file path |
| `DUEFOLIO_PUBLIC_ORIGIN` | *auto (loopback)* | Canonical public origin (e.g., `https://billing.example.com`) |
| `DUEFOLIO_SECURE_COOKIES`| `0` | Set to `1` when serving over HTTPS |
| `DUEFOLIO_ALLOW_SIGNUP` | `1` | Set to `0` to disable public registration |

---

## 📄 License

Licensed under the [MIT License](LICENSE.md).
