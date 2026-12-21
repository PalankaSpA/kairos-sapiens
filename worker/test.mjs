// Pruebas del Worker sin Cloudflare: node worker/test.mjs
import assert from "node:assert/strict";
import worker, { validarPedido, reservarLlamada, hoyEnChile, validarEncuesta, crearRegalo } from "./index.js";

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
const pedir = (e, { origen = "https://palankaspa.github.io", cuerpo, metodo = "POST" } = {}) =>
  worker.fetch(
    new Request("https://kairos-proxy.example/", {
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

// Encuesta
assert.equal(validarEncuesta({ gusta: "  ", noGusta: "", quisiera: null }), null);
assert.equal(validarEncuesta({ gusta: "x".repeat(900) }).gusta.length, 500);
{
  const puntos = [];
  const michi = kv();
  const e2 = env({ TOPE_REGALOS_DIARIO: "1", MICHI_CODIGOS: michi, ENCUESTA: { writeDataPoint: (d) => puntos.push(d) } });
  const enc = (cuerpo) => worker.fetch(new Request("https://kairos-proxy.example/encuesta", {
    method: "POST", headers: { Origin: "https://palankaspa.github.io", "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo) }), e2);
  r = await enc({ gusta: "que opina", estado: "cafe" });
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.match(j.codigo, /^MICHI-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/);
  assert.equal(michi.m.get(`codigo:${j.codigo}`), JSON.stringify({ creditos: 1 }));
  assert.deepEqual(puntos[0].blobs, ["que opina", "", "", "cafe", ""]);
  assert.ok(validarEncuesta({ volver: "si" }));
  assert.equal(validarEncuesta({ volver: "quizas" }), null);
  // Tope de regalos: la segunda no trae código, pero se guarda igual
  r = await enc({ quisiera: "más modos" });
  assert.deepEqual(await r.json(), { ok: true, codigo: null });
  assert.equal(puntos.length, 2);
  // Vacía: 400 y sin regalo
  r = await enc({});
  assert.equal(r.status, 400);
  // La encuesta no gasta llamadas al modelo
  assert.equal(e2.CONTADORES.m.get(`llamadas:${hoyEnChile()}`), undefined);
}
assert.equal(await crearRegalo({ TOPE_REGALOS_DIARIO: "5", CONTADORES: kv() }), null);

// Sin console.log en el Worker
import { readFileSync } from "node:fs";
assert.ok(!/console\./.test(readFileSync(new URL("./index.js", import.meta.url), "utf8")));

console.log("ok: todas las pruebas del Worker pasan");
