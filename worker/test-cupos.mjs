// Pruebas de los topes con pedidos simultáneos: node worker/test-cupos.mjs
import assert from "node:assert/strict";
import worker, { hoyEnChile, recortarConversacion, reservarLlamada } from "./index.js";
import { limpiarSugerencias } from "./contadores.js";
import { leerCupo, limpiarCupos, reservarCupo } from "./cupos.js";
import { contarPago, estadoDonaciones, llamadasLiberadas } from "./donar.js";
import { d1 } from "./d1-de-prueba.mjs";

const SITIO = "https://kairos.palanka.cl";
const DIA = "2026-12-26";

// Un KV como el de Cloudflare: lo leído queda en caché y casi todas las escrituras juntas fallan.
const kvReal = (datos = {}) => {
  const m = new Map(Object.entries(datos));
  let escrituras = 0;
  return {
    m,
    get: async (k) => m.get(k) ?? null,
    put: async (k, v) => { if (escrituras++ > 0) throw new Error("429"); m.set(k, v); },
    delete: async (k) => void m.delete(k),
  };
};
const limitador = (tope) => {
  const n = new Map();
  return { n, limit: async ({ key }) => { n.set(key, (n.get(key) || 0) + 1); return { success: n.get(key) <= tope }; } };
};
let llamadas = 0;
const env = (extra = {}) => ({
  ORIGENES_PERMITIDOS: SITIO, TOPE_DIARIO: "5", CONTADORES: kvReal(), MURO: d1(),
  AI: { run: async () => (llamadas++, { response: "hola" }) }, ...extra,
});
const pedir = (e, ruta, cuerpo, { ip = "1.1.1.1", ...cabeceras } = {}) =>
  worker.fetch(new Request(`https://w${ruta}`, {
    method: "POST", headers: { Origin: SITIO, "Content-Type": "application/json", ...(ip && { "CF-Connecting-IP": ip }), ...cabeceras },
    body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
  }), e);
const chat = { system: "s", messages: [{ role: "user", content: "hola" }] };

// 50 pedidos a la vez con tope 5: pasan 5 y el modelo se llama 5 veces
{
  const e = env();
  const estados = (await Promise.all(Array.from({ length: 50 }, () => pedir(e, "/", chat)))).map((r) => r.status);
  assert.equal(estados.filter((s) => s === 200).length, 5);
  assert.equal(estados.filter((s) => s === 429).length, 45);
  assert.equal(llamadas, 5);
  assert.equal(await leerCupo(e, "llamadas", hoyEnChile()), 5);
}

// Si la base falla, no se gasta: Kairos duerme
{
  llamadas = 0;
  const e = env({ MURO: { prepare: () => { throw new Error("caída"); }, batch: async () => { throw new Error("caída"); } } });
  const r = await pedir(e, "/", chat);
  assert.deepEqual([r.status, await r.json(), llamadas], [503, { error: "kairos-dormido" }, 0]);
}

// Tope 0, y tope 0 con llamadas liberadas por el tarrito
{
  const e = env({ TOPE_DIARIO: "0" });
  assert.equal(await reservarLlamada(e), false);
  await e.MURO.prepare("INSERT INTO cupos (clave, dia, n) VALUES (?, ?, 1)").bind(`extra:${hoyEnChile()}`, hoyEnChile()).run();
  assert.equal(await reservarLlamada(e), true);
  assert.equal(await reservarLlamada(e), false);
  assert.equal(await reservarCupo(e, "otro", DIA, -3), false);
  await limpiarCupos(e, "2027-06-01");
  assert.equal(await leerCupo(e, "llamadas", hoyEnChile()), 0);
}

