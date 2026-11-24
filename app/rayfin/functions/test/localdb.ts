// A throwaway copy of the configdb on a local SQL Server (Docker), for the query tests.
// SQL Server 2022 is not Fabric SQL database: a green run here is no proof for Fabric.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sql from 'mssql';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const CONFIG_DB = join(REPO, 'src', 'Config_Database');
const DATABASE = 'fmd_app_test';

function sqlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'bin' || name === 'obj' ? [] : sqlFiles(path);
    return name.endsWith('.sql') ? [path] : [];
  });
}

const batches = (text: string): string[] =>
  text.replace(/^﻿/, '').split(/^\s*GO\s*$/im).map((b) => b.trim()).filter(Boolean);

function config(database: string): sql.config {
  const password = process.env.FMD_TEST_SQL_PASSWORD;
  if (!password) throw new Error('FMD_TEST_SQL_PASSWORD is not set: start SQL Server in Docker first, see app/README.md (Testen).');
  return {
    server: process.env.FMD_TEST_SQL_SERVER ?? 'localhost',
    port: Number(process.env.FMD_TEST_SQL_PORT ?? 1433),
    user: 'sa',
    password,
    database,
    options: { encrypt: false, trustServerCertificate: true },
  };
}

export async function runBatches(pool: sql.ConnectionPool, text: string): Promise<void> {
  for (const batch of batches(text)) await pool.request().batch(batch);
}

// Recreates the database, loads every object of src/Config_Database in rounds (a file whose dependencies do not
// exist yet is tried again in the next round) and runs test/seed.sql.
export async function freshDb(): Promise<sql.ConnectionPool> {
  const master = await new sql.ConnectionPool(config('master')).connect();
  try {
    await master.request().batch(
      `IF DB_ID('${DATABASE}') IS NOT NULL BEGIN ALTER DATABASE [${DATABASE}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${DATABASE}]; END; CREATE DATABASE [${DATABASE}];`,
    );
  } finally {
    await master.close();
  }
  const pool = await new sql.ConnectionPool(config(DATABASE)).connect();
  for (const schema of ['integration', 'execution', 'logging']) await pool.request().batch(`EXEC('CREATE SCHEMA [${schema}]')`);

  let pending = sqlFiles(CONFIG_DB);
  for (;;) {
    const failed: string[] = [];
    for (const file of pending) {
      try {
        await runBatches(pool, readFileSync(file, 'utf8'));
      } catch {
        failed.push(file);
      }
    }
    if (failed.length === 0 || failed.length === pending.length) break;
    pending = failed;
  }
  await runBatches(pool, readFileSync(fileURLToPath(new URL('./seed.sql', import.meta.url)), 'utf8'));
  return pool;
}
