// Pruebas del carrusel de Instagram, con Meta y el navegador simulados: node worker/test-instagram.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { hoyEnChile } from "./index.js";
import { armarLaminas, armarMuestra, CRONS_BUENA, CRONS_INSTAGRAM, CRONS_PROGRAMADOS, CRONS_REEL, CRONS_REFLEXION, elegirNoticias, estadoInstagram, instagramDelDia, leerPermiso, probarConexion, publicarEnInstagram, publicarProgramado, publicarReel, renovarPermiso, textoDelPosteo, textoDelReel, textoDeReflexion, tocaReelDeReflexion } from "./instagram.js";
import { EDICIONES } from "./diario.js";
import { PROGRAMADOS } from "./programados.js";
import { d1 } from "./d1-de-prueba.mjs";

const DIA = "2026-12-27";
const TOKEN = "IGAA-secreto-de-prueba";
const noticia = (id, seccion = "chile", medio = "CIPER") => ({ id, seccion, medio, titular: `Titular ${id}`, quePaso: `Pasó ${id}.`, opina: `Opino ${id}.`, enlace: `https://x.cl/${id}` });
const EDICION = { fecha: DIA, edicion: "mediamanana", noticias: [noticia(1), noticia(2), noticia(3), noticia(4, "mundo"), noticia(5, "ciencia"), noticia(6, "chile", "r/chile (Reddit)"), noticia(7, "economia"), noticia(8, "cultura")] };
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 250]);

const crearEnv = (extra = {}, edicion = EDICION) => {
  const kv = new Map(edicion ? [["diario:publicado", JSON.stringify(edicion)]] : []);
  return {
    kv, MURO: d1(), INSTAGRAM: "1", INSTAGRAM_CUENTA: "kairosmapocho", INSTAGRAM_TOKEN: TOKEN,
    ORIGENES_PERMITIDOS: "https://kairos.palanka.cl", DIARIO_CLAVE: "clave-larga-123",
    CONTADORES: { get: async (k, t) => (t === "json" ? JSON.parse(kv.get(k) ?? "null") : kv.get(k) ?? null), put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) },
    fotos: [],
    BROWSER: { async quickAction(accion, op) { assert.equal(accion, "screenshot"); extra.fotos?.push(op); return new Response(JPEG); } },
    ...extra,
  };
};

// Una Meta de mentira. `falla(ruta, veces)` permite romper una llamada.
let meta;
const nuevaMeta = (op = {}) => {
  meta = { publicados: [], pedidos: [], estado: "FINISHED", usuario: "kairosmapocho", ...op };
  globalThis.fetch = async (url, o = {}) => {
    const u = new URL(url);
    assert.equal(u.hostname, meta.unificado ? "graph.facebook.com" : "graph.instagram.com");
    const ruta = u.pathname.replace("/v26.0", "");
    const cuerpo = o.body ? JSON.parse(o.body) : null;
    meta.pedidos.push({ ruta, cuerpo });
    const json = (d, status = 200) => new Response(JSON.stringify(d), { status });
    const rota = meta.falla?.(ruta, cuerpo);
    if (rota) return rota;
    if (ruta === "/refresh_access_token") return json({ access_token: "IG-renovado", expires_in: 5184000 });
    assert.equal(o.headers.Authorization, `Bearer ${meta.token || TOKEN}`);
    if (meta.unificado && ruta === "/debug_token") return json({ data: meta.unificado });
    if (meta.unificado && ruta === "/me/assigned_instagram_accounts") return json({ data: [] });
    if (meta.unificado && ruta === "/99") return json({ username: meta.usuario });
    if (ruta === "/me" && !meta.unificado) return json({ user_id: "99", username: meta.usuario });
    if (ruta === "/99/media") return json({ id: cuerpo.media_type === "CAROUSEL" ? "carrusel" : `hijo${meta.pedidos.length}` });
    if (ruta === "/carrusel") return json({ status_code: meta.estado });
    if (ruta === "/99/media_publish") { meta.publicados.push(cuerpo.creation_id); meta.estado = "PUBLISHED"; return json({ id: "post1" }); }
    throw new Error(`ruta inesperada ${ruta}`);
  };
};
const rapido = { esperar: async () => {} };
const error = (status, mensaje) => new Response(JSON.stringify({ error: { message: mensaje } }), { status });

