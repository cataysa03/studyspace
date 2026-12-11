# Notes for coding agents

StudySpace is a university study-room reservation system: Node.js 22 + Express 5 API, PostgreSQL 16, vanilla HTML/CSS/JS frontend, two nginx servers, Docker Compose. Start with `README.md`, then `docs/ARCHITECTURE.md` and `docs/DEVELOPER_GUIDE.md`.

## Run and test

- Configuration lives in `docker/.env` (copy from `docker/.env.example`; never commit it).
- Start: `cd docker && docker compose up --build -d`. Frontend `http://localhost:8080`, API `http://localhost:8081/api`.
- Tests: `docker compose exec -T app npm test` (unit + integration; the integration tests need the running stack). Unit tests only: `npm run test:unit` in `src/backend`.
- Schema changes in `docker/postgres/initdb/` need `docker compose down -v` (there are no migrations).

## Conventions

- Backend layering: `routes/` (HTTP, zod validation via `parse()`), `services/` (rules and transactions), `db.js` (pool, `transaction()`). Keep pure rules (no I/O, `now` passed in) in `services/slots.js`, `penalties.js`, `checkin.js`, `utilisation.js`, and unit-test them.
- Errors: throw `ApiError` / `conflict(code, message)` from `errors.js`; responses are `{code, message}`. Document new codes and endpoints in `docs/openapi.yaml` and add frontend text in `src/frontend/js/messages.js` if needed.
- Time: the API speaks library-local dates and times; PostgreSQL converts using the session time zone (`APP_TIMEZONE`). Do not do time-zone arithmetic in JavaScript.
- Overlaps are enforced by the exclusion constraints in `01-schema.sql`; keep them as the final authority.
- English for code, comments, docs and UI text. No new runtime dependencies without a good reason; no test dependencies.
- Never commit secrets, `.env` files or `node_modules/`.
- Business rules are numbered BR1–BR21 in `docs/IMPLEMENTATION_PLAN.md`; reference them in comments and test names.
