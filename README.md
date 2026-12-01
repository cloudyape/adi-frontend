# Dealer Quote Parsing: dashboard

The web dashboard (Vue 3 + Tailwind v4) for reviewing dealer quotes. The API is a separate repo, **adi-backend**:
start it first.

- **Admins:** overview and analytics, all documents, review queue, rejected quotes, financial records, price files, settings.
- **Workers:** their own dashboard and quotes; they fix extracted data and send quotes for review.

## Run it

**With Docker** (dashboard at http://localhost:8080):

```bash
cp .env.example .env
docker compose up -d --build
```

The dashboard's nginx forwards `/api/` to the backend at `ADI_API_URL`. The default, `http://host.docker.internal:8000`,
is the backend running on the same machine. For a backend elsewhere, set `ADI_API_URL` in `.env` and run
`docker compose up -d` again (no rebuild needed).

**Local dev** (hot reload at http://localhost:5173):

```bash
npm install && npm run dev
```

The dev server forwards `/api` to `ADI_API_URL` (default `http://localhost:8000`).

## Sign-in

`VITE_AUTH_MODE=local` (default): no sign-in; the backend's `ADI_AUTH_LOCAL_ROLE` says whether you are admin or worker.
`VITE_AUTH_MODE=b2c`: users sign in with Azure AD B2C through MSAL, and the role comes from their token. The `VITE_*`
values are built into the page, so change them and rebuild (`docker compose up -d --build`).

## Layout

```
src/
  auth.ts         sign-in (MSAL) and the user's role
  api.ts          API client
  views/          Overview, WorkerHome, Documents, DocumentDetail, ReviewQueue, RejectedQuotes, Records, PriceFiles, Settings
  components/     shared pieces (tables, status badges, upload box)
nginx/            nginx config template (forwards /api/ to ADI_API_URL)
```
