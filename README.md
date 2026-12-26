# Inside Man

A five-player psychological strategy game. The team picks a rescue route from split evidence while one secret insider gains by misleading them. The insider changes after round two.

**Status:** Phases 1 to 3. The rules engine, database, live multiplayer server and phase timers exist, and five scripted clients can play a whole match. There is no user interface yet, so people cannot play it. See [Project_State.md](Project_State.md).

## Requirements

- Node.js 24 LTS (22.12 or newer works)
- Git
- Docker Desktop, for the local database (any PostgreSQL 16 or newer also works)
- VS Code (recommended)

No GPU or paid service is needed.

## Set up and run (Windows PowerShell)

```powershell
winget install OpenJS.NodeJS.LTS      # skip if `node -v` already shows 22.12 or newer
winget install Docker.DockerDesktop   # skip if Docker is installed; start it once before continuing
git clone https://github.com/MrBKiran/Inside-Man.git
cd Inside-Man
npm ci
Copy-Item .env.example .env
npm run db:up                         # PostgreSQL on localhost:5433
npm run check                         # build, typecheck, all tests
npm run db:migrate
npm start                             # http://localhost:3000/health
```

If PowerShell refuses to run `npm`, allow local scripts once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

Without `TEST_DATABASE_URL` (in `.env` or the shell) the database tests are reported as skipped.

| Command | What it does |
| --- | --- |
| `npm test` | Run all tests once |
| `npm run test:watch` | Re-run tests on change |
| `npm run test:db` | Server tests only |
| `npm run typecheck` | Strict TypeScript check (build first) |
| `npm run build` | Compile every package |
| `npm run db:up` | Start the local database |
| `npm run db:migrate` | Apply new migrations |
| `npm start` | Run the built server |

`docker compose down` stops the database and keeps its data. Adding `-v` deletes the data.

## Layout

```
packages/engine      server-only game rules, mission data and solver
packages/contracts   client-safe request schemas and view types
apps/server          services, HTTP API, Socket.IO, phase clock, PostgreSQL access and migrations
```

See [ARCHITECTURE.md](ARCHITECTURE.md) and [API.md](API.md). [docs/MISSIONS.md](docs/MISSIONS.md) contains the answers (spoilers).

`packages/engine` holds the answer keys and secret assignments. It is server-only and must never be imported by browser code.
