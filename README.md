# Inside Man

A five-player psychological strategy game. The team picks a rescue route from split evidence while one secret insider gains by misleading them. The insider changes after round two.

**Status:** Phase 1 only. The rules engine and its tests exist. There is no server, database or user interface yet, so the game cannot be played. See [Project_State.md](Project_State.md).

## Requirements

- Node.js 24 LTS (22.12 or newer works)
- Git
- VS Code (recommended)

No GPU, database, Docker or paid service is needed for this phase.

## Set up and test (Windows PowerShell)

```powershell
winget install OpenJS.NodeJS.LTS   # skip if `node -v` already shows 22.12 or newer
git clone https://github.com/MrBKiran/Inside-Man.git
cd Inside-Man
npm ci
npm run check                      # typecheck, tests, build
```

If PowerShell refuses to run `npm`, allow local scripts once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

| Command | What it does |
| --- | --- |
| `npm test` | Run all tests once |
| `npm run test:watch` | Re-run tests on change |
| `npm run typecheck` | Strict TypeScript check |
| `npm run build` | Compile the engine to `packages/engine/dist` |

## Layout

```
packages/engine/src/domain     types and errors
packages/engine/src/missions   Night Ferry data, variants, validation
packages/engine/src/rules      solver, roles, ballots, scoring, match flow
packages/engine/test           Vitest suites
```

See [ARCHITECTURE.md](ARCHITECTURE.md). [docs/MISSIONS.md](docs/MISSIONS.md) contains the answers (spoilers).

`packages/engine` holds the answer keys and secret assignments. It is server-only and must never be imported by browser code.
