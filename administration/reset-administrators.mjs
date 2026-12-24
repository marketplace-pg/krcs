import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, 'private-data');
const ADMINS = path.join(DATA, 'admins.json');
const args = process.argv.slice(2);

if (!args.includes('--confirm=RESET_ADMINISTRATORS')) {
  console.error('Refusing reset. Re-run with --confirm=RESET_ADMINISTRATORS.');
  process.exit(1);
}

await fs.mkdir(DATA, { recursive: true, mode: 0o700 });
let previous;
try {
  previous = JSON.parse(await fs.readFile(ADMINS, 'utf8'));
} catch {
  previous = { admins: [], audit: [] };
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.join(DATA, 'backups');
await fs.mkdir(backupDir, { recursive: true, mode: 0o700 });
const backup = path.join(backupDir, `admins-${stamp}.json`);
await fs.writeFile(backup, JSON.stringify(previous, null, 2), { mode: 0o600 });

const audit = Array.isArray(previous.audit) ? previous.audit.slice(-499) : [];
audit.push({
  at: new Date().toISOString(),
  by: 'local-maintenance',
  action: 'administrator_reset',
  detail: `Existing administrator records cleared; backup: ${path.basename(backup)}`
});

await fs.writeFile(ADMINS, JSON.stringify({ admins: [], audit }, null, 2), { mode: 0o600 });

const bytes = crypto.randomBytes(32);
const setupKey = 'KRCS-' + bytes.toString('base64url');
const envPath = path.resolve(HERE, '..', '.env');
let env = '';
try {
  env = await fs.readFile(envPath, 'utf8');
} catch {}
const lines = env.split(/\r?\n/).filter((line) => !/^\s*KRCS_SETUP_KEY\s*=/.test(line));
lines.push(`KRCS_SETUP_KEY=${setupKey}`);
await fs.writeFile(envPath, lines.join('\n').trimEnd() + '\n', { mode: 0o600 });

console.log('Administrator reset completed.');
console.log(`Backup: ${backup}`);
console.log(`Setup key: ${setupKey}`);
console.log('The setup key is stored in .env and must be removed after setup.');
