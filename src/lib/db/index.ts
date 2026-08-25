import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "fs";
import path from "path";
import { seed } from "./seed";

/**
 * Conexión a la base de datos.
 *
 * Fase MVP: SQLite embebido vía node:sqlite (DatabaseSync, nativo desde
 * Node 22/24 — cero dependencias nuevas). Datos en ./.data/red-medicos.
 *
 * Futuro: migración a Laravel + Postgres gestionado (Neon/Supabase/RDS),
 * ver docs/plan-backend-laravel/ — mismo esquema y lógica de negocio,
 * sólo cambia el motor de almacenamiento.
 *
 * Se guarda en globalThis para sobrevivir el hot-reload de Next.js en dev.
 */
type Store = { db: DatabaseSync | null; ready: Promise<DatabaseSync> | null };
const g = globalThis as unknown as { __rmdb?: Store };
if (!g.__rmdb) g.__rmdb = { db: null, ready: null };

function init(): DatabaseSync {
  const dataDir = path.join(process.cwd(), ".data", "red-medicos");
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "red-medicos.sqlite"));
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA journal_mode = WAL");
  const schema = readFileSync(
    path.join(process.cwd(), "src", "lib", "db", "schema.sql"),
    "utf8",
  );
  db.exec(schema);
  seed(db);
  return db;
}

export async function getDb(): Promise<DatabaseSync> {
  const store = g.__rmdb!;
  if (store.db) return store.db;
  if (!store.ready)
    store.ready = Promise.resolve()
      .then(() => init())
      .then((db) => (store.db = db))
      .catch((e) => {
        store.ready = null; // permite reintentar si la init falló
        throw e;
      });
  return store.ready;
}

/**
 * Traduce placeholders estilo Postgres ($1, $2, ...) a `?` posicionales de
 * node:sqlite, resolviendo cada ocurrencia contra `params` por índice — así
 * un mismo $N puede repetirse (p.ej. en `ON CONFLICT DO UPDATE`) sin
 * necesidad de que aparezca en orden ascendente ni una sola vez.
 */
function translate(sql: string, params: unknown[]): { sql: string; params: unknown[] } {
  const out: unknown[] = [];
  const newSql = sql.replace(/\$(\d+)/g, (_, n: string) => {
    out.push(params[Number(n) - 1]);
    return "?";
  });
  return { sql: newSql, params: out };
}

const RETURNS_ROWS = /^\s*select|\breturning\b/i;

/** query helper: filas tipadas */
export async function q<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const db = await getDb();
  const { sql: translated, params: boundParams } = translate(sql, params);
  const stmt = db.prepare(translated);
  if (RETURNS_ROWS.test(translated)) {
    return stmt.all(...(boundParams as never[])) as T[];
  }
  stmt.run(...(boundParams as never[]));
  return [];
}

/** primera fila o null */
export async function one<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await q<T>(sql, params);
  return rows[0] ?? null;
}

/** código legible de solicitud: RM-XXXX */
export function shortCode(): string {
  const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 4; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return `RM-${s}`;
}
