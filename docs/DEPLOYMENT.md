# Deployment

The production setup is three containers: the game server (which also serves the web client), PostgreSQL, and [Caddy](https://caddyserver.com) for HTTPS. Only Caddy is reachable from outside. It runs on any computer with Docker, including a Windows PC with Docker Desktop. All of the software is free.

You need Docker, Git and Node.js (for the `npm run prod:*` commands, which need no `npm ci`).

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

## Data and deletion

The server stores player names, rooms, and each match's roles, ballots and scores. It stores no accounts, emails or addresses, and only hashes of sign-in tokens.

- A sign-in lasts 24 hours from the last join or match start. Once nobody can sign back into a room, the server deletes the room and every record in it, within the hour.
- To delete a room sooner, take its ID from the address bar (`/room/<id>`) and run `npm run prod:purge -- --room <id>`.
- Backups in `backups/` are not deleted for you. They hold the same records, so delete each one once you no longer need it.
