// Pruebas del Worker sin Cloudflare: node worker/test.mjs
import assert from "node:assert/strict";
import worker, { validarPedido, reservarLlamada, hoyEnChile, generarCodigo, leerCodigo, CAFE } from "./index.js";

const kv = () => {
  const m = new Map();
  return { get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, v), m };
};
const env = (extra = {}) => ({
  ORIGENES_PERMITIDOS: "https://palankaspa.github.io",
  TOPE_DIARIO: "2",
  CONTADORES: kv(),
  AI: { run: async () => ({ choices: [{ message: { content: " hola humano " } }] }) },
  ...extra,
});
const pedir = (e, { origen = "https://palankaspa.github.io", cuerpo, metodo = "POST", ruta = "/" } = {}) =>
  worker.fetch(
    new Request(`https://kairos-proxy.example${ruta}`, {
      method: metodo,
      headers: { Origin: origen, "Content-Type": "application/json" },
      body: metodo === "POST" ? JSON.stringify(cuerpo ?? { system: "s", messages: [{ role: "user", content: "hola" }] }) : undefined,
    }),
    e,
  );

// Validación
assert.equal(validarPedido({ system: "s", messages: [{ role: "assistant", content: "x" }] }), null);
assert.equal(validarPedido({ system: "", messages: [{ role: "user", content: "x" }] }), null);
assert.equal(validarPedido({ system: "s", messages: [{ role: "system", content: "x" }] }), null);
assert.equal(validarPedido({ system: "x".repeat(20001), messages: [{ role: "user", content: "x" }] }), null);
assert.equal(validarPedido({ system: "s", messages: Array(17).fill({ role: "user", content: "x" }) }), null);
assert.ok(validarPedido({ system: "s", messages: [{ role: "user", content: "x" }] }));

// Fecha de Chile
assert.equal(hoyEnChile(new Date("2026-12-20T02:00:00Z")), "2026-12-19");

// Origen
let r = await pedir(env(), { origen: "https://malo.example" });
assert.equal(r.status, 403);
r = await pedir(env(), { origen: "" });
assert.equal(r.status, 403);

// Preflight
r = await pedir(env(), { metodo: "OPTIONS" });
assert.equal(r.status, 204);
assert.equal(r.headers.get("Access-Control-Allow-Origin"), "https://palankaspa.github.io");

// Respuesta normal
const e = env();
r = await pedir(e);
assert.equal(r.status, 200);
assert.deepEqual(await r.json(), { text: "hola humano" });

// Tope: 2 al día, la tercera se rechaza sin llamar al modelo
let llamadas = 0;
e.AI = { run: async () => (llamadas++, { response: "ok" }) };
r = await pedir(e);
assert.equal(r.status, 200);
r = await pedir(e);
assert.equal(r.status, 429);
assert.deepEqual(await r.json(), { error: "sin-cupo" });
assert.equal(llamadas, 1);

// Tope en 0 o sin definir: no deja pasar
assert.equal(await reservarLlamada({ TOPE_DIARIO: "0", CONTADORES: kv() }), false);

// Si el modelo falla: 503 y nada más
r = await pedir(env({ AI: { run: async () => { throw new Error("x"); } } }));
assert.equal(r.status, 503);

// Pedido roto
r = await pedir(env(), { cuerpo: { system: "s", messages: "no" } });
assert.equal(r.status, 400);

