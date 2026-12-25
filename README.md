# FURN ART INDIA CRM — Railway AI Agent Backend (starter)

This package is a deployment-ready backend foundation, not a fully connected multi-channel AI agent. It provides:
- Express API with API-key authentication and `/health` endpoint.
- PostgreSQL follow-up queue with idempotency protection.
- Worker that checks due tasks and can send WhatsApp text messages using the WhatsApp Cloud API when credentials are configured.
- Explicit safe failure for unconfigured channels and AI calls (no false claim of delivery).

## Important current CRM limitation
The CRM keeps its lead/customer records in this browser's `localStorage`. This backend stores scheduled follow-ups only; it does not yet migrate or centrally sync the full CRM customer database. Keep a backup/export of CRM data before changing browsers or devices. The CRM HTML is still a static admin tool; do not publish it publicly without adding proper user login and access control. The API key entered in the browser is visible to an administrator using browser developer tools, so use this only for a trusted admin-only deployment until a real authenticated CRM login/proxy is added.

## Deploy to Railway
1. Create a GitHub account/repository and upload this folder's contents (do not upload `.env` files containing real secrets).
2. Create a Railway account at https://railway.com/ and connect GitHub.
3. In Railway, create a project from the GitHub repository. The root directory should be this backend folder.
4. Add a PostgreSQL service from `New` → `Database` → `PostgreSQL`.
5. In the API service Variables, add `DATABASE_URL` as a reference to the PostgreSQL service's `DATABASE_URL`; add `CRM_API_KEY` as a long random secret; set `CRM_ORIGIN` to the exact origin hosting the CRM, e.g. `https://furnartindia.com` (no trailing slash). Set `PGSSL=true`.
6. Deploy the API service. Generate a Railway public domain under service Settings → Networking. Health check: `https://YOUR-API-DOMAIN/health`.
7. Create a second service from the same GitHub repo for the worker. Set its start command to `npm run worker`; add the same `DATABASE_URL`, `PGSSL`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and `GRAPH_API_VERSION` variables. In Settings → Deploy, set Cron Schedule to `*/5 * * * *` (every five minutes; Railway schedules are UTC and minimum interval is five minutes). This worker exits after each run.
8. Only after the CRM website is hosted on a known HTTPS origin, set `CRM_ORIGIN` to that exact origin and add the API domain to the CRM connection field.

## Connect the CRM
The supplied HTML has been updated to ask for the backend URL and an API key for the current browser session. Use the API URL `https://YOUR-API-DOMAIN/api/crm-agent`, and enter the same `CRM_API_KEY` set in Railway. The API key is kept in session storage for that browser tab/session, not embedded in the HTML.

## WhatsApp setup
Create/verify a Meta Business account and WhatsApp Business Platform app, configure the phone number, templates/opt-in as required, and add the access token and phone-number ID as Railway variables. WhatsApp business-initiated conversations may require approved templates and must follow Meta's messaging policies. Do not test with real customers until consent and templates are verified.

## Not yet implemented
Facebook Messenger, Instagram, LinkedIn, X, Telegram, SMS, email, AI voice calling, team authentication, centralized lead sync, audit/consent evidence, and automatic retries/dead-letter review. The worker intentionally marks unsupported channel tasks as failed with a reason rather than pretending they were sent. AI calling returns a clear not-configured response. These need separate approved provider accounts, credentials, webhooks and compliance checks.

## Local test
Node.js 20+ required. `npm install`, set `DATABASE_URL` and `CRM_API_KEY`, then `npm start`. Check `/health`. Do not use production customer data for local testing.