// Qué entra: 5 noticias, a lo más 2 por sección, nada de Reddit, nada de otro día
{
  const e = elegirNoticias(EDICION, DIA);
  assert.deepEqual(e.map((n) => n.id), [1, 2, 4, 5, 7]);
  assert.equal(elegirNoticias(EDICION, "2026-12-28"), null);
  assert.equal(elegirNoticias(null, DIA), null);
  assert.equal(elegirNoticias({ fecha: DIA, noticias: [noticia(1), noticia(2, "mundo"), noticia(3, "chile", "r/chile (Reddit)")] }, DIA), null);
  const texto = textoDelPosteo([{ ...e[0], titular: "Lo dijo @alguien en #algo" }, ...e.slice(1)], DIA);
  assert.match(texto, /domingo,? 27 de diciembre/);
  assert.match(texto, /1\. Lo dijo alguien en algo \(CIPER\)/);
  assert.ok(texto.length < 2200 && !/https?:/.test(texto) && !texto.includes("@"));
  const largo = textoDelPosteo(Array.from({ length: 5 }, (_, i) => ({ ...noticia(i), titular: "a".repeat(140) })), DIA);
  assert.ok(largo.length < 2200);
}

// Las láminas: escapan el HTML y cada noticia dice su fuente
{
  const l = armarLaminas([{ ...noticia(1), titular: "<img src=x onerror=1>" }, noticia(2), noticia(3)], DIA);
  assert.equal(l.length, 5);
  assert.ok(!l.some((x) => x.html.includes("<img src=x")));
  assert.ok(l.slice(1, 4).every((x) => x.html.includes("Fuente: CIPER")));
  assert.match(l[4].html, /Soy una IA/);
}

// Publica una vez: 7 imágenes, un carrusel marcado como IA; la segunda vuelta no hace nada
{
  nuevaMeta();
  const fotos = [];
  const env = crearEnv({ fotos });
  assert.deepEqual(await instagramDelDia(env, DIA, rapido), { estado: "publicado", detalle: "post1" });
  const medios = meta.pedidos.filter((p) => p.ruta === "/99/media").map((p) => p.cuerpo);
  assert.equal(medios.length, 8);
  assert.equal(medios[0].image_url, `https://kairos-proxy.rojasgpaulina.workers.dev/instagram/${DIA}/1.jpg`);
  assert.ok(medios.slice(0, 7).every((m) => m.is_carousel_item && m.alt_text.length <= 900 && !("is_ai_generated" in m)));
  assert.equal(medios[7].is_ai_generated, true);
  assert.equal(medios[7].children.split(",").length, 7);
  assert.equal(fotos.length, 7);
  assert.equal(fotos[0].screenshotOptions.type, "jpeg");
  assert.deepEqual(await instagramDelDia(env, DIA, rapido), { estado: "ya-tomado" });
  assert.equal(meta.publicados.length, 1);

  // Meta baja la imagen sin Origin; lo que no existe da 404
  const r = await worker.fetch(new Request(`https://w/instagram/${DIA}/7.jpg`), env);
  assert.equal(r.headers.get("Content-Type"), "image/jpeg");
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), JPEG);
  for (const mala of [`/instagram/${DIA}/8.jpg`, "/instagram/x", "/instagram/2026-12-26/1.jpg"]) assert.equal((await worker.fetch(new Request(`https://w${mala}`), env)).status, 404);
}

