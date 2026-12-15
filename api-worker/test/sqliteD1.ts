// Тестэд зориулсан D1-ийн орлуулагч: Node-ийн суурилагдсан `node:sqlite` (SQLite) дээр `D1Database` interface-ийг
// хэрэгжүүлнэ (D107). Ингэснээр migration, seed, SQL query-г жинхэнэ SQLite дээр, Cloudflare-гүйгээр шалгана.
// Нэмэлт dependency хэрэггүй — Node 24-д `node:sqlite` байдаг.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import type { D1Database, D1PreparedStatement, D1Result } from '../src/db/d1';

const API_DIR = join(import.meta.dirname, '..');

export interface TestDb extends D1Database {
  /** Гүйцэтгэсэн SQL statement-ийн тоо (query-ийн зардлыг хэмжихэд, D111) */
  queryCount: number;
  /** Шууд SQLite (тест дотор шалгахад) */
  raw: DatabaseSync;
}

/** Санах ойн шинэ өгөгдлийн сан: бүх migration, хүсвэл seed.sql-ийг ажиллуулна */
export function createTestDb(options: { seed?: boolean } = {}): TestDb {
  const raw = new DatabaseSync(':memory:');
  // D1 нь гадаад түлхүүрийг анхдагчаар шалгадаг
  raw.exec('PRAGMA foreign_keys = ON;');
  const migrationsDir = join(API_DIR, 'migrations');
  for (const file of readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()) {
    raw.exec(readFileSync(join(migrationsDir, file), 'utf8'));
  }
  if (options.seed !== false) raw.exec(readFileSync(join(API_DIR, 'seed.sql'), 'utf8'));

  const db: TestDb = {
    queryCount: 0,
    raw,
    prepare: (query) => createStatement(db, raw, query, []),
    batch: async (statements) => {
      const results: D1Result<never>[] = [];
      // D1-ийн batch нь нэг transaction — алдаа гарвал бүгд буцна
      raw.exec('BEGIN');
      try {
        for (const statement of statements) results.push(await statement.all<never>());
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
      return results;
    },
  };
  return db;
}

function createStatement(
  db: TestDb,
  raw: DatabaseSync,
  query: string,
  params: unknown[],
): D1PreparedStatement {
  const run = () => {
    db.queryCount += 1;
    return raw.prepare(query);
  };
  // D1 BLOB-ийг `ArrayBuffer`-аар авдаг; node:sqlite `Uint8Array` хүлээнэ (D112)
  const args = params.map((value) =>
    value instanceof ArrayBuffer ? new Uint8Array(value) : value,
  ) as SQLInputValue[];
  return {
    bind: (...values) => createStatement(db, raw, query, values),
    first: async <T>() => (run().get(...args) as T | undefined) ?? null,
    all: async <T>() => {
      const statement = run();
      // SELECT бус (INSERT/UPDATE/DELETE … RETURNING-гүй) бол мөр буцаахгүй
      if (statement.columns().length === 0) {
        const info = statement.run(...args);
        return {
          results: [] as T[],
          success: true,
          meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
        };
      }
      return { results: statement.all(...args) as T[], success: true, meta: {} };
    },
    run: async () => {
      const info = run().run(...args);
      return {
        results: [],
        success: true,
        meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
      };
    },
  };
}
