// Pruebas del Instagram de los michis, con Meta simulada: node worker/test-michis.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import worker from "./index.js";
import { leerPermiso } from "./instagram.js";
import { CRONS_MICHIS, estadoMichis, probarMichis, publicarMichis, tocaMichis } from "./michis.js";
import { CALENDARIO, TEXTOS } from "./michis-calendario.js";
import { d1 } from "./d1-de-prueba.mjs";

const TOKEN = "EAA-de-los-michis";
const crearEnv = (extra = {}) => ({
  MURO: d1(), INSTAGRAM: "1", INSTAGRAM_CUENTA: "kairosmapocho", INSTAGRAM_ID: "11", INSTAGRAM_TOKEN: "EAA-de-kairos",
  MICHI_INSTAGRAM: "1", MICHI_INSTAGRAM_CUENTA: "losmichis", MICHI_INSTAGRAM_TOKEN: TOKEN,
  ORIGENES_PERMITIDOS: "https://kairos.palanka.cl", DIARIO_CLAVE: "clave-larga-123",
  CONTADORES: { get: async () => null, put: async () => {}, delete: async () => {} }, ...extra,
});
const calendario = [{ fecha: "2027-01-01", tipo: "reel", pieza: "uno" }, { fecha: "2027-01-02", tipo: "carrusel", pieza: "uno" }];
const op = { esperar: async () => {}, calendario, textos: { uno: "Miau" } };

let meta;
const nuevaMeta = (o = {}) => {
  meta = { publicados: [], pedidos: [], cuentas: [{ id: "11", username: "kairosmapocho" }, { id: "22", username: "losmichis" }], ficha: { reel: true, laminas: ["una", "dos"] }, ...o };
  globalThis.fetch = async (url, q = {}) => {
    const u = new URL(url);
    if (u.hostname === "github.com") {
      if (u.pathname.endsWith(".json")) return meta.ficha ? Response.json(meta.ficha) : new Response(null, { status: 404 });
      return new Response("archivo", { headers: { "Content-Type": "application/octet-stream" } });
    }
    assert.equal(u.hostname, "graph.facebook.com");
    assert.equal(q.headers.Authorization, `Bearer ${TOKEN}`);
    const ruta = u.pathname.replace("/v26.0", "");
    const cuerpo = q.body ? JSON.parse(q.body) : null;
    meta.pedidos.push({ ruta, cuerpo });
    // A los permisos "de usuario del sistema" Meta no les responde esto.
    if (ruta === "/debug_token") return Response.json({ error: { message: "(#100)" } }, { status: 400 });
    if (ruta === "/me/assigned_instagram_accounts") return Response.json({ data: meta.cuentas });
    const cuenta = meta.cuentas.find((c) => ruta === `/${c.id}`);
    if (cuenta) return Response.json(cuenta);
    if (ruta === "/22/media" && !cuerpo) return Response.json({ data: meta.subidos || [] });
    if (ruta === "/22/media") return Response.json({ id: cuerpo.is_carousel_item ? "hijo" : "listo" });
    if (ruta === "/listo") return Response.json({ status_code: "FINISHED" });
    if (ruta === "/22/media_publish") { meta.publicados.push(cuerpo.creation_id); return Response.json({ id: "post" }); }
    throw new Error(`ruta inesperada ${ruta}`);
  };
};

// Un reel y un carrusel, cada uno su día y una sola vez, siempre en la cuenta de los michis
{
  nuevaMeta();
  const env = crearEnv();
  const dos = await Promise.all([1, 2].map(() => publicarMichis(env, "2027-01-01", 18, op)));
  assert.deepEqual(dos.map((x) => x.estado).sort(), ["publicado", "ya-tomado"]);
  const reel = meta.pedidos.find((p) => p.cuerpo?.media_type === "REELS").cuerpo;
  assert.deepEqual([reel.video_url, reel.caption, reel.is_ai_generated], ["https://kairos-proxy.rojasgpaulina.workers.dev/instagram/michis/uno.mp4", "Miau", true]);
  assert.equal((await publicarMichis(env, "2027-01-02", 18, op)).estado, "publicado");
  const hijos = meta.pedidos.filter((p) => p.cuerpo?.is_carousel_item).map((p) => p.cuerpo);
  assert.deepEqual(hijos.map((h) => [h.image_url.split("/michis/")[1], h.alt_text]), [["uno-1.jpg", "una"], ["uno-2.jpg", "dos"]]);
  assert.equal(meta.publicados.length, 2);
  assert.equal((await publicarMichis(env, "2027-01-03", 18, op)).estado, "nada-hoy");

  // El permiso y el registro de Kairos no se tocan
  const { results } = await env.MURO.prepare("SELECT name FROM sqlite_master WHERE name = 'instagram_dias'").all();
  assert.equal(results.length, 0);
  assert.equal((await leerPermiso(env)).token, "EAA-de-kairos");
  const estado = await estadoMichis(env, "2027-01-01");
  assert.equal(estado.dias.length, 2);
  assert.ok(!JSON.stringify(estado).includes("EAA-"));
}

