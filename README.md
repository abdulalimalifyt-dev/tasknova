# TaskNova Telegram Mini App (MVP)

## Features
- Telegram Web App authentication using Telegram `initData` validation
- Task list and proof submission
- Admin task creation and approve/reject flow
- Wallet ledger and withdrawal requests (bKash/Nagad only, minimum ৳50)
- Manual withdrawal processing by admin

## Run locally
1. Install Node.js 20+.
2. Copy `.env.example` to `.env` and set `BOT_TOKEN`, `ADMIN_USER`, and a strong `ADMIN_PASSWORD`.
3. Run `npm install` then `npm start`.
4. Deploy on a Node.js host with HTTPS and persistent storage. Set environment variables in the host dashboard; never commit `.env`.
5. Set the deployed HTTPS URL as the Telegram bot's Menu Button/Web App URL via BotFather.

## Admin
Open `/admin` and use the HTTP Basic credentials configured in environment variables. This is a starter MVP only. Before public launch, replace Basic Auth with secure sessions, add CSRF protection, rate limiting, audit logs, stronger admin authorization, and test thoroughly.

## Important limitations
- Payments are NOT automatically sent. Admin must pay bKash/Nagad manually and mark requests paid.
- Referral rewards, KYC, anti-fraud controls, automated proof verification, and payment-provider APIs are not included.
- Add only lawful tasks that comply with platform rules. Do not pay for fake engagement, spam, or deceptive app installs.
- This project is source code, not a live hosted website. A hosting account and private environment configuration are required.
