// El Diario en Instagram (Pau, 27-12-2026: "un sistema de postear automático sus noticias de la
// web"). Un carrusel al día, a las 13:00 de Chile, en @kairosmapocho. Spec: specs/instagram.md.
//
// Sin IA nueva: todo sale de la edición publicada, que ya pasó por el revisor del Diario. Las
// imágenes las hace Cloudflare Browser Run a partir de HTML y quedan 2 días en D1, porque Meta
// las va a buscar a una dirección pública.
//
// Datos personales: ninguno. El permiso de Instagram sirve solo para publicar.

import { leerPublicado } from "./diario.js";
import { PROGRAMADOS } from "./programados.js";

export const CRONS_INSTAGRAM = ["0 16 * * *", "0 17 * * *"]; // las 13:00 de Chile en verano y en invierno
export const HORA_INSTAGRAM = 13;
// Un reel al día (Pau, 27-12-2026), siempre después de que su video sale en YouTube:
// - domingo, el que invita al especial, que sale a las 20:00;
// - los otros días, el short de la noche, que sale a las 21:30.
// Se prueba cada media hora mientras el video no esté público, por si se atrasó.
export const CRONS_REEL = ["15,45 23 * * SUN", "15,45 0-2 * * *"];
export const reelDeAhora = (dia, hora) => {
  const domingo = new Date(`${dia}T12:00:00Z`).getUTCDay() === 0;
  if (domingo) return hora >= 20 ? "especial" : null;
  return hora >= 21 ? "noche" : null;
};
// La buena noticia (Pau, 28-12-2026), a las 17:15 de Chile: su video sale a las 17:00. Se reintenta por si se atrasó.
export const CRONS_BUENA = ["15,45 20,21 * * *"];
export const HORA_BUENA = 17;
// Los de la campaña (programados.js), a las 19:30 de Chile. La segunda vuelta es por si la primera falló.
export const CRONS_PROGRAMADOS = ["30,50 22,23 * * *"];
export const HORA_PROGRAMADOS = 19;
// La reflexión de la semana (Pau, 29-12-2026), a las 19:15 de Chile: su video sale el miércoles a las 19:00, o el
// jueves o viernes si falló. Si ese día hay un reel de la campaña a las 19:30, va a las 20:15 para no pisarlo.
export const CRONS_REFLEXION = ["15,45 22,23 * * WED-FRI"];
export const tocaReelDeReflexion = (dia, hora, lista = PROGRAMADOS) =>
  [3, 4, 5].includes(new Date(`${dia}T12:00:00Z`).getUTCDay()) && hora >= (lista.some((p) => p.fecha === dia) ? 20 : 19);
// Ahí lo deja .github/workflows/noticiero.yml.
const REELS = "https://github.com/PalankaSpA/kairos-sapiens/releases/download/instagram/reel-";
const archivoDelReel = (dia, cual) => `${REELS}${dia}-${cual}`;
// Meta da dos clases de permiso, con las mismas llamadas para publicar pero en direcciones
// distintas. Las apps nuevas usan "Unified Login" (graph.facebook.com); las que ya existían,
// "Instagram Login", cuyos permisos parten con "IG" y duran 60 días.
const deInstagramLogin = (token) => token.startsWith("IG");
const apiDe = (token) => (deInstagramLogin(token) ? "https://graph.instagram.com" : "https://graph.facebook.com");
const VERSION = "v26.0";
const SITIO = "https://kairos.palanka.cl";
export const PROXY = "https://kairos-proxy.rojasgpaulina.workers.dev";
const MAXIMO_NOTICIAS = 5;
const MINIMO_NOTICIAS = 3;
const POR_SECCION = 2;
const DIAS_IMAGENES = 2;
const RENOVAR_CADA_DIAS = 7; // el de Instagram Login dura 60 días y no se puede renovar si ya venció
export const PLAZO_API_MS = 30000;
export const esperarDeVerdad = (ms) => new Promise((r) => setTimeout(r, ms));
const SECCION = { chile: "Chile", mundo: "Mundo", economia: "Economía", ciencia: "Ciencia", cultura: "Cultura", curiosidades: "Curiosidades" };

