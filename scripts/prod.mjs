// Runs the production stack: `npm run prod:up`, `prod:down`, `prod:logs`, `prod:backup`,
// `prod:restore <file> --yes` and `prod:purge`. Node passes the database dump through unchanged,
// which PowerShell redirection would not.
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const envFile = process.env.PROD_ENV_FILE ?? '.env.production';
const [action, ...rest] = process.argv.slice(2);

function fail(message) {
  console.error(message);
  process.exit(1);
}

function compose(args, stdio = 'inherit') {
  const files = ['compose', '--env-file', envFile, '-f', 'docker-compose.prod.yml'];
  const result = spawnSync('docker', [...files, ...args], { cwd: root, stdio });
  if (result.error) fail('Could not run docker. Is Docker Desktop started?');
  if (result.status !== 0) fail(`docker compose ${args[0]} failed.`);
}

/** The database must be up for a dump or a restore. */
const startDatabase = () => compose(['up', '-d', '--wait', 'db']);

function backup(label = 'inside-man') {
  startDatabase();
  const folder = join(root, 'backups');
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${label}-${new Date().toISOString().replaceAll(':', '-').slice(0, 19)}.dump`);
  const out = openSync(file, 'w', 0o600);
  try {
    compose(['exec', '-T', 'db', 'pg_dump', '-U', 'inside_man', '-d', 'inside_man', '-Fc'], ['ignore', out, 'inherit']);
  } catch (error) {
    rmSync(file, { force: true });
    throw error;
  } finally {
    closeSync(out);
  }
  console.log(`Saved ${file}\nIt holds players' secret roles and ballots. Delete it once you no longer need it.`);
}

function restore(file, confirmed) {
  if (!file || !existsSync(file)) fail('Usage: npm run prod:restore -- backups/<file>.dump --yes');
  if (!confirmed) fail('A restore replaces the whole database. Add --yes to go ahead.');
  const dump = openSync(file, 'r');
  backup('before-restore');
  compose(['stop', 'app']);
  const psql = (sql) => compose(['exec', '-T', 'db', 'psql', '-U', 'inside_man', '-d', 'postgres', '-c', sql]);
  psql('DROP DATABASE inside_man WITH (FORCE)');
  psql('CREATE DATABASE inside_man OWNER inside_man');
  const load = ['pg_restore', '-U', 'inside_man', '-d', 'inside_man', '--no-owner', '--exit-on-error', '--single-transaction'];
  compose(['exec', '-T', 'db', ...load], [dump, 'inherit', 'inherit']);
  closeSync(dump);
  compose(['up', '-d', '--wait']);
  console.log('Restored. Matches that were running are paused until their host resumes.');
}

if (!existsSync(join(root, envFile))) fail(`Create ${envFile} first. See docs/DEPLOYMENT.md.`);

switch (action) {
  case 'up':
    compose(['up', '-d', '--build', '--wait']);
    break;
  case 'down':
    compose(['down']);
    break;
  case 'logs':
    compose(['logs', '--tail', '200', '-f']);
    break;
  case 'backup':
    backup();
    break;
  case 'restore':
    restore(rest.find((arg) => !arg.startsWith('--')), rest.includes('--yes'));
    break;
  case 'purge':
    compose(['exec', 'app', 'node', 'apps/server/dist/purge.js', ...rest]);
    break;
  default:
    fail('Actions: up, down, logs, backup, restore, purge');
}
