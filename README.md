# Inside Man

A five-player psychological strategy game for the browser. The team picks a rescue route from split evidence while one secret insider gains by misleading them. The insider changes after round two. A match takes 15 to 20 minutes, with an untimed mode for groups who want it.

**Status:** release candidate. Five people can play a whole match, survive dropouts and play a rematch, and it deploys with HTTPS from Docker. It can be hosted free (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)), and no group of real players has tried it: see [docs/PLAYTEST.md](docs/PLAYTEST.md) and [Project_State.md](Project_State.md).

- [How a match works](#how-a-match-works)
- [Play it on your computer](#set-up-and-run-windows-powershell)
- [Put it online](#release-it)

## How a match works

Five people join a room by private invitation. Each gets a **job**, which is public, and a private piece of the evidence that goes with it:

| Job | What only they know |
| --- | --- |
| Communications | Which radio prefix each route sent, and when |
| Intelligence | Which prefixes are valid right now |
| Systems | Energy available, the reserve and what each route costs |
| Navigation | Travel times, which routes are open and the time limit |
| Commander | The objective, the constraints and how ties are broken |

One of the five is also secretly the **insider**.

Each of the four rounds runs like this:

1. **Briefing** (20 seconds): read your private orders.
2. **Discussion** (2 minutes): talk, and post reports. Nobody checks them, so anyone can bluff.
3. **Sealed vote** (30 seconds): pick Amber, Blue or Cedar. You can change it until the time is up.
4. **Result** (15 seconds): the chosen route, and whether it worked. Votes stay secret.

After round two a **handoff** quietly moves the insider to a different player.

A correct route gives each loyal player a point. A wrong one gives the insider two. The crew is rescued if three or four routes were right. Scores, roles and the proof of every answer are revealed at the end.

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

## Release it

[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) covers installing, HTTPS, backups, updating, rolling back and data deletion. In short, with Docker running:

```powershell
Copy-Item .env.production.example .env.production   # set POSTGRES_PASSWORD and SITE_ADDRESS
npm run prod:up
```

## Development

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
| `npm run db:purge` | Delete rooms nobody can sign back into (the server does this hourly) |
| `npm run e2e` | Build, then play full matches in five browsers (needs the database) |
| `npm run prod:up` | Build and start the production containers |
| `npm run prod:backup` | Save the production database to `backups/` |

Before the first `npm run e2e`, download the test browser with `npx playwright install chromium`. The test starts its own server on port 3100.

`docker compose down` stops the database and keeps its data. Adding `-v` deletes the data.

## Layout

```
packages/engine      server-only game rules, mission data and solver
packages/contracts   client-safe request schemas and view types
apps/server          services, HTTP API, Socket.IO, phase clock, PostgreSQL access and migrations
apps/web             React client; imports contracts only
deploy, scripts      HTTPS configuration and production commands
```

See [ARCHITECTURE.md](ARCHITECTURE.md) and [API.md](API.md). [docs/MISSIONS.md](docs/MISSIONS.md) contains the answers (spoilers).

`packages/engine` holds the answer keys and secret assignments. It is server-only and must never be imported by browser code.
