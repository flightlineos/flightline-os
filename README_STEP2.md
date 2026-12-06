# FlightLine OS : Step 2 (SSO, CHIPS cookie, tenant JWT client, dev bypass)

Drop `src/`, `next.config.mjs`, `.env.example` into your Next.js 14+ App Router project
(assumes the `@/*` -> `./src/*` path alias from create-next-app).

```bash
npm i zod jose crypto-js @supabase/supabase-js server-only lucide-react
npm i -D @types/crypto-js
cp .env.example .env.local   # fill in values
```

## Local test (outside GHL)
1. Run `schema.sql`, then `supabase/seed.dev.sql`.
2. `.env.local`: `ENABLE_DEV_AUTH=true`, `DEV_GHL_LOCATION_ID=dev_location_001`.
3. `npm run dev`, open `/api/dev/login?role=student` (also `admin`, `dispatcher`, `cfi`).
4. `/whoami` shows the session and only rows for that location. The bypass 404s in production builds.

## Test inside GHL
Tunnel (ngrok / cloudflared) -> set `APP_URL` to the tunnel URL -> add as a Custom Menu Link
-> `/connect?next=/whoami`. First GHL admin to open it auto-provisions the location + admin person.