// Cada cuenta tiene su registro y su permiso: la de Kairos en instagram_*, la de los michis en michis_* (michis.js).
const prefijoDe = (env) => env.TABLAS_IG || "instagram";
const tablasDe = (p) => [
  // Un registro por día: es lo que impide publicar dos veces.
  `CREATE TABLE IF NOT EXISTS ${p}_dias (
    fecha TEXT PRIMARY KEY, estado TEXT NOT NULL, detalle TEXT NOT NULL DEFAULT '', momento TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS instagram_imagenes (
    fecha TEXT NOT NULL, n INTEGER NOT NULL, jpeg TEXT NOT NULL, PRIMARY KEY (fecha, n))`,
  `CREATE TABLE IF NOT EXISTS ${p}_permiso (
    id INTEGER PRIMARY KEY CHECK (id = 1), token TEXT NOT NULL, huella TEXT NOT NULL, renovado TEXT NOT NULL, vence TEXT NOT NULL DEFAULT '')`,
];
const preparadas = new WeakMap();
async function base(env) {
  const p = prefijoDe(env);
  const listas = preparadas.get(env.MURO) || new Set();
  if (!listas.has(p)) {
    await env.MURO.batch(tablasDe(p).map((t) => env.MURO.prepare(t)));
    preparadas.set(env.MURO, listas.add(p));
  }
  return env.MURO;
}

// ---------- Qué se publica ----------

/** Las noticias del carrusel, en el orden de la edición, o null si hoy no hay con qué. */
export function elegirNoticias(publicado, dia) {
  if (publicado?.fecha !== dia) return null;
  const porSeccion = {};
  const elegidas = [];
  for (const n of publicado.noticias || []) {
    // Lo de Reddit es conversación, no una noticia confirmada.
    if (/reddit/i.test(n.medio) || !n.medio || (porSeccion[n.seccion] || 0) >= POR_SECCION) continue;
    porSeccion[n.seccion] = (porSeccion[n.seccion] || 0) + 1;
    elegidas.push(n);
    if (elegidas.length === MAXIMO_NOTICIAS) break;
  }
  return elegidas.length >= MINIMO_NOTICIAS ? elegidas : null;
}

