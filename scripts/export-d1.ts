import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

async function main() {
const tmpDb = path.join(os.tmpdir(), `shastholink-export-${Date.now()}.sqlite`);
process.env.SQLITE_PATH = tmpDb;
process.env.NO_LISTEN = 'true';

const { seedIfEmpty } = await import('../apps/api/src/db/seed.js');
seedIfEmpty();

function pbkdf2Hash(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.pbkdf2Sync(password, salt, 50000, 32, 'sha256');
  return `pbkdf2:${salt.toString('hex')}:${derived.toString('hex')}`;
}

const db = new DatabaseSync(tmpDb);

// Convert demo/admin password hashes to Workers-friendly PBKDF2
const demoHash = pbkdf2Hash('Demo@1234');
const adminHash = pbkdf2Hash('Admin@1234');
const users = db.prepare('SELECT id, role_code FROM users').all() as { id: string; role_code: string }[];
const upd = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?');
for (const u of users) {
  upd.run(u.role_code.includes('ADMIN') ? adminHash : demoHash, u.id);
}

// Export schema DDL (skip sqlite_sequence)
const tables = db
  .prepare(`SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid`)
  .all() as { name: string; sql: string }[];
const indexes = db
  .prepare(`SELECT name, sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL AND name NOT LIKE 'sqlite_%'`)
  .all() as { name: string; sql: string }[];

const ddlLines = [
  'PRAGMA foreign_keys = OFF;',
  ...tables.map((t) => `${t.sql};`),
  ...indexes.map((i) => `${i.sql};`),
];

const esc = (v: any): string => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? '1' : '0';
  return `'${String(v).replace(/'/g, "''")}'`;
};

const seedLines: string[] = ['PRAGMA foreign_keys = OFF;'];
for (const t of tables) {
  const rows = db.prepare(`SELECT * FROM "${t.name}"`).all() as Record<string, any>[];
  for (const r of rows) {
    const cols = Object.keys(r);
    const vals = cols.map((c) => esc(r[c]));
    seedLines.push(`INSERT OR IGNORE INTO "${t.name}" (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${vals.join(',')});`);
  }
}

const outDir = path.resolve('database');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'd1_schema.sql'), ddlLines.join('\n\n') + '\n', 'utf8');
fs.writeFileSync(path.join(outDir, 'd1_seed.sql'), seedLines.join('\n') + '\n', 'utf8');

console.log(`Exported ${tables.length} tables, ${indexes.length} indexes, ${seedLines.length - 1} INSERT statements.`);
db.close();
for (const ext of ['', '-wal', '-shm']) {
  try { fs.unlinkSync(`${tmpDb}${ext}`); } catch {}
}
}
main().catch((e) => { console.error(e); process.exit(1); });