// Dos corridas al mismo tiempo publican una sola vez
{
  nuevaMeta();
  const env = crearEnv();
  const r = await Promise.all([publicarEnInstagram(env, DIA, rapido), publicarEnInstagram(env, DIA, rapido)]);
  assert.deepEqual(r.map((x) => x.estado).sort(), ["publicado", "ya-tomado"]);
  assert.equal(meta.publicados.length, 1);
}

// Una falla pasajera se reintenta; dos seguidas quedan anotadas, sin el permiso, y se puede insistir
{
  let quedan = 1;
  nuevaMeta({ falla: (ruta) => (ruta === "/99/media" && quedan-- > 0 ? error(500, "uy") : null) });
  assert.equal((await publicarEnInstagram(crearEnv(), DIA, rapido)).estado, "publicado");

  nuevaMeta({ falla: (ruta) => (ruta === "/99/media" ? error(400, `token ${TOKEN} malo`) : null) });
  const env = crearEnv();
  const r = await publicarEnInstagram(env, DIA, rapido);
  assert.deepEqual(r, { estado: "fallo", detalle: "Meta respondió 400: token [permiso] malo" });
  assert.ok(!JSON.stringify(await estadoInstagram(env)).includes(TOKEN));
  nuevaMeta();
  assert.equal((await publicarEnInstagram(env, DIA, rapido)).estado, "publicado");
}

// Si el navegador devuelve algo que no es JPEG, no se publica
{
  nuevaMeta();
  const env = crearEnv({ BROWSER: { quickAction: async () => new Response('{"error":1}', { status: 429 }) } });
  assert.equal((await publicarEnInstagram(env, DIA, rapido)).estado, "fallo");
  assert.equal(meta.publicados.length, 0);
}

// Publicar da error pero sí salió: no se repite. Si Meta no aclara, queda dudoso y tampoco
{
  nuevaMeta({ falla: (ruta) => { if (ruta === "/99/media_publish") { meta.publicados.push("x"); meta.estado = "PUBLISHED"; return error(500, "corte"); } } });
  assert.equal((await publicarEnInstagram(crearEnv(), DIA, rapido)).estado, "publicado");
  assert.equal(meta.publicados.length, 1);

  let intentos = 0;
  nuevaMeta({ falla: (ruta) => { if (ruta === "/99/media_publish") { intentos++; return error(500, "corte"); } if (ruta === "/carrusel" && intentos) return error(500, "caída"); } });
  const env = crearEnv();
  assert.equal((await publicarEnInstagram(env, DIA, rapido)).estado, "dudoso");
  assert.equal((await publicarEnInstagram(env, DIA, rapido)).estado, "ya-tomado");
  assert.equal(intentos, 1);

  // No salió y Meta lo confirma: se repite una vez
  let rotas = 1;
  nuevaMeta({ falla: (ruta) => (ruta === "/99/media_publish" && rotas-- > 0 ? error(500, "corte") : null) });
  assert.equal((await publicarEnInstagram(crearEnv(), DIA, rapido)).estado, "publicado");
}