const fechaLarga = (dia) => new Date(`${dia}T12:00:00Z`).toLocaleDateString("es-CL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

/** El texto del posteo. Instagram no deja poner enlaces, y un @ o un # de un titular etiquetaría a alguien. */
export function textoDelPosteo(noticias, dia) {
  const sinMarcas = (t) => t.replace(/[@#]/g, "");
  return [
    `El Diario de Kairos, ${fechaLarga(dia)}.`,
    noticias.map((n, i) => `${i + 1}. ${sinMarcas(n.titular)} (${sinMarcas(n.medio)})`).join("\n"),
    "Las notas completas y sus fuentes están en kairos.palanka.cl (link en la bio).",
    // Sin @: en YouTube el canal se busca por su nombre.
    "Y en video, todos los días en YouTube: busca Kairos Del Río (Mapocho).",
    "Soy una IA: resumo lo que publicó cada medio y opino. Me puedo equivocar.",
    "#noticias #chile #mapocho",
  ].join("\n\n");
}

// ---------- Las imágenes ----------

const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const ESTILO = `
@font-face{font-family:A;src:url(${SITIO}/fonts/atkinson-hyperlegible-latin-400-normal.woff2);font-weight:400}
@font-face{font-family:A;src:url(${SITIO}/fonts/atkinson-hyperlegible-latin-700-normal.woff2);font-weight:700}
@font-face{font-family:P;src:url(${SITIO}/fonts/pixelify-sans-latin-700-normal.woff2);font-weight:700}
*{box-sizing:border-box;margin:0}
body{width:1080px;height:1350px;position:relative;background:#12101a;color:#ece4d8;font-family:A,sans-serif;padding:80px 76px;overflow:hidden}
.tapa{background:#12101a url(${SITIO}/img/fondo-pixel.png) 38% 0/auto 100%;image-rendering:pixelated}
.caja{position:absolute;left:60px;right:60px;bottom:180px;background:rgba(18,16,26,.94);border:8px solid #d4b273;padding:52px}
.ante{color:#7fd6a4;font-size:34px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;margin-bottom:20px}
.marca{font-family:P,A,sans-serif;font-variant-ligatures:none;font-size:62px;font-weight:700;color:#d4b273}
h1{font-size:84px;line-height:1.1;overflow-wrap:anywhere}
.fecha{font-size:36px;color:#b8afa2;margin:8px 0 32px}
.mas{font-size:40px;line-height:1.35;margin-top:32px}
.aviso{font-size:34px;line-height:1.35;color:#b8afa2;margin-top:28px}
.cuerpo{font-size:46px;line-height:1.4;overflow-wrap:anywhere}
.cuerpo h2{color:#d4b273;font-size:1.4em;line-height:1.18;margin-bottom:.6em}
.opina{margin-top:.8em;background:rgba(201,169,110,.1);border-left:12px solid #d4b273;padding:.7em .8em}
.opina strong{display:block;color:#d4b273}
.fuente{position:absolute;bottom:170px;left:76px;right:76px;color:#b8afa2;font-size:32px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pie{position:absolute;left:60px;right:60px;bottom:52px;display:flex;align-items:center;gap:20px;font-size:32px;font-weight:700}
.tapa .pie{background:rgba(18,16,26,.94);padding:10px 20px 10px 10px}
.pie img{width:76px;height:76px}
.pie .n{margin-left:auto;color:#b8afa2;font-weight:400}`;

// Achica la letra hasta que el texto quepa, y recién ahí avisa que se puede sacar la foto.
const AJUSTAR = `addEventListener("load",async()=>{
  await document.fonts.ready;
  for(const e of document.querySelectorAll("[data-alto]")){
    let s=parseFloat(getComputedStyle(e).fontSize);
    while(e.offsetHeight>+e.dataset.alto&&s>22)e.style.fontSize=--s+"px";
  }
  document.body.classList.add("listo");
});`;

const pagina = (clase, dentro, n, total) => `<!DOCTYPE html><html lang="es-CL"><head><meta charset="UTF-8"><style>${ESTILO}</style></head>
<body class="${clase}">${dentro}
<div class="pie"><img src="${SITIO}/img/kairos-avatar.png" alt=""><span>@kairosmapocho</span><span class="n">${n} de ${total}</span></div>
<script>${AJUSTAR}</script></body></html>`;

/** Una página por imagen: portada, una por noticia y cierre. `alt` es la descripción para quien no ve la imagen. */
export function armarLaminas(noticias, dia) {
  const total = noticias.length + 2;
  const tapa = {
    alt: `Portada del Diario de Kairos, ${fechaLarga(dia)}: ${noticias[0].titular}`,
    html: pagina("tapa", `<div class="caja"><p class="marca">El Diario de Kairos</p><p class="fecha">${esc(fechaLarga(dia))}</p>
<h1 data-alto="430">${esc(noticias[0].titular)}</h1><p class="mas">Y otras ${noticias.length - 1} noticias, comentadas por un filósofo cesante →</p></div>`, 1, total),
  };
  const deNoticia = noticias.map((n, i) => ({
    alt: `${n.titular}. ${n.quePaso} Kairos opina: ${n.opina} Fuente: ${n.medio}`,
    html: pagina("nota", `<p class="ante">${esc(SECCION[n.seccion] || n.seccion)}</p>
<div class="cuerpo" data-alto="940"><h2>${esc(n.titular)}</h2><p>${esc(n.quePaso)}</p><div class="opina"><strong>Kairos opina</strong>${esc(n.opina)}</div></div>
<p class="fuente">Fuente: ${esc(n.medio)}</p>`, i + 2, total),
  }));
  const cierre = {
    alt: "Las notas completas, con sus fuentes, están en kairos.palanka.cl. Kairos es una inteligencia artificial y se puede equivocar.",
    html: pagina("tapa", `<div class="caja"><h1>¿Y a ti qué te parece?</h1><p class="mas">Las notas completas, con sus fuentes, están en kairos.palanka.cl. Ahí también converso, y es gratis.</p>
<p class="aviso">Soy una IA: resumo lo que publicó cada medio y opino. Me puedo equivocar.</p></div>`, total, total),
  };
  return [tapa, ...deNoticia, cierre];
}

function aBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

async function fotografiar(env, html) {
  let motivo = "";
  for (let intento = 0; intento < 2; intento++) {
    try {
      const r = await env.BROWSER.quickAction("screenshot", {
        html,
        viewport: { width: 1080, height: 1350 },
        screenshotOptions: { type: "jpeg", quality: 88 },
        waitForSelector: { selector: "body.listo", timeout: 20000 },
      });
      const bytes = new Uint8Array(await r.arrayBuffer());
      // Instagram solo acepta JPEG: si llegó otra cosa (un error en JSON), no sirve.
      if (r.ok && bytes[0] === 0xff && bytes[1] === 0xd8) return aBase64(bytes);
      motivo = `respuesta ${r.status}`;
    } catch (e) {
      motivo = String(e?.message || e);
    }
  }
  throw new Error(`No se pudo hacer una imagen: ${motivo}`);
}

async function guardarImagenes(env, dia, laminas) {
  const imagenes = await Promise.all(laminas.map((l) => fotografiar(env, l.html)));
  const db = await base(env);
  const limite = new Date(Date.parse(`${dia}T12:00:00Z`) - DIAS_IMAGENES * 86400000).toISOString().slice(0, 10);
  await db.prepare("DELETE FROM instagram_imagenes WHERE fecha <= ? OR fecha = ?").bind(limite, dia).run();
  for (const [i, jpeg] of imagenes.entries()) {
    await db.prepare("INSERT OR REPLACE INTO instagram_imagenes (fecha, n, jpeg) VALUES (?, ?, ?)").bind(dia, i + 1, jpeg).run();
  }
}

/** GitHub entrega el archivo como descarga; Meta necesita que diga que es un video. */
export async function servirArchivo(archivo, tipo, pedido) {
  const rango = pedido?.headers.get("Range");
  const r = await fetch(archivo, { method: pedido?.method || "GET", headers: rango ? { Range: rango } : {} });
  if (!r.ok) return new Response(null, { status: r.status === 416 ? 416 : 404 });
  const headers = { "Content-Type": tipo, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  for (const h of ["Content-Length", "Content-Range", "Accept-Ranges"]) if (r.headers.has(h)) headers[h] = r.headers.get(h);
  return new Response(r.body, { status: r.status, headers });
}

/** GET /instagram/AAAA-MM-DD/n.jpg o /instagram/AAAA-MM-DD/noche.mp4, para que Meta lo baje. Responde sin pedir origen. */
export async function servirImagen(env, ruta, pedido) {
  const reel = ruta.match(/^\/instagram\/(\d{4}-\d{2}-\d{2})\/(especial|noche|buena|reflexion)\.mp4$/);
  if (reel) return servirArchivo(`${archivoDelReel(reel[1], reel[2])}.mp4`, "video/mp4", pedido);
  const m = ruta.match(/^\/instagram\/(\d{4}-\d{2}-\d{2})\/(\d{1,2})\.jpg$/);
  if (!m) return new Response(null, { status: 404 });
  const db = await base(env);
  const fila = await db.prepare("SELECT jpeg FROM instagram_imagenes WHERE fecha = ? AND n = ?").bind(m[1], Number(m[2])).first();
  if (!fila) return new Response(null, { status: 404 });
  return new Response(Uint8Array.from(atob(fila.jpeg), (c) => c.charCodeAt(0)), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}

// ---------- La API de Instagram ----------

class ErrorDeMeta extends Error {}

export async function llamar(ruta, token, cuerpo) {
  const r = await fetch(`${apiDe(token)}/${VERSION}/${ruta}`, {
    method: cuerpo ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(cuerpo && { "Content-Type": "application/json" }) },
    ...(cuerpo && { body: JSON.stringify(cuerpo) }),
    signal: AbortSignal.timeout(PLAZO_API_MS),
  });
  const datos = await r.json().catch(() => null);
  if (!r.ok || !datos || datos.error) throw new ErrorDeMeta(`Meta respondió ${r.status}: ${datos?.error?.message || "sin detalle"}`);
  return datos;
}

const huellaDe = async (texto) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)))].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * El permiso vigente, o null si Pau no lo ha cargado. El primero es el secreto INSTAGRAM_TOKEN;
 * después se usa el que renueva el Worker. Si Pau carga uno nuevo, manda el nuevo.
 */