// Si algo no calza, no se publica: apagado, sin usuario, la cuenta de Kairos, otra cuenta, sin permiso o sin archivo
{
  for (const [extra, estado] of [[{ MICHI_INSTAGRAM: "0" }, "apagado"], [{ MICHI_INSTAGRAM_CUENTA: "" }, "sin-cuenta"], [{ MICHI_INSTAGRAM_CUENTA: "kairosmapocho" }, "sin-cuenta"], [{ MICHI_INSTAGRAM_TOKEN: "" }, "sin-permiso"]]) {
    nuevaMeta();
    assert.equal((await publicarMichis(crearEnv(extra), "2027-01-01", 18, op)).estado, estado);
    assert.equal(meta.pedidos.length, 0);
  }
  nuevaMeta({ ficha: null });
  assert.equal((await publicarMichis(crearEnv(), "2027-01-01", 18, op)).estado, "sin-archivo");
  nuevaMeta({ cuentas: [{ id: "11", username: "kairosmapocho" }] });
  const r = await publicarMichis(crearEnv(), "2027-01-01", 18, op);
  assert.equal(r.estado, "fallo");
  assert.match(r.detalle, /@kairosmapocho y no de @losmichis/);
  assert.equal(meta.publicados.length, 0);
}

// Lo que Pau subió a mano con ese texto no se repite
{
  nuevaMeta({ subidos: [{ caption: "Otra cosa", media_type: "VIDEO" }, { caption: "Miau, y algo más", media_type: "VIDEO" }, {}] });
  assert.equal((await publicarMichis(crearEnv(), "2027-01-01", 18, op)).estado, "ya-subido");
  assert.equal(meta.publicados.length, 0);
  assert.equal((await publicarMichis(crearEnv(), "2027-01-02", 18, op)).estado, "publicado"); // el carrusel del mismo tema sí sale
}

// Probar la conexión no publica, y la página de Pau pide la clave
{
  nuevaMeta();
  const env = crearEnv({ MICHI_INSTAGRAM: "0" });
  assert.equal((await probarMichis(env)).estado, "conexion-ok");
  const pedir = (cuerpo) => worker.fetch(new Request("https://w/diario/admin", { method: "POST", headers: { Origin: "https://kairos.palanka.cl", "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) }), env);
  assert.equal((await pedir({ clave: "mala", accion: "michis" })).status, 401);
  const d = await (await pedir({ clave: "clave-larga-123", accion: "michis-conexion" })).json();
  assert.deepEqual([d.resultado.estado, d.conectado, d.modo, d.cuenta], ["conexion-ok", true, "0", "losmichis"]);
  assert.ok(!meta.pedidos.some((p) => p.cuerpo));
  // Lo que se ve sin clave: solo si sirve y qué salió, nunca el motivo ni el permiso
  meta.cuentas = [{ id: "11", username: "otra-cuenta" }];
  const abierto = await (await worker.fetch(new Request("https://w/instagram/michis/estado"), env)).text();
  assert.equal(abierto, '{"conexion":"conexion-mala","dias":[]}');
  // Meta baja los archivos sin Origin
  for (const [ruta, tipo] of [["signo-aries.mp4", "video/mp4"], ["signo-aries-1.jpg", "image/jpeg"]]) assert.equal((await worker.fetch(new Request(`https://w/instagram/michis/${ruta}`), env)).headers.get("Content-Type"), tipo);
  assert.equal((await worker.fetch(new Request("https://w/instagram/michis/x.json"), env)).status, 404);
}

// A las 18:10 en Chile, en verano y en invierno, y nunca en los horarios de Kairos
{
  const wrangler = readFileSync(new URL("./wrangler.jsonc", import.meta.url), "utf8");
  assert.ok(wrangler.includes(`"${CRONS_MICHIS[0]}"`));
  for (const [cuando, sale] of [["2027-01-05T21:10:00Z", 1], ["2027-01-05T22:10:00Z", 0], ["2027-07-05T21:10:00Z", 0], ["2027-07-05T22:10:00Z", 1]]) {
    const tareas = [];
    await worker.scheduled({ cron: CRONS_MICHIS[0], scheduledTime: Date.parse(cuando) }, crearEnv({ MICHI_INSTAGRAM: "0" }), { waitUntil: (p) => tareas.push(p) });
    assert.equal(tareas.length, sale, cuando);
  }
  // Con hora propia, sale a esa hora y no a la de siempre
  assert.equal(tocaMichis("2026-12-30", 12)?.pieza, "presentacion");
  assert.equal(tocaMichis("2026-12-30", 18), undefined);
  assert.deepEqual([9, 18].map((h) => tocaMichis("2026-12-31", h)?.pieza), ["rituales-signos", "rituales-ano-nuevo"]);
}

// El calendario de verdad: una cosa a la vez, en orden, con su guion, su texto y a lo más 10 imágenes
{
  const fechas = CALENDARIO.map((c) => `${c.fecha} ${String(c.hora ?? 18).padStart(2, "0")}`);
  assert.deepEqual(fechas, [...new Set(fechas)].sort());
  for (const c of CALENDARIO) {
    const ruta = new URL(`../scripts/noticiero/piezas/${c.pieza}.json`, import.meta.url);
    assert.ok(existsSync(ruta), c.pieza);
    const guion = JSON.parse(readFileSync(ruta, "utf8"));
    if (c.tipo === "reel") assert.ok(guion.tomas?.length, c.pieza);
    else assert.ok(c.tipo === "carrusel" && guion.laminas.length + 3 <= 10, c.pieza);
    const t = TEXTOS[c.pieza];
    assert.ok(t?.length > 50 && t.length < 2200 && !/@|https?:/.test(t) && (t.match(/#/g) || []).length <= 5, c.pieza);
  }
}
console.log("ok: todas las pruebas del Instagram de los michis pasan");