// ---------- Café y códigos (Pau, 21-12-2026) ----------
const MSG = { system: "s", messages: [{ role: "user", content: "hola" }] };
assert.match(generarCodigo(), /^KAIROS-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
assert.equal(leerCodigo(" kairos-abcd-2345 "), "KAIROS-ABCD-2345");
assert.equal(leerCodigo("MICHI-ABCD-2345"), null);

{
  const e = env({ TOPE_DIARIO: "0", TOPE_PAGADO_DIARIO: "10" });
  await e.CONTADORES.put("codigo:KAIROS-ABCD-2345", JSON.stringify({ conversaciones: 1 }));

  // Revisar un código
  let r = await pedir(e, { ruta: "/codigo", cuerpo: { codigo: "kairos-abcd-2345" } });
  assert.deepEqual(await r.json(), { codigo: "KAIROS-ABCD-2345", conversaciones: 1 });
  r = await pedir(e, { ruta: "/codigo", cuerpo: { codigo: "KAIROS-ZZZZ-ZZZZ" } });
  assert.equal(r.status, 404);

  // Sin cupo gratis, lo pagado igual conversa (tope aparte)
  r = await pedir(e);
  assert.equal(r.status, 429);
  r = await pedir(e, { cuerpo: { ...MSG, codigo: "KAIROS-ABCD-2345", nueva: true } });
  assert.equal(r.status, 200);
  const { pase, conversaciones } = await r.json();
  assert.equal(conversaciones, 0);
  assert.match(pase, /^[0-9a-f]{32}$/);

  // Sigue la misma conversación con el pase, sin gastar más
  r = await pedir(e, { cuerpo: { ...MSG, codigo: "KAIROS-ABCD-2345", pase } });
  assert.equal(r.status, 200);
  // Sin pase (o con uno inventado), no
  r = await pedir(e, { cuerpo: { ...MSG, codigo: "KAIROS-ABCD-2345", pase: "0".repeat(32) } });
  assert.equal(r.status, 403);
  // Una conversación nueva sin saldo: 402
  r = await pedir(e, { cuerpo: { ...MSG, codigo: "KAIROS-ABCD-2345", nueva: true } });
  assert.equal(r.status, 402);
}
{
  // Si el modelo falla, la conversación pagada no se cobra
  const e = env({ TOPE_PAGADO_DIARIO: "10", AI: { run: async () => { throw new Error("x"); } } });
  await e.CONTADORES.put("codigo:KAIROS-ABCD-2345", JSON.stringify({ conversaciones: 2 }));
  const r = await pedir(e, { cuerpo: { ...MSG, codigo: "KAIROS-ABCD-2345", nueva: true } });
  assert.equal(r.status, 503);
  assert.equal(JSON.parse(e.CONTADORES.m.get("codigo:KAIROS-ABCD-2345")).conversaciones, 2);
}
{
  // Café: sin token, apagado
  let r = await pedir(env(), { ruta: "/cafe", cuerpo: {} });
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { error: "cafe-apagado" });

  // Canje con Mercado Pago simulado
  const fetchReal = globalThis.fetch;
  const ref = "cafe:" + "a".repeat(32);
  let pago = { status: "approved", currency_id: "CLP", transaction_amount: CAFE.precio, external_reference: ref };
  globalThis.fetch = async () => new Response(JSON.stringify(pago), { status: 200 });
  const e = env({ MP_ACCESS_TOKEN: "x" });
  r = await pedir(e, { ruta: "/cafe/canje", cuerpo: { pago: "123", referencia: ref } });
  const canje = await r.json();
  assert.equal(r.status, 200);
  assert.equal(canje.conversaciones, CAFE.conversaciones);
  // Recargar devuelve el mismo código
  r = await pedir(e, { ruta: "/cafe/canje", cuerpo: { pago: "123", referencia: ref } });
  assert.deepEqual(await r.json(), canje);
  // Otra referencia, otro monto o pendiente: sin código
  r = await pedir(e, { ruta: "/cafe/canje", cuerpo: { pago: "124", referencia: "cafe:" + "b".repeat(32) } });
  assert.equal(r.status, 404);
  pago = { ...pago, transaction_amount: 1 };
  r = await pedir(e, { ruta: "/cafe/canje", cuerpo: { pago: "125", referencia: ref } });
  assert.equal(r.status, 404);
  pago = { ...pago, transaction_amount: CAFE.precio, status: "pending" };
  r = await pedir(e, { ruta: "/cafe/canje", cuerpo: { pago: "126", referencia: ref } });
  assert.equal(r.status, 409);
  globalThis.fetch = fetchReal;
}

// Sin console.log en el Worker
import { readFileSync } from "node:fs";
assert.ok(!/console\./.test(readFileSync(new URL("./index.js", import.meta.url), "utf8")));

console.log("ok: todas las pruebas del Worker pasan");