// El reel del domingo: solo con el video ya público, una vez, sin chocar con el carrusel del día
{
  const DOMINGO = "2027-01-03";
  const conReel = (op = {}) => {
    nuevaMeta(op);
    const deMeta = globalThis.fetch;
    globalThis.fetch = async (url, o) => {
      const u = new URL(url);
      if (u.hostname === "www.youtube.com") return new Response("{}", { status: op.privado ? 403 : 200 });
      if (u.hostname === "github.com") {
        if (!u.pathname.includes(`/instagram/reel-${DOMINGO}-especial.`) || op.sinReel) return new Response(null, { status: 404 });
        return u.pathname.endsWith(".json") ? Response.json({ fecha: DOMINGO, youtube: "0EbeXM_U2Gs", noticias: [{ titular: "Lo dijo @alguien.", medio: "CIPER" }] }) : new Response("video", { headers: { "Content-Type": "application/octet-stream" } });
      }
      return deMeta(url, o);
    };
  };
  const contenedor = (ruta, cuerpo) => (ruta === "/99/media" && cuerpo.media_type === "REELS" ? Response.json({ id: "carrusel" }) : null);
  const env = crearEnv({}, { ...EDICION, fecha: DOMINGO });
  conReel({ privado: true });
  assert.equal((await publicarReel(env, DOMINGO, "especial", rapido)).estado, "video-no-publico");
  conReel({ sinReel: true });
  assert.equal((await publicarReel(env, DOMINGO, "especial", rapido)).estado, "sin-reel");
  assert.equal(meta.pedidos.length, 0);
  assert.equal((await publicarReel(crearEnv({ INSTAGRAM: "prueba" }), DOMINGO, "especial", rapido)).estado, "apagado");
  conReel({ falla: contenedor });
  assert.equal((await publicarReel(env, DOMINGO, "especial", rapido)).estado, "publicado");
  const c = meta.pedidos.find((p) => p.cuerpo?.media_type === "REELS").cuerpo;
  assert.equal(c.video_url, `https://kairos-proxy.rojasgpaulina.workers.dev/instagram/${DOMINGO}/especial.mp4`);
  assert.ok(c.caption.includes("Lo dijo alguien.") && !/@|https?:/.test(c.caption) && c.is_ai_generated);
  assert.equal((await publicarReel(env, DOMINGO, "especial", rapido)).estado, "ya-tomado");
  meta.estado = "FINISHED";
  assert.equal((await publicarEnInstagram(env, DOMINGO, rapido)).estado, "publicado");
  assert.equal(meta.publicados.length, 2);

  const v = await worker.fetch(new Request(`https://w/instagram/${DOMINGO}/especial.mp4`), env);
  assert.deepEqual([v.status, v.headers.get("Content-Type"), await v.text()], [200, "video/mp4", "video"]);
  assert.equal((await worker.fetch(new Request("https://w/instagram/2027-01-10/especial.mp4"), env)).status, 404);

  // Qué toca y cuándo: domingo, el que invita; los otros días, el short de la noche
  const pedidoA = async (cron, cuando) => {
    conReel({ sinReel: true });
    const pedidos = [];
    const f = globalThis.fetch;
    globalThis.fetch = (url, o) => (pedidos.push(String(url).split("/reel-")[1]), f(url, o));
    const tareas = [];
    await worker.scheduled({ cron, scheduledTime: Date.parse(cuando) }, crearEnv(), { waitUntil: (p) => tareas.push(p) });
    await Promise.all(tareas);
    return pedidos;
  };
  const [DOM, TODAS] = CRONS_REEL;
  // La buena noticia: también los domingos, y recién desde las 17:00 en Chile
  assert.deepEqual(await pedidoA(CRONS_BUENA[0], "2027-01-03T20:15:00Z"), ["2027-01-03-buena.json"]);
  assert.deepEqual(await pedidoA(CRONS_BUENA[0], "2027-07-05T20:15:00Z"), []); // invierno: 16:15
  assert.deepEqual(await pedidoA(CRONS_BUENA[0], "2027-07-05T21:15:00Z"), ["2027-07-05-buena.json"]);
  assert.deepEqual(await pedidoA(DOM, "2027-01-03T23:15:00Z"), ["2027-01-03-especial.json"]);
  assert.deepEqual(await pedidoA(TODAS, "2027-01-04T00:45:00Z"), ["2027-01-03-especial.json"]);
  assert.deepEqual(await pedidoA(TODAS, "2027-01-05T00:45:00Z"), ["2027-01-04-noche.json"]);
  assert.deepEqual(await pedidoA(DOM, "2027-07-04T23:15:00Z"), []); // invierno: son las 19:15
  assert.deepEqual(await pedidoA(TODAS, "2027-07-06T00:45:00Z"), []); // 20:45: todavía no sale el short
  assert.deepEqual(await pedidoA(TODAS, "2027-07-06T01:45:00Z"), ["2027-07-05-noche.json"]);

  // El texto: el de la noche nombra cada fuente, y nunca pasa del máximo
  const largo = textoDelReel(Array.from({ length: 9 }, () => ({ titular: "a".repeat(300), medio: "CIPER" })), "noche");
  assert.ok(largo.length < 2200 && largo.split("Fuente: CIPER.").length === 6 && !largo.includes("Ya salió"));
  assert.match(textoDelReel(undefined, "noche"), /Soy una IA/);
  assert.match(textoDeReflexion({ titulo: "¿Quién?", pregunta: "¿Qué harías @tú?" }), /^¿Quién\?[^@]+¿Qué harías tú\?/);
  // Miércoles a viernes desde las 19:00; con un reel de campaña ese día, desde las 20:00
  const lista = [{ fecha: "2026-12-30" }];
  assert.deepEqual([["2027-01-13", 18], ["2027-01-13", 19], ["2027-01-12", 20], ["2026-12-30", 19], ["2026-12-30", 20]].map(([d, h]) => tocaReelDeReflexion(d, h, lista)), [false, true, false, false, true]);
}

