# OxStore

Premium fashion commerce app built with Express, MongoDB, React and Stripe.

## Start locally

1. Copy `backend/.env.example` to `backend/.env` and fill the secrets.
2. `docker compose up --build`
3. Visit http://localhost:4000.

For a first administrator, set a registered user's `role` to `admin` in MongoDB. Stripe webhooks should target `POST /api/payments/webhook`; use `stripe listen --forward-to localhost:5001/api/payments/webhook` in development.

## Production deployment

Use Node 22.12 or newer. From `frontend`, run `npm ci` and `npm run build`. Deploy the resulting `build` directory with SPA fallback. Vite reads the existing `REACT_APP_API_URL` and `REACT_APP_STRIPE_PUBLISHABLE_KEY` at build time. Set the API URL to the deployed HTTPS API including `/api`. The frontend Dockerfile also builds a static server on port 8080.

Run the backend with `NODE_ENV=production`, the exact HTTPS storefront origin in `CLIENT_URL`, a randomly generated JWT secret, and a MongoDB replica set URI. Checkout uses transactions. Configure `TRUST_PROXY_HOPS` only for a deployment with a known, fixed reverse-proxy path. Keep provider and database secrets in the backend environment. The readiness endpoint is `/api/health`.

Configure Stripe's `payment_intent.succeeded` and `payment_intent.payment_failed` events at `/api/payments/webhook`. Configure Razorpay's `payment.captured` and `order.paid` events at `/api/payments/razorpay-webhook` with a separate signing secret. For NextPay, set `NEXTPAY_SECRET_KEY` (generated in your NextPay workspace at https://nextpay-theta.vercel.app/) and `NEXTPAY_BASE_URL` in `backend/.env`. Before accepting customers, complete a sandbox purchase with each provider and check the charged total, stock, order timeline, and webhook delivery. Verify Google sign-in, registration email delivery, and image upload with deployment credentials.
