# Zeroth Business Solutions

A multi-service platform for Zambia: wallet and payments, marketplace, agriculture
listings and animal permits, rentals, ProHire, education library, entertainment,
ETF trading, betting, adverts, loans, consultation and construction requests, and
messaging.

| Part | Path | Stack |
|---|---|---|
| API | `backend/` | Node 20, Express, Mongoose (MongoDB 7) |
| Website | `frontend/` | Static HTML/CSS/JS served by nginx; talks to `/api` |
| Deployment | `docker-compose.yml` | mongo, api, web (nginx + TLS), certbot |

## How money works

Payments run in **manual mode**: there is no mobile-money or card provider yet.

- Deposits and external payments are recorded as **pending**. Nothing is credited until an
  admin approves them (`POST /api/wallet/admin/transactions/:id/approve` or `/reject`).
- Withdrawals put a hold on the funds. An admin marks them paid or rejects them, which refunds the hold.
- Every wallet change is an atomic conditional update (see `backend/utils/walletBridge.js`).
  Settlements (bets, shares, refunds, loans) flip their status once before any money moves.
  This means they can't pay twice.

The provider adapter lives in `backend/services/paymentProvider.js`. A real provider
(MTN, Airtel) plugs in there.

## Chess tournaments

- Any signed-in user can organise a tournament (bullet, blitz or classical; 8–64 players; entry fee 0–10,000).
- Players join with the join code or invite link (`/?chess=T-XXXXXX`). The entry fee is taken from their wallet.
  They can withdraw for a full refund until the tournament starts.
- The organiser (or an admin) starts it once at least two players have joined.
- Games are played off the site. An admin records the final placings in the admin console, and the prizes are paid to the
  winners' wallets once.
- Prize pool = entry fees actually paid − platform fee (`CHESS_PLATFORM_FEE_PCT`, default 10%). It is split by the chosen
  structure. If fewer players enter than there are prize places, the places that exist share the pool in the same proportions.
- Cancelling (the organiser before the start, or an admin any time before results) refunds every entry.

## Local development

Requirements: Node 20+ and MongoDB 7. Alternatively, run MongoDB with Docker:
`docker run -d -p 27017:27017 mongo:7`.

```sh
cd backend
cp .env.example .env        # then set JWT_SECRET / JWT_REFRESH_SECRET (see below)
npm install
npm run indexes             # create MongoDB indexes
ALLOW_SEED=true NODE_ENV=development npm run seed   # optional demo data — WIPES the database
npm run dev                 # API on http://localhost:5000
```

Serve `frontend/` with any static server on another port, for example
`npx serve frontend -l 8080`. On localhost the site calls `http://localhost:5000/api`.

The seed prints **random** passwords for the demo accounts once. Store them when it runs.

### Required settings (`backend/.env`)

| Variable | Notes |
|---|---|
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | At least 32 characters each, different, not placeholder text. The server refuses to start otherwise. Generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `CORS_ORIGIN` | Required when `NODE_ENV=production`, e.g. `https://zerothzm.com` |
| `MONGODB_URI` | docker-compose sets this for you |

Everything else is optional and documented in `backend/.env.example`: SMTP, the AI tutor,
upload limits, rate limits, the loan rate and fees.

## Tests and lint

```sh
npm install                 # repo root: ESLint tooling
npm run lint                # backend + frontend
cd backend && npm test      # Jest + supertest against an in-memory MongoDB
```

CI (`.github/workflows/ci.yml`) runs lint, a syntax check of the frontend scripts, and the
backend tests on every pull request.

## Production (Docker)

1. On the server, create `backend/.env` from `backend/.env.example`. Use real secrets and set `CORS_ORIGIN`.
2. Point the domain's DNS at the server, then issue the first certificate:

   ```sh
   DOMAIN=zerothzm.com EMAIL=you@example.com ./scripts/init-letsencrypt.sh
   ```

   nginx starts with a temporary self-signed certificate. The script obtains the
   Let's Encrypt certificate and restarts nginx. Renewals run automatically in the `certbot` service.
   Add `STAGING=1` to test against the Let's Encrypt staging environment first.
3. After that, `docker compose up -d --build` is enough. `GET /api/health` pings MongoDB.
   nginx waits until the API reports healthy.

