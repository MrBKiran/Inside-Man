# Inside Man

A five-player psychological strategy game. The team picks a rescue route from split evidence while one secret insider gains by misleading them. The insider changes after round two.

**Status:** Phases 1 to 5. Five people can play a whole match in their browsers on one computer or home network, survive dropouts and play a rematch. It is not hosted yet (Phase 6). See [Project_State.md](Project_State.md).

## Requirements

- Node.js 24 LTS (22.22.2 or newer works)
- Git
- Docker Desktop, for the local database (any PostgreSQL 16 or newer also works)
- VS Code (recommended)

No GPU or paid service is needed.

## Set up and run (Windows PowerShell)

```powershell
winget install OpenJS.NodeJS.LTS      # skip if `node -v` already shows 22.22.2 or newer
winget install Docker.DockerDesktop   # skip if Docker is installed; start it once before continuing
git clone https://github.com/MrBKiran/Inside-Man.git
cd Inside-Man
npm ci
Copy-Item .env.example .env
npm run db:up                         # PostgreSQL on localhost:5433
npm run check                         # build, typecheck, all tests
npm run db:migrate                    # run again after pulling new code
npm start                             # the game server, on port 3000
```

In a second terminal, from the same folder:

```powershell
npm run web                           # open http://localhost:5173
```

### Playing

Create a room, then press **Create invitation link** once for each of the other four people. To try it alone, open each link in a new tab.

If someone drops out, the match pauses after 30 seconds and the host can resume with or without them. If it was the host, the next connected seat takes over. To move to another device, press **Get my rejoin link** and open that link there; it works once, for that seat only. A player who lost their device without saving a link cannot get the seat back.

For phones on the same Wi-Fi, find this computer's address (`ipconfig`, "IPv4 Address", for example `192.168.1.20`), add this line to `.env`, restart `npm start`, and run `npm run web:lan` instead of `npm run web`:

```
ALLOWED_ORIGINS=http://localhost:5173,http://192.168.1.20:5173
```

The host must also open the game at `http://192.168.1.20:5173`, so the invitation links carry that address. Allow Node.js through Windows Firewall on private networks if asked. This is plain HTTP: use it only on a network you trust.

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
| `npm run web` | Run the web client with live reload |
| `npm run web:lan` | The same, reachable from the local network |
| `npm run e2e` | Build, then play full matches in five browsers (needs the database) |

Before the first `npm run e2e`, download the test browser with `npx playwright install chromium`. Stop `npm start` and `npm run web` first.

`docker compose down` stops the database and keeps its data. Adding `-v` deletes the data.

## Layout

```
packages/engine      server-only game rules, mission data and solver
packages/contracts   client-safe request schemas and view types
apps/server          services, HTTP API, Socket.IO, phase clock, PostgreSQL access and migrations
apps/web             React client; imports contracts only
```

See [ARCHITECTURE.md](ARCHITECTURE.md) and [API.md](API.md). [docs/MISSIONS.md](docs/MISSIONS.md) contains the answers (spoilers).

`packages/engine` holds the answer keys and secret assignments. It is server-only and must never be imported by browser code.
