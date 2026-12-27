# Deployment

There are two ways to run the game in public: on free hosting (next section), or with Docker on a computer you control (from step 1).

The production setup is three containers: the game server (which also serves the web client), PostgreSQL, and [Caddy](https://caddyserver.com) for HTTPS. Only Caddy is reachable from outside. It runs on any computer with Docker, including a Windows PC with Docker Desktop. All of the software is free.

You need Docker, Git and Node.js (for the `npm run prod:*` commands, which need no `npm ci`).

## Free hosting without a payment card: Render, Neon and PostHog

[Render](https://render.com) runs the game from this repository's `Dockerfile`, [Neon](https://neon.com) holds the database, [PostHog](https://posthog.com) shows usage, and [UptimeRobot](https://uptimerobot.com) keeps the game awake. All four have free plans. If any step asks for a card, stop there.

Make the GitHub repository private first (GitHub > the repository > Settings > General > Danger Zone > Change visibility): the answers to the three decks are in the code.

### 1. Database (Neon)

1. Sign up, then create a project named `inside-man` in **AWS Asia Pacific (Singapore)**.
2. Click **Connect**, and copy the connection string that starts with `postgresql://`. It contains the password: paste it only into Render.

### 2. Analytics (PostHog, optional)

1. Sign up. The free plan has one project per organization; if you already use yours for something else, create a second organization for this game.
2. Under **Settings > Project**, copy the **Project token** (starts with `phc_`) and note whether your address is `us.posthog.com` or `eu.posthog.com`.

### 3. The game (Render)

1. Sign up with GitHub, then **New > Web Service** and pick the `Inside-Man` repository.
2. Set **Language** to `Docker`, **Branch** to `main`, **Region** to `Singapore` and **Instance Type** to `Free`.
3. Add these environment variables:

| Key | Value |
| --- | --- |
| `DATABASE_URL` | The Neon connection string |
| `POSTHOG_KEY` | The PostHog project token (leave the variable out to send nothing) |
| `POSTHOG_HOST` | Only for an EU account: `https://eu.i.posthog.com` |

4. Under **Advanced**, set **Health Check Path** to `/ping`.
5. Click **Deploy Web Service**. The first build takes a few minutes. The game is then at the `https://….onrender.com` address shown at the top.

The server takes its own address from Render, and applies database migrations each time it starts. Every push to `main` deploys again; running matches pause, and their hosts resume them.

### 4. Keep it awake (UptimeRobot)

Add an **HTTP(s)** monitor for `https://<your address>/ping` every 5 minutes. Use `/ping`, not `/health`: `/health` reads the database, which would never sleep and would use up Neon's free hours before the month ends.

Open `https://<your address>/health` yourself after a deploy. It answers `{"status":"ok"}` when the database is reachable.

### What the free plans limit

| Service | Limit | What it means here |
| --- | --- | --- |
| Render | 750 instance hours a month, shared by all free services in the account | One game awake all month uses up to 744. A second always-awake free service would get both suspended. |
| Render | Free services may restart at any time | Matches pause and the host resumes them. |
| Neon | 100 compute hours a month, asleep after 5 idle minutes | About 400 hours of play. The server stops querying two minutes after the last player leaves. |
| Neon | 1 GB, about 6 hours of restore history | Enough for this game, whose rooms are deleted after a day. |

Do not run a second instance: live updates and rate limits are held in one server's memory.

### Updating

Merging to `main` deploys the new version. The server applies any new migration as it starts, and running matches pause until their host resumes them. Back up first if the change adds a file under `apps/server/migrations`.

### Backing up (Neon)

You need Docker Desktop. In Neon, click **Connect**, turn **Connection pooling** off, and copy the connection string. Then, from the repository folder in PowerShell:

```powershell
$db = Read-Host "Neon connection string"   # keeps the password out of your command history
docker run --rm -v "${PWD}/backups:/backups" postgres:18-alpine pg_dump -d $db -Fc -f /backups/neon.dump
```

Rename `backups/neon.dump` if you want to keep more than one. It holds players' names, roles and ballots, so delete it once you no longer need it. Git ignores the folder.

### Restoring

Do this when nobody is playing: it replaces everything in the database. Set `$db` as above, then run:

```powershell
docker run --rm -e "DB=$db" -v "${PWD}/backups:/backups" -v "${PWD}/scripts:/scripts:ro" postgres:18-alpine sh /scripts/restore-database.sh
```

To restore a file with another name, add it at the end, such as `/backups/before-update.dump`.

It runs as one transaction, so a failure leaves the database as it was. Afterwards restart the service in Render (**Manual Deploy > Restart service**).

Without a backup file, Neon can also take the database back to any moment in the last 6 hours from its console ([instant restore](https://neon.com/docs/introduction/backups)).

### Rolling back

In Render, open the service's **Deploys** page, click **Rollback** beside the last good deploy, then **Rollback to this deploy**. Render keeps a free service's old builds for only 7 days. After that, use **Manual Deploy > Deploy a specific commit**.

A rollback turns automatic deploys off. Once the fix is merged, set **Settings > Auto-Deploy** back to **On Commit**.

Migrations only go forwards. If the version you are leaving added one, also restore the backup you took before it.

### Deleting one room

Rooms delete themselves after a day. To delete one sooner, take its ID from the address bar (`/room/<id>`), set `$db` as above and run:

```powershell
docker run --rm postgres:18-alpine psql $db -c "DELETE FROM rooms WHERE id = '<room id>'"
```

## 1. Decide where it runs

| `SITE_ADDRESS` | Who can play | Certificate | Cost |
| --- | --- | --- | --- |
| `localhost` | This computer only | Caddy's own, with a browser warning | Free |
| This computer's network address, such as `192.168.1.20` | People on the same network | Caddy's own, with a browser warning | Free |
| A domain, such as `play.example.com` | Anyone | Free from Let's Encrypt, automatic | A domain, and a server or a connection that accepts visitors |

For a domain, point its DNS record at the server and open ports 80 and 443. Hosting on the internet publishes the game and may cost money, so choose the provider and check its price first. Make the repository private, or write new decks, before strangers play: the answers to the three decks are in the code.

Phone browsers, iPhones especially, can refuse the live connection behind a certificate they do not trust, even after you accept the warning. For real play on phones, use a domain.

## 2. Install

In Windows PowerShell:

```powershell
git clone https://github.com/MrBKiran/Inside-Man.git
cd Inside-Man
Copy-Item .env.production.example .env.production
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
notepad .env.production     # paste that as POSTGRES_PASSWORD and set SITE_ADDRESS
npm run prod:up             # builds, applies migrations and waits until healthy
```

Open `https://<SITE_ADDRESS>`. On a network address, allow Docker through Windows Firewall if asked.

Choose the password before the first start. PostgreSQL keeps the one it was created with, so changing the file later locks the server out.

If ports 80 or 443 are taken, set `HTTP_PORT` and `HTTPS_PORT` in `.env.production`, and set `PUBLIC_ORIGIN` to the address players will open, such as `https://localhost:8443`.

## 3. Check it

```powershell
curl.exe -k https://localhost/health      # {"status":"ok"}
```

To play the whole automated five-browser test against the running containers (after `npm ci` and `npx playwright install chromium`):

```powershell
$env:E2E_BASE_URL = "https://localhost"
npx playwright test -c apps/web/playwright.config.ts
Remove-Item Env:E2E_BASE_URL
```

It creates rooms, which are deleted a day later.

## Running it

| Task | Command |
| --- | --- |
| Start or update | `npm run prod:up` |
| Follow the logs | `npm run prod:logs` |
| Stop, keeping data | `npm run prod:down` |
| Back up the database | `npm run prod:backup` |
| Restore a backup | `npm run prod:restore -- backups/<file>.dump --yes` |
| Delete expired rooms now | `npm run prod:purge` |
| Delete one room now | `npm run prod:purge -- --room <room id>` |

The containers restart by themselves after a crash or reboot (Docker Desktop must be set to start at sign-in).

**Monitoring.** `/health` answers 200 while the server can reach its database, so point any uptime checker at `https://<SITE_ADDRESS>/health`. `docker ps` shows each container's health. Logs are structured JSON, capped at 30 MB per container, and hold no tokens or game secrets.

**One server only.** Live updates and rate limits are kept in the server's memory. Do not run a second copy of `app`.

## Updating and rolling back

```powershell
npm run prod:backup
git pull
npm run prod:up
```

Running matches pause when the server restarts, and their hosts resume them.

To roll back, check out the earlier commit, build it, then restore the backup taken before the update, because migrations only go forwards:

```powershell
git checkout <earlier commit>
npm run prod:up
npm run prod:restore -- backups/<backup from before the update>.dump --yes
```

A restore takes a safety backup first, then replaces the whole database. If it stops part way, restore the `before-restore` file it just saved.

## Usage counts

With `POSTHOG_KEY` set, the server sends these events to PostHog. The browser loads no analytics code, sets no analytics cookie and records nothing.

| Event | Properties |
| --- | --- |
| `page_viewed` | `screen` (home, join, rejoin, room), `device` (phone, tablet, desktop). Page loads only, not moves within the page. |
| `room_created` | `untimed` |
| `player_joined` | `players`, the number now seated |
| `match_started` | `untimed` |
| `match_paused` | `reason` (host, disconnect, quorum) |
| `match_finished` | `ranked`, `untimed` |
| `rematch_started`, `seat_recovered` | none |

Events of one room share a scrambled ID, so a funnel from `room_created` to `match_finished` works. A page view's ID comes from the address and browser, mixed with a random value that changes daily and at each restart; neither is sent. No names, addresses, room links, roles, evidence, ballots or routes are sent. A lost batch is dropped, never retried, and does not affect the game.

## Data and deletion

The server stores player names, rooms, and each match's roles, ballots and scores. It stores no accounts, emails or addresses, and only hashes of sign-in tokens.

- A sign-in lasts 24 hours from the last join or match start. Once nobody can sign back into a room, the server deletes the room and every record in it, within the hour.
- To delete a room sooner, take its ID from the address bar (`/room/<id>`) and run `npm run prod:purge -- --room <id>`.
- Backups in `backups/` are not deleted for you. They hold the same records, so delete each one once you no longer need it.
