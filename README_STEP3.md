# FlightLine OS : Step 3 (weather engine)

Merge `src/`, `tests/`, `supabase/` into the Step 2 project. No new env vars or npm packages
(uses `zod`, already installed).

1. Run `supabase/schema.step3.sql` (adds `airports.magnetic_variation_deg`, default 0).
2. Unit tests (pure engine, no network, no DB): `npx tsx --test tests/weather.test.ts`
3. Live smoke test (needs `ENABLE_DEV_AUTH=true`, signed in via `/api/dev/login`):
   `/api/dev/weather?icao=KMSN&runway=140&stage=pre_solo&startMin=30&durMin=120`
   Hit it twice within 5 minutes: `fetchedAt` should not change the second time.

## Layout (src/lib/weather)
- `crosswind.ts`  pure wind math (true -> magnetic, gust-aware, VRB = worst case)
- `units.ts`      visibility / ceiling / wind-dir parsing
- `awc.ts`        zod-validated normalizer for AWC `format=json` METAR + TAF
- `taf.ts`        TAF resolver (FM / BECMG overlap / TEMPO + PROB overlays)
- `minimums.ts`   stage defaults (PLACEHOLDERS), yellow margins, `resolveMinimums()`
- `evaluate.ts`   `evaluateWindow()` -> green / yellow / red + reasons
- `fetch.ts`, `cache.ts`  FAA fetch (batched, 8 s timeout) + 5-minute `weather_cache`
- `service.ts`    loads reservations/airports/students, evaluates, persists `weather_flag` + `weather_detail`
- `actions.ts`    Server Actions: `refreshWeatherFlags()`, `evaluateReservationWeather()`
