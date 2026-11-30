const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

async function main() {
  if (process.env.VIDYASARTHI_ALLOW_DESKTOP_MIGRATION !== 'true') throw new Error('Explicit approval is required for the desktop production migration.');
  if (!/^postgres(?:ql)?:\/\//.test(process.env.DATABASE_URL || '')) throw new Error('This migration preflight requires the production PostgreSQL datasource.');
  const target = '20261127120000_profile_timezone';
  const root = path.resolve('prisma/postgres/migrations');
  const expected = 'ALTER TABLE "Profile" ADD COLUMN "timeZone" TEXT NOT NULL DEFAULT \'UTC\';';
  if (readFileSync(path.join(root, target, 'migration.sql'), 'utf8').trim() !== expected) throw new Error('The approved timezone migration has changed. Stop for review.');
  const names = readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient();
  try {
    const records = await db.$queryRaw`SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations"`;
    if (records.some(row => row.finished_at === null && row.rolled_back_at === null)) throw new Error('An unfinished migration exists. No migration will be applied.');
    const applied = new Set(records.filter(row => row.finished_at !== null && row.rolled_back_at === null).map(row => row.migration_name));
    const pending = names.filter(name => !applied.has(name));
    if (pending.some(name => name !== target)) throw new Error(`Unexpected pending migrations: ${pending.filter(name => name !== target).join(', ')}. No migration will be applied.`);
    console.log(pending.length ? `Preflight passed: only ${target} is pending.` : 'Preflight passed: the timezone migration is already applied.');
  } finally { await db.$disconnect(); }
  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy', '--schema', 'prisma/postgres/schema.prisma'], { stdio: 'inherit' });
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
