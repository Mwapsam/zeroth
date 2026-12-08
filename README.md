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

## Unfinished features

These files are in the repo but `index.html` does not load them yet:

| File | What's missing before it can be loaded |
|---|---|
| `frontend/js/bet-hub.js` | Has a paste error near the end (`window.B…etHub`). It declares a top-level `fmt` that clashes with `app.js`, and it settles bets in the browser from a localStorage balance. Betting must go through `/api/bets` like the hub in `app.js`. |
| `frontend/js/chess-hub.js`, `chess-live-board.js` | They look for `#chessModal` and `#chessLiveBoardModal`, but the page has `#chessHubModal`. The chess wallet is a browser-only demo balance. |
| `frontend/js/controller.js` | Opens and closes the same hubs `app.js` already handles, and calls `window.ZBSPayment`, which doesn't exist. |
| `frontend/js/api-client.js`, `zbs-api/` | A separate prototype API. Loading `api-client.js` would replace `window.API` with a string and break every hub. |

New UI code that takes a payment should call `PaymentGateway.pay({ item, amount, purpose, onSuccess })`
from `payment-gateway.js`. It records the payment through the API, and `onSuccess` only runs once a
payment is confirmed.

## Admin tasks (API only for now)

There is no admin UI yet. Use an admin account's token with these endpoints:

| Task | Endpoint |
|---|---|
| Approve or reject deposits and withdrawals | `POST /api/wallet/admin/transactions/:id/approve` or `/reject` |
| Vendor applications | `GET /api/market/vendor/requests`, `POST /api/market/vendor/:userId/approve` or `/reject`, `GET /api/market/vendor/:userId/documents/:doc` |
| Share applications | `PATCH /api/shares/applications/:id` |
| Loans | `PATCH /api/finance/loans/:id/review` |
| Bets | `POST /api/bets/events`, `POST /api/bets/events/:id/settle` or `/cancel`, `POST /api/bets/games/:id/settle` |
| Adverts (paid tiers) | `PATCH /api/adverts/:id` with `{ "status": "active" }` |
| Entertainment uploads | `GET /api/entertainment/items/pending` |
| Applications (tutor, ProHire, orders…) | `PATCH /api/applications/:id/status` |
| Users | `PATCH /api/users/admin/users/:id/role`, `PATCH /api/users/admin/users/:id/active` |