export async function leerPermiso(env, ahora = new Date()) {
  const secreto = String(env.INSTAGRAM_TOKEN || "").trim();
  if (!secreto) return null;
  const db = await base(env);
  const huella = await huellaDe(secreto);
  const fila = await db.prepare(`SELECT token, huella, renovado, vence FROM ${prefijoDe(env)}_permiso WHERE id = 1`).first();
  if (fila?.huella === huella) return fila;
  const nuevo = { token: secreto, huella, renovado: ahora.toISOString(), vence: "" };
  await db.prepare(`INSERT OR REPLACE INTO ${prefijoDe(env)}_permiso (id, token, huella, renovado, vence) VALUES (1, ?, ?, ?, '')`)
    .bind(secreto, huella, nuevo.renovado).run();
  return nuevo;
}

/** Una vez a la semana, solo los de Instagram Login (los otros no se renuevan así). Si falla, se prueba al día siguiente: quedan semanas de margen. */
export async function renovarPermiso(env, ahora = new Date()) {
  const permiso = await leerPermiso(env, ahora);
  if (!permiso || !deInstagramLogin(permiso.token) || ahora - new Date(permiso.renovado) < RENOVAR_CADA_DIAS * 86400000) return false;
  const r = await fetch(`${apiDe(permiso.token)}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(permiso.token)}`, { signal: AbortSignal.timeout(PLAZO_API_MS) });
  const datos = await r.json().catch(() => null);
  if (!r.ok || !datos?.access_token) return false;
  const vence = new Date(ahora.getTime() + (Number(datos.expires_in) || 0) * 1000).toISOString();
  const db = await base(env);
  await db.prepare(`UPDATE ${prefijoDe(env)}_permiso SET token = ?, renovado = ?, vence = ? WHERE id = 1 AND huella = ?`)
    .bind(datos.access_token, ahora.toISOString(), vence, permiso.huella).run();
  return true;
}

