# CashNova starter

Mobile-first Telegram Mini App UI with expandable detail boards for USD Ad Earning, Telegram Stars, Link Share Groups, group promotion, and personal wallet.

## Run locally
1. Install Node.js 18+
2. Run `npm install`
3. Run `npm start`
4. Open `http://localhost:3000`

## Deploy
Deploy this repository to Render as a Node web service:
- Build command: `npm install`
- Start command: `npm start`

## Important production work still required
This is a UI starter, not a live earning/payout system. Before launch:
- Validate Telegram Web App `initData` on the server.
- Add a database with row-level/user-level authorization.
- Keep owner/admin authorization server-side using a trusted Telegram user ID environment variable.
- Verify rewarded-ad callbacks/postbacks before crediting balances; never trust client-side clicks.
- Confirm ad-network approval for incentivized/rewarded traffic and actual payout rates.
- Implement Stars accounting and compliant payout handling.
- Implement server-side link rotation, anti-abuse controls, withdrawal review, audit logs, and owner-only dashboard.
- Do not expose bot tokens, service keys, or admin secrets in frontend code.