// Límite por conexión: otra conexión no paga por la primera, y sin IP (otro Worker nuestro) no hay límite
{
  const e = env({ TOPE_DIARIO: "100", CHAT_LIMITE: limitador(2), PEDIDOS_LIMITE: limitador(3), MURO_LIMITE: limitador(1), DIARIO_CLAVE: "clave-larga-123" });
  const estado = async (...a) => (await pedir(e, ...a)).status;
  assert.deepEqual([await estado("/", chat), await estado("/", chat), await estado("/", chat), await estado("/", chat)], [200, 200, 503, 429]);
  assert.equal(await estado("/", chat, { ip: "2.2.2.2" }), 200);
  for (let i = 0; i < 6; i++) assert.equal(await estado("/contadores", {}, { ip: null }), 200);
  // Adivinar la clave: al cuarto intento ni la buena pasa
  for (let i = 0; i < 3; i++) assert.equal(await estado("/diario/admin", { clave: `mala-${i}`, accion: "ver" }), 401);
  assert.equal(await estado("/diario/admin", { clave: "clave-larga-123", accion: "ver" }), 429);
  // Las sugerencias no se pueden llenar de basura de una
  assert.deepEqual([await estado("/contadores/tema", { tema: "agua en Petorca" }), await estado("/contadores/tema", { tema: "spam" })], [200, 429]);
  assert.equal(await estado("/muro", {}), 400);
}

// Pedidos gigantes: se cortan, digan o no cuánto pesan
{
  const e = env();
  assert.equal((await pedir(e, "/contadores", JSON.stringify({ x: "a".repeat(300_000) }))).status, 413);
  assert.equal((await pedir(e, "/contadores", "{")).status, 400);
  assert.equal((await pedir(e, "/", { ...chat, x: "ñ".repeat(1_400_000) })).status, 413);
}

// Una conversación larguísima se recorta por lo más viejo y sigue partiendo por la persona
{
  const m = (role, n, letra) => ({ role, content: letra.repeat(n) });
  const larga = [m("user", 4000, "a"), m("assistant", 4000, "b"), m("user", 4000, "c"), m("assistant", 4000, "d"), m("user", 4000, "e")];
  assert.deepEqual(recortarConversacion(larga, 13000).map((x) => x.content[0]), ["c", "d", "e"]);
  assert.deepEqual(recortarConversacion(larga, 9000).map((x) => x.content[0]), ["e"]);
  assert.equal(recortarConversacion(larga).length, 5);
  assert.deepEqual(recortarConversacion(larga, 10).map((x) => x.content[0]), ["e"]);
}

// El mismo pago avisado varias veces a la vez suma una sola, y dos pagos juntos suman los dos
{
  const e = env({ MP_ACCESS_TOKEN: "t", DIARIO_CLAVE: "clave-larga-123", CONTADORES: kvReal({ "donaciones:2026-12": "2000" }) });
  const mp = async () => new Response(JSON.stringify({ status: "processed", currency: "CLP", total_amount: "1000", total_paid_amount: "1000", external_reference: "kairos-tarrito:x" }));
  assert.equal((await estadoDonaciones(e, DIA)).total, 2000); // lo que ya había en KV no se pierde
  const r = await Promise.all(["ORD1", "ORD1", "ORD1", "ORD2"].map((o) => contarPago(e, o, undefined, DIA, mp)));
  assert.ok(r.every((x) => x.estado === 200));
  assert.equal((await estadoDonaciones(e, DIA)).total, 4000);
  assert.equal(await leerCupo(e, "extra", DIA), 2 * llamadasLiberadas(1000));
  assert.equal((await estadoDonaciones(e, "2027-01-01")).total, 0);
}

// Las sugerencias se borran a los 90 días aunque sigan llegando otras
{
  const e = env({ CONTADORES: kvReal({ "contador:sugerencias": JSON.stringify([{ tipo: "tema", texto: "nueva", dia: "2026-12-20" }, { tipo: "tema", texto: "vieja", dia: "2026-09-01" }]) }) });
  await limpiarSugerencias(e, DIA);
  assert.deepEqual(JSON.parse(e.CONTADORES.m.get("contador:sugerencias")).map((s) => s.texto), ["nueva"]);
}
console.log("ok: todas las pruebas de los cupos pasan");