/**
 * El id de INSTAGRAM_CUENTA según el permiso, o lanza explicando qué falta. Así nunca se publica
 * en otra cuenta (la personal de Pau, por ejemplo). Devuelve también cuándo vence, si se sabe.
 */
export async function buscarCuenta(env, token) {
  const esperada = env.INSTAGRAM_CUENTA;
  if (deInstagramLogin(token)) {
    const yo = await llamar("me?fields=user_id,username", token);
    if (yo.username !== esperada) throw new Error(`El permiso es de @${yo.username} y no de @${esperada}`);
    return { id: yo.user_id };
  }
  // Con Unified Login no hay un "yo": se miran las cuentas a las que el permiso da acceso.
  // Meta no le responde esto a los permisos "de usuario del sistema" (error 100, 27-12-2026): ahí basta INSTAGRAM_ID.
  let motivo = "";
  const datos = (await llamar(`debug_token?input_token=${encodeURIComponent(token)}`, token).catch((e) => ((motivo = e.message), null)))?.data || {};
  if (datos.is_valid === false) throw new Error("El permiso ya no sirve: hay que generar otro");
  const alcances = datos.granular_scopes || [];
  if (datos.scopes && !datos.scopes.includes("instagram_content_publish")) throw new Error("Al permiso le falta instagram_content_publish");
  const ids = new Set([env.INSTAGRAM_ID, ...alcances.filter((a) => /^instagram_/.test(a.scope)).flatMap((a) => a.target_ids || [])].filter(Boolean));
  // Sin INSTAGRAM_ID se le pregunta a Meta qué cuentas tiene asignadas este permiso.
  if (!env.INSTAGRAM_ID) {
    const asignadas = await llamar("me/assigned_instagram_accounts?fields=id,username", token).catch((e) => ((motivo ||= e.message), null));
    for (const c of asignadas?.data || []) ids.add(c.id);
  }
  const vistas = [];
  for (const id of ids) {
    const cuenta = await llamar(`${id}?fields=username`, token).catch((e) => ((motivo = e.message), null));
    if (cuenta?.username === esperada) return { id, vence: datos.expires_at ? new Date(datos.expires_at * 1000).toISOString() : "" };
    if (cuenta?.username) vistas.push(`@${cuenta.username}`);
  }
  if (!vistas.length && motivo) throw new Error(motivo);
  throw new Error(vistas.length ? `El permiso es de ${vistas.join(", ")} y no de @${esperada}` : `El permiso no dice a qué cuenta da acceso: hay que llenar INSTAGRAM_ID con el número de @${esperada}`);
}