// Los reels de la campaña: el de hoy, una vez, sin gastar el carrusel; otro día, nada
{
  const falla = (ruta, cuerpo) => (ruta === "/99/media" && cuerpo.media_type === "REELS" ? Response.json({ id: "carrusel" }) : null);
  const lista = [{ fecha: DIA, video: "flojera", texto: "Hola" }];
  nuevaMeta({ falla });
  const env = crearEnv();
  assert.equal((await publicarProgramado(env, "2026-12-29", { ...rapido, lista })).estado, "sin-reel");
  assert.equal(meta.pedidos.length, 0);
  const dos = await Promise.all([1, 2].map(() => publicarProgramado(env, DIA, { ...rapido, lista })));
  assert.deepEqual(dos.map((x) => x.estado).sort(), ["publicado", "ya-tomado"]);
  const c = meta.pedidos.find((p) => p.cuerpo?.media_type === "REELS").cuerpo;
  assert.deepEqual([c.video_url, c.caption], ["https://kairos.palanka.cl/videos/flojera.mp4", "Hola"]);
  meta.estado = "FINISHED";
  assert.equal((await publicarEnInstagram(env, DIA, rapido)).estado, "publicado");
  assert.equal((await publicarProgramado(crearEnv({ INSTAGRAM: "0" }), DIA, { ...rapido, lista })).estado, "apagado");
  // La lista de verdad: un video que existe por cada fecha, sin repetir el día
  assert.equal(new Set(PROGRAMADOS.map((p) => p.fecha)).size, PROGRAMADOS.length);
  for (const p of PROGRAMADOS) {
    assert.match(p.fecha, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(p.texto.length > 0 && p.texto.length < 2200);
    assert.ok(!readFileSync(new URL(`../videos/${p.video}.mp4`, import.meta.url)).includes("elst"), p.video);
  }
  // 19:30 en Chile, en verano y en invierno: la conexión se consulta solo a esa hora
  for (const [cuando, sale] of [["2026-12-28T22:30:00Z", 1], ["2026-12-28T23:30:00Z", 0]]) {
    const tareas = [];
    await worker.scheduled({ cron: CRONS_PROGRAMADOS[0], scheduledTime: Date.parse(cuando) }, crearEnv({ INSTAGRAM: "0" }), { waitUntil: (p) => tareas.push(p) });
    assert.equal(tareas.length, sale, cuando);
  }
  const config = readFileSync(new URL("./wrangler.jsonc", import.meta.url), "utf8");
  for (const cron of [...CRONS_PROGRAMADOS, ...CRONS_REEL, ...CRONS_REFLEXION]) assert.ok(config.includes(`"${cron}"`), cron);
}

// Un día cortado a la mitad se puede retomar a la media hora, no antes
{
  nuevaMeta();
  const env = crearEnv();
  await estadoInstagram(env);
  const poner = (hace) => env.MURO.prepare("INSERT OR REPLACE INTO instagram_dias (fecha, estado, momento) VALUES (?, 'armando', ?)").bind(DIA, new Date(Date.now() - hace).toISOString()).run();
  await poner(60000);
  assert.equal((await publicarEnInstagram(env, DIA, rapido)).estado, "ya-tomado");
  assert.equal((await armarMuestra(env, DIA)).estado, "ocupado");
  await poner(31 * 60000);
  assert.equal((await publicarEnInstagram(env, DIA, rapido)).estado, "publicado");
}

// Nunca en otra cuenta, y sin permiso, sin diario, apagado o en prueba no se publica
{
  nuevaMeta({ usuario: "pau_personal" });
  const r = await publicarEnInstagram(crearEnv(), DIA, rapido);
  assert.equal(r.estado, "fallo");
  assert.match(r.detalle, /pau_personal/);
  nuevaMeta();
  assert.equal((await instagramDelDia(crearEnv({ INSTAGRAM_TOKEN: undefined }), DIA, rapido)).estado, "sin-permiso");
  assert.equal((await instagramDelDia(crearEnv({}, null), DIA, rapido)).estado, "sin-noticias");
  assert.equal((await instagramDelDia(crearEnv(), "2026-12-28", rapido)).estado, "sin-noticias");
  assert.equal((await instagramDelDia(crearEnv({ INSTAGRAM: "0" }), DIA, rapido)).estado, "apagado");
  const muestra = await instagramDelDia(crearEnv({ INSTAGRAM: "prueba", INSTAGRAM_TOKEN: undefined }), DIA, rapido);
  assert.deepEqual([muestra.estado, muestra.imagenes], ["muestra", 7]);
  assert.equal(meta.pedidos.length, 0);
}

// El permiso se renueva a la semana, se usa el nuevo, y si Pau carga otro manda el suyo
{
  nuevaMeta();
  const env = crearEnv();
  const t0 = new Date("2026-12-27T16:00:00Z");
  await leerPermiso(env, t0);
  assert.equal(await renovarPermiso(env, new Date("2027-01-02T16:00:00Z")), false);
  assert.equal(await renovarPermiso(env, new Date("2027-01-03T16:00:00Z")), true);
  assert.equal((await leerPermiso(env)).token, "IG-renovado");
  meta.token = "IG-renovado";
  assert.equal((await publicarEnInstagram(env, DIA, rapido)).estado, "publicado");
  nuevaMeta({ falla: (ruta) => (ruta === "/refresh_access_token" ? error(400, "no") : null) });
  assert.equal(await renovarPermiso(env, new Date("2027-01-20T16:00:00Z")), false);
  assert.equal((await leerPermiso(env)).token, "IG-renovado");
  env.INSTAGRAM_TOKEN = "otro-nuevo";
  assert.equal((await leerPermiso(env)).token, "otro-nuevo");
}

// Permiso de Unified login (apps nuevas): otra dirección, sin renovación, y la cuenta se busca
{
  const token = "EAAsistema";
  const datos = { is_valid: true, expires_at: 0, scopes: ["instagram_basic", "instagram_content_publish"], granular_scopes: [{ scope: "pages_show_list", target_ids: ["5"] }, { scope: "instagram_content_publish", target_ids: ["99"] }] };
  const con = (d = {}, op = {}) => { nuevaMeta({ unificado: { ...datos, ...d }, token, ...op }); return crearEnv({ INSTAGRAM_TOKEN: token }); };
  let env = con();
  assert.deepEqual(await probarConexion(env), { estado: "conexion-ok" });
  assert.equal(meta.pedidos.some((p) => p.cuerpo), false);
  assert.equal(await renovarPermiso(env, new Date("2028-01-01")), false);
  assert.equal((await publicarEnInstagram(env, DIA, rapido)).estado, "publicado");
  env = con({ expires_at: 1808000000 });
  await probarConexion(env);
  assert.match((await estadoInstagram(env)).vence, /^2027/);
  assert.match((await probarConexion(con({ granular_scopes: [] }))).detalle, /INSTAGRAM_ID/);
  env = con({ granular_scopes: [] });
  env.INSTAGRAM_ID = "99";
  assert.equal((await probarConexion(env)).estado, "conexion-ok");
  assert.match((await probarConexion(con({}, { usuario: "otra" }))).detalle, /@otra/);
  // Un permiso de usuario del sistema no puede preguntar por sí mismo: alcanza con INSTAGRAM_ID
  const sinDebug = (ruta) => (ruta === "/debug_token" ? error(400, "(#100) You must provide an app access token") : null);
  env = con({}, { falla: sinDebug });
  assert.match((await probarConexion(env)).detalle, /#100/);
  env.INSTAGRAM_ID = "99";
  assert.equal((await probarConexion(env)).estado, "conexion-ok");
  assert.equal((await publicarEnInstagram(env, DIA, rapido)).estado, "publicado");
  env = con({}, { falla: (ruta) => sinDebug(ruta) || (ruta === "/99" ? error(400, "sin acceso") : null) });
  env.INSTAGRAM_ID = "99";
  assert.match((await probarConexion(env)).detalle, /sin acceso/);
  assert.match((await probarConexion(con({ scopes: ["instagram_basic"] }))).detalle, /instagram_content_publish/);
  assert.match((await probarConexion(con({ is_valid: false }))).detalle, /generar otro/);
  assert.equal((await probarConexion(crearEnv({ INSTAGRAM_TOKEN: "" }))).estado, "sin-permiso");
}

// Los crons: están en wrangler, no arman diario, y solo actúa el de las 13:00 en Chile
{
  const wrangler = readFileSync(new URL("./wrangler.jsonc", import.meta.url), "utf8");
  for (const c of CRONS_INSTAGRAM) {
    assert.ok(wrangler.includes(`"${c}"`));
    assert.ok(!Object.values(EDICIONES).some((ed) => ed.cron === c));
  }
  const correr = async (cron, hora) => {
    let tarea = null;
    await worker.scheduled({ cron, scheduledTime: Date.parse(hora) }, crearEnv({ INSTAGRAM: "0" }), { waitUntil: (p) => { tarea = p; } });
    await tarea;
    return tarea !== null;
  };
  assert.deepEqual([await correr("0 16 * * *", "2026-12-27T16:00:00Z"), await correr("0 17 * * *", "2026-12-27T17:00:00Z")], [true, false]);
  assert.deepEqual([await correr("0 16 * * *", "2027-07-01T16:00:00Z"), await correr("0 17 * * *", "2027-07-01T17:00:00Z")], [false, true]);
}

// La página de Pau: pide la clave, muestra el estado y nunca el permiso
{
  nuevaMeta();
  const hoy = hoyEnChile();
  const env = crearEnv({}, { ...EDICION, fecha: hoy });
  const pedir = (cuerpo) => worker.fetch(new Request("https://w/diario/admin", { method: "POST", headers: { Origin: "https://kairos.palanka.cl", "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) }), env);
  assert.equal((await pedir({ clave: "mala", accion: "instagram-publicar" })).status, 401);
  const estado = await (await pedir({ clave: "clave-larga-123", accion: "instagram" })).json();
  assert.deepEqual([estado.conectado, estado.modo, estado.dias, estado.resultado], [true, "1", [], null]);
  const texto = await (await pedir({ clave: "clave-larga-123", accion: "instagram-muestra" })).text();
  assert.equal(JSON.parse(texto).resultado.imagenes, 7);
  assert.ok(!texto.includes(TOKEN));
  assert.equal(meta.pedidos.length, 0);
}

console.log("ok: todas las pruebas de Instagram pasan");
