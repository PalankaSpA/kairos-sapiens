// Los contadores que protegen plata: cuántas llamadas al modelo van hoy, cuántas liberó el
// tarrito, los regalos del día y los pagos ya sumados.
//
// Van en D1 (binding MURO, tabla `cupos`) y no en KV (26-12-2026). KV guarda lo leído hasta 60
// segundos y acepta una sola escritura por segundo en cada clave: con muchos pedidos juntos el
// contador casi no subía y el tope no frenaba. D1 suma en un solo paso, así que el tope es exacto.
//
// Solo hay números por día: nada de la persona.

const TABLAS = [
  `CREATE TABLE IF NOT EXISTS cupos (clave TEXT PRIMARY KEY, dia TEXT NOT NULL, n INTEGER NOT NULL)`,
  // El total de cada mes y la huella de cada pago sumado (donar.js).
  `CREATE TABLE IF NOT EXISTS donaciones_mes (mes TEXT PRIMARY KEY, total INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS donaciones_pagos (huella TEXT PRIMARY KEY)`,
];
const preparadas = new WeakSet();
export async function baseCupos(env) {
  if (!preparadas.has(env.MURO)) {
    await env.MURO.batch(TABLAS.map((t) => env.MURO.prepare(t)));
    preparadas.add(env.MURO);
  }
  return env.MURO;
}

export const claveExtra = (dia) => `extra:${dia}`;

/**
 * Suma uno a `nombre:dia` si no llegó al tope (más lo que liberaron las donaciones, si `conExtra`).
 * Devuelve true si había cupo. Si la base falla, lanza: quien llama decide no gastar.
 */
export async function reservarCupo(env, nombre, dia, tope, conExtra = false) {
  const db = await baseCupos(env);
  const limite = conExtra ? "? + coalesce((SELECT n FROM cupos WHERE clave = ?), 0)" : "?";
  const args = conExtra ? [Math.max(0, tope), claveExtra(dia)] : [Math.max(0, tope)];
  const fila = await db
    .prepare(`INSERT INTO cupos (clave, dia, n) SELECT ?, ?, 1 WHERE ${limite} > 0
      ON CONFLICT (clave) DO UPDATE SET n = n + 1 WHERE n < ${limite} RETURNING n`)
    .bind(`${nombre}:${dia}`, dia, ...args, ...args)
    .first();
  return fila !== null;
}

/** El número guardado en `nombre:dia`, o 0. */
export async function leerCupo(env, nombre, dia) {
  const db = await baseCupos(env);
  return (await db.prepare("SELECT n FROM cupos WHERE clave = ?").bind(`${nombre}:${dia}`).first())?.n ?? 0;
}

/** Borra los contadores de hace más de 7 días. Con el cron de la mañana. */
export async function limpiarCupos(env, hoy) {
  const db = await baseCupos(env);
  const limite = new Date(Date.parse(`${hoy}T12:00:00Z`) - 7 * 86400000).toISOString().slice(0, 10);
  await db.prepare("DELETE FROM cupos WHERE dia < ?").bind(limite).run();
}
