# Duke Nutrition Tracker

A phone-first PWA for browsing Duke dining menus, calculating macros, and logging meals.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm --filter @workspace/duke-nutrition-tracker run dev` — run the frontend
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/duke-nutrition-tracker/src/App.tsx` — routed journal, menu builder, and manual entry screens
- `artifacts/duke-nutrition-tracker/src/lib/api.ts` — typed defensive client for the live Duke nutrition API
  - `VITE_API_BASE` overrides the backend URL for local testing (for example `VITE_API_BASE=http://localhost:8799`); unset, it is the production backend
- `artifacts/duke-nutrition-tracker/src/index.css` — Duke Blue visual system and responsive styling

## Architecture decisions

- The frontend calls the same-origin `/api` path. The published API artifact proxies the Duke-compatible routes to the configured Duke API upstream, so browser requests never depend on a hardcoded external host.
- `detailOid` values are kept only in current React state and are never written to browser storage because the backend reissues them daily.
- Menu and manual flows require a reviewable client state before POSTing to `/log`.

## Product

- Daily log with date navigation, totals, and deletion
- Duke hall/menu browsing with live nutrition totals and decimal servings
- Manual/off-campus entry fallback

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