Uploaded files live in the `uploads` volume. Identity documents (vendor and ProHire
applications) are stored under `uploads/kyc`, which is never served publicly. Admins
download them through the API. Paid library PDFs are only served through the download route.

`frontend/.dockerignore` keeps photos the site doesn't use (WhatsApp images and unused files in
`images/Admin/`) out of the public web image. They stay in the repo. If you start using one of them
on the page, remove its pattern there.

## Unfinished features

These files are in the repo but `index.html` does not load them yet:

| File | What's missing before it can be loaded |
|---|---|
| `frontend/js/bet-hub.js` | Has a paste error near the end (`window.B…etHub`). It declares a top-level `fmt` that clashes with `app.js`, and it settles bets in the browser from a localStorage balance. Betting must go through `/api/bets` like the hub in `app.js`. |
| `frontend/js/chess-live-board.js` | Online play on the site (the hidden **Play** tab in the chess hub). It needs a real-time game server, for example WebSockets, plus move validation on the server, before results can come from the site itself. Until then tournament games are played elsewhere and an admin records the placings. |
| `frontend/js/controller.js` | Opens and closes the same hubs `app.js` already handles, and calls `window.ZBSPayment`, which doesn't exist. |
| `frontend/js/api-client.js`, `zbs-api/` | A separate prototype API. Loading `api-client.js` would replace `window.API` with a string and break every hub. |

New UI code that takes a payment should call `PaymentGateway.pay({ item, amount, purpose, onSuccess })`
from `payment-gateway.js`. It records the payment through the API, and `onSuccess` only runs once a
payment is confirmed.

## Admin console

Open `/admin.html` (for example `https://zerothzm.com/admin.html`) and sign in with an account that has the
`admin` role. The page is not linked from the public site and is marked `noindex`; the API enforces the
role on every request, so a non-admin who finds the page gets nothing.

| Section | What you do there | API behind it |
|---|---|---|
| Wallet deposits & withdrawals | Approve a deposit once the money has arrived; approve a withdrawal after paying it out, or reject it to refund | `GET /api/wallet/admin/transactions`, `POST …/:id/approve` or `/reject` |
| Payments | Confirm or reject mobile-money/bank/card payments; refund completed ones | `GET /api/payments/admin`, `POST /api/payments/:id/confirm`, `/reject`, `/refund` |
| Vendor applications | View KYC documents, approve or reject | `GET /api/market/vendor/requests`, `POST /api/market/vendor/:userId/approve` or `/reject` |
| Share applications | Approve, mark paid, complete (debits the wallet and issues shares) or reject | `GET /api/shares/applications`, `PATCH /api/shares/applications/:id` |
| Loans | Approve, disburse (credits the wallet once), mark repaid/defaulted | `GET /api/finance/loans`, `PATCH /api/finance/loans/:id/review` |
| Adverts | Activate (paid tiers only after payment), reject, take down | `GET /api/adverts/admin`, `PATCH /api/adverts/:id` |
| Entertainment uploads | Approve or delete | `GET /api/entertainment/items/pending`, `PATCH …/items/:id/approve` |
| Applications | Tutor, ProHire, partner and other forms: review, approve, reject | `GET /api/applications`, `PATCH /api/applications/:id/status` |
| Bet events | Create events, mark live, settle with a result (pays winners) or cancel (refunds) | `POST /api/bets/events`, `PATCH …/:id/status`, `POST …/:id/settle` or `/cancel` |
| Game challenges | Record the result of a 1-v-1 game or refund it | `GET /api/bets/admin/open-games`, `POST /api/bets/games/:id/settle` |
| Chess tournaments | Start, record the final placings (pays the prizes), retry failed payouts, cancel (refunds every entry) | `GET /api/chess/admin/tournaments`, `POST /api/chess/tournaments/:code/start`, `/finish`, `/cancel` |
| Users | Search, change role, deactivate (signs the user out everywhere) | `GET /api/users/admin/users`, `PATCH …/:id/role`, `PATCH …/:id/active` |

To create the first admin, promote an existing account in MongoDB:
`db.users.updateOne({ email: "you@example.com" }, { $set: { role: "admin" } })`.