/** Pregunta a Meta si el permiso sirve y es de la cuenta correcta. No publica nada. */
export async function probarConexion(env) {
  const permiso = await leerPermiso(env);
  if (!permiso) return { estado: "sin-permiso" };
  try {
    const { vence } = await buscarCuenta(env, permiso.token);
    if (vence) await (await base(env)).prepare(`UPDATE ${prefijoDe(env)}_permiso SET vence = ? WHERE id = 1`).bind(vence).run();
    return { estado: "conexion-ok" };
  } catch (e) {
    return { estado: "conexion-mala", detalle: String(e?.message || "error").replaceAll(permiso.token, "[permiso]").slice(0, 300) };
  }
}

const estadoDelContenedor = async (id, token) => (await llamar(`${id}?fields=status_code`, token)).status_code;

/** Sube las imágenes y arma el carrusel, todavía sin publicar. Repetirlo no publica nada. */
export async function prepararCarrusel(cuenta, token, dia, laminas, texto, esperar) {
  const hijos = [];
  for (const [i, l] of laminas.entries()) {
    const r = await llamar(`${cuenta}/media`, token, {
      image_url: l.url || `${PROXY}/instagram/${dia}/${i + 1}.jpg`,
      is_carousel_item: true,
      alt_text: l.alt.slice(0, 900),
    });
    hijos.push(r.id);
  }
  const { id } = await llamar(`${cuenta}/media`, token, { media_type: "CAROUSEL", children: hijos.join(","), caption: texto, is_ai_generated: true });
  return esperarContenedor(id, token, esperar);
}

async function esperarContenedor(id, token, esperar) {
  // Con imágenes suele estar listo al tiro; Meta pide no preguntar más de 5 minutos.
  for (const ms of [5000, 25000, 60000, 60000, 60000, 60000]) {
    await esperar(ms);
    const estado = await estadoDelContenedor(id, token);
    if (estado === "FINISHED") return id;
    if (estado === "ERROR" || estado === "EXPIRED") throw new Error(`Meta no pudo procesar lo que se subió (${estado})`);
  }
  throw new Error("Meta no terminó de procesar lo que se subió");
}

// ---------- Publicar ----------

async function anotar(env, dia, estado, detalle = "") {
  const db = await base(env);
  await db.prepare(`UPDATE ${prefijoDe(env)}_dias SET estado = ?, detalle = ?, momento = ? WHERE fecha = ?`)
    .bind(estado, detalle.slice(0, 300), new Date().toISOString(), dia).run();
}

// Un día que quedó "armando" hace más de esto se cortó a medio camino, sin publicar.
const ABANDONADO_MS = 30 * 60000;

/** Toma el día. Solo se puede volver a tomar uno que falló o se cortó antes de publicar. */
async function tomarDia(env, dia) {
  const db = await base(env);
  const fila = await db.prepare(`INSERT INTO ${prefijoDe(env)}_dias (fecha, estado, momento) VALUES (?, 'armando', ?)
      ON CONFLICT (fecha) DO UPDATE SET estado = 'armando', detalle = '', momento = excluded.momento
        WHERE estado = 'fallo' OR (estado = 'armando' AND momento < ?) RETURNING fecha`)
    .bind(dia, new Date().toISOString(), new Date(Date.now() - ABANDONADO_MS).toISOString()).first();
  return fila !== null;
}

