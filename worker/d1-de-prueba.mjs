// D1 de mentira para las pruebas: la misma interfaz, sobre el SQLite de Node (22.5+).
import { DatabaseSync } from "node:sqlite";

export function d1() {
  const db = new DatabaseSync(":memory:");
  const preparar = (sql, args = []) => ({
    bind: (...a) => preparar(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => void db.prepare(sql).run(...args),
  });
  return { db, prepare: (sql) => preparar(sql), batch: async (lista) => { for (const p of lista) await p.run(); } };
}
