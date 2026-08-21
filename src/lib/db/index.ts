import { PGlite } from "@electric-sql/pglite";
import { mkdirSync, readFileSync } from "fs";
import path from "path";
import { seed } from "./seed";

/**
 * Conexión a la base de datos.
 *
 * Desarrollo: PGlite (PostgreSQL 18 embebido, datos en ./.data/red-medicos).
 * Producción: apuntar DATABASE_URL a un Postgres gestionado (Neon/Supabase/RDS)
 * y sustituir esta capa por `pg` — el SQL es idéntico.
 *
 * Se guarda en globalThis para sobrevivir el hot-reload de Next.js en dev.
 */
type Store = { db: PGlite | null; ready: Promise<PGlite> | null };
const g = globalThis as unknown as { __rmdb?: Store };
if (!g.__rmdb) g.__rmdb = { db: null, ready: null };

async function init(): Promise<PGlite> {
  const dataDir = path.join(process.cwd(), ".data", "red-medicos");
  mkdirSync(dataDir, { recursive: true });
  const db = await PGlite.create(dataDir);
  const schema = readFileSync(
    path.join(process.cwd(), "src", "lib", "db", "schema.sql"),
    "utf8",
  );
  await db.exec(schema);
  await seed(db);
  return db;
}

export async function getDb(): Promise<PGlite> {
  const store = g.__rmdb!;
  if (store.db) return store.db;
  if (!store.ready)
    store.ready = init()
      .then((db) => (store.db = db))
      .catch((e) => {
        store.ready = null; // permite reintentar si la init falló
        throw e;
      });
  return store.ready;
}

/** query helper: filas tipadas */
export async function q<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const db = await getDb();
  const res = await db.query<T>(sql, params);
  return res.rows;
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