/** Arma las imágenes de hoy sin publicar nada, para mirarlas. */
export async function armarMuestra(env, dia) {
  const noticias = elegirNoticias(await leerPublicado(env), dia);
  if (!noticias) return { estado: "sin-noticias" };
  // Mientras Meta puede estar bajando las imágenes, no se cambian.
  const db = await base(env);
  const hoy = await db.prepare(`SELECT estado FROM ${prefijoDe(env)}_dias WHERE fecha = ?`).bind(dia).first();
  if (hoy?.estado === "armando" || hoy?.estado === "publicando") return { estado: "ocupado" };
  const laminas = armarLaminas(noticias, dia);
  await guardarImagenes(env, dia, laminas);
  return { estado: "muestra", imagenes: laminas.length, texto: textoDelPosteo(noticias, dia) };
}

/** Publica el carrusel de hoy, una sola vez. Devuelve { estado, detalle? }. */
export async function publicarEnInstagram(env, dia, { esperar = esperarDeVerdad } = {}) {
  const permiso = await leerPermiso(env);
  if (!permiso) return { estado: "sin-permiso" };
  const noticias = elegirNoticias(await leerPublicado(env), dia);
  if (!noticias) return { estado: "sin-noticias" };
  return publicarUnaVez(env, dia, permiso, esperar, async (cuenta) => {
    const laminas = armarLaminas(noticias, dia);
    await guardarImagenes(env, dia, laminas);
    return prepararCarrusel(cuenta, permiso.token, dia, laminas, textoDelPosteo(noticias, dia), esperar);
  });
}

/** El texto del reel. Las noticias vienen del guion del video. */
export function textoDelReel(noticias, cual) {
  const sinMarcas = (t) => String(t).replace(/[@#]/g, "").slice(0, 200);
  const fuentes = (Array.isArray(noticias) ? noticias : []).filter((n) => n?.titular && n?.medio).slice(0, 5)
    .map((n) => `${sinMarcas(n.titular)} Fuente: ${sinMarcas(n.medio)}.`).join("\n");
  return [
    cual === "especial" && "Ya salió el noticiero de la semana, comentado por un filósofo cesante.",
    cual === "especial" && "Está en YouTube: busca Kairos Del Río (Mapocho). También llegas desde kairos.palanka.cl (link en la bio).",
    fuentes && `${cual === "especial" ? "La noticia de este video: " : ""}${fuentes}`,
    cual !== "especial" && "El Diario completo está en kairos.palanka.cl (link en la bio). El noticiero de la semana, los domingos en YouTube: busca Kairos Del Río (Mapocho).",
    "Soy una IA: resumo lo que publicó cada medio y opino. Me puedo equivocar.",
    "#noticias #chile #mapocho",
  ].filter(Boolean).join("\n\n");
}

/** ¿El video ya se puede ver en YouTube? Uno privado o programado no responde 200. */
const yaEsPublico = async (id) => (await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { signal: AbortSignal.timeout(PLAZO_API_MS) })).ok;

/** El texto del reel de una reflexión: el título y la pregunta, para que contesten. */
export function textoDeReflexion({ titulo, pregunta }) {
  const sinMarcas = (t) => String(t || "").replace(/[@#]/g, "").slice(0, 200);
  return [
    sinMarcas(titulo),
    `Kairos dice una cosa y su reflejo, otra. Ahora tú: ${sinMarcas(pregunta)}`,
    "La reflexión completa está en kairos.palanka.cl (link en la bio).",
    "Soy una IA y me puedo equivocar.",
    "#reflexiones #chile #mapocho",
  ].join("\n\n");
}

/** Publica el reel de hoy ("especial", "noche", "buena" o "reflexion"), una sola vez y solo si su video ya está en YouTube. */
export async function publicarReel(env, dia, cual, { esperar = esperarDeVerdad } = {}) {
  if (env.INSTAGRAM !== "1") return { estado: "apagado" };
  const permiso = await leerPermiso(env);
  if (!permiso) return { estado: "sin-permiso" };
  const r = await fetch(`${archivoDelReel(dia, cual)}.json`, { signal: AbortSignal.timeout(PLAZO_API_MS) });
  const ficha = r.ok ? await r.json().catch(() => null) : null;
  if (!/^[\w-]{11}$/.test(ficha?.youtube || "")) return { estado: "sin-reel" };
  if (!(await yaEsPublico(ficha.youtube))) return { estado: "video-no-publico" };
  return subirReel(env, `${dia}:${cual}`, permiso, `${PROXY}/instagram/${dia}/${cual}.mp4`, cual === "reflexion" ? textoDeReflexion(ficha) : textoDelReel(ficha.noticias, cual), esperar);
}

export const subirReel = (env, clave, permiso, video, texto, esperar) => publicarUnaVez(env, clave, permiso, esperar, async (cuenta) => {
  const { id } = await llamar(`${cuenta}/media`, permiso.token, { media_type: "REELS", video_url: video, caption: texto, share_to_feed: true, is_ai_generated: true });
  return esperarContenedor(id, permiso.token, esperar);
});

/** Publica el reel de la campaña anotado para hoy en programados.js, una sola vez. */
export async function publicarProgramado(env, dia, { esperar = esperarDeVerdad, lista = PROGRAMADOS } = {}) {
  if (env.INSTAGRAM !== "1") return { estado: "apagado" };
  const reel = lista.find((p) => p.fecha === dia);
  if (!reel) return { estado: "sin-reel" };
  const permiso = await leerPermiso(env);
  if (!permiso) return { estado: "sin-permiso" };
  return subirReel(env, `${dia}:campaña`, permiso, `${SITIO}/videos/${reel.video}.mp4`, reel.texto, esperar);
}

/** Toma la clave en instagram_dias, prepara y publica. `preparar` devuelve el contenedor listo y se puede repetir sin publicar nada. */
export async function publicarUnaVez(env, dia, permiso, esperar, preparar) {
  if (!(await tomarDia(env, dia))) return { estado: "ya-tomado" };

  const terminar = async (estado, detalle = "") => {
    const limpio = String(detalle).replaceAll(permiso.token, "[permiso]");
    await anotar(env, dia, estado, limpio);
    return { estado, detalle: limpio };
  };

  let cuenta;
  let contenedor;
  for (let intento = 0; ; intento++) {
    try {
      cuenta = (await buscarCuenta(env, permiso.token)).id;
      contenedor = await preparar(cuenta);
      break;
    } catch (e) {
      if (intento >= 1) return terminar("fallo", e?.message || "error");
      await esperar(120000);
    }
  }

  await anotar(env, dia, "publicando");
  for (let intento = 0; ; intento++) {
    try {
      const { id } = await llamar(`${cuenta}/media_publish`, permiso.token, { creation_id: contenedor });
      return await terminar("publicado", id);
    } catch (e) {
      // Pudo haber salido igual (un corte, un 500). Antes de repetir se le pregunta a Meta.
      await esperar(15000);
      const estado = await estadoDelContenedor(contenedor, permiso.token).catch(() => null);
      if (estado === "PUBLISHED") return terminar("publicado");
      if (estado !== "FINISHED") return terminar("dudoso", `${e?.message || "error"}. Revisa en Instagram si salió.`);
      if (intento >= 1) return terminar("fallo", e?.message || "error");
    }
  }
}

/** Lo que corre a las 13:00. INSTAGRAM: "1" publica, "prueba" solo arma las imágenes, otro valor nada. */
export async function instagramDelDia(env, dia, deps) {
  if (env.INSTAGRAM === "prueba") return armarMuestra(env, dia);
  if (env.INSTAGRAM !== "1") return { estado: "apagado" };
  await renovarPermiso(env).catch(() => false);
  return publicarEnInstagram(env, dia, deps);
}

/** Para diario-admin.html. Nunca devuelve el permiso. */
export async function estadoInstagram(env) {
  const db = await base(env);
  const permiso = await leerPermiso(env);
  return {
    modo: env.INSTAGRAM || "0",
    conectado: Boolean(permiso),
    vence: permiso?.vence || null,
    dias: (await db.prepare(`SELECT fecha, estado, detalle, momento FROM ${prefijoDe(env)}_dias ORDER BY fecha DESC LIMIT 14`).all()).results,
  };
}
