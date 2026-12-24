// La cacerola (Pau, 23-12-2026): un aviso cada mañana a las 8:00 de Chile, "¡Que se entere
// la gente!", con la noticia del día y, si hay, un dato útil. Spec: specs/cacerola.md.
//
// Se guarda en D1 (binding MURO) solo lo que hace falta para avisar: la dirección de
// notificación que da el navegador, sus dos llaves, el día en que se activó y el último día
// avisado. Ni nombre, ni correo, ni IP. Se borra al apagarla, o cuando el servicio de
// notificaciones dice que esa dirección ya no existe.

import { leerPublicado } from "./diario.js";
import { correoListo } from "./correo.js";
import { cifrar, clavePublica, crearClaves, deB64, firmar } from "./push.js";

export const CRONS_AVISO = ["0 11 * * *", "0 12 * * *"]; // las 8:00 de Chile en verano y en invierno
export const HORA_AVISO = 8;
const TANDA = 40;
const PLAZO_MS = 10000;
const SITIO = "https://kairos.palanka.cl";

// Solo los servicios de notificaciones de Google, Apple, Mozilla y Microsoft: así nadie usa
// este Worker para mandar pedidos a otra parte.
const SERVICIOS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

const TABLAS = [
  `CREATE TABLE IF NOT EXISTS avisos (
    id TEXT PRIMARY KEY, direccion TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
    activado TEXT NOT NULL, ultimo TEXT NOT NULL DEFAULT '')`,
  // La clave con que se firman los avisos. La crea el Worker solo, la primera vez.
  `CREATE TABLE IF NOT EXISTS avisos_clave (id INTEGER PRIMARY KEY CHECK (id = 1), jwk TEXT NOT NULL)`,
];
const preparadas = new WeakSet();
async function base(env) {
  if (!preparadas.has(env.MURO)) {
    await env.MURO.batch(TABLAS.map((t) => env.MURO.prepare(t)));
    preparadas.add(env.MURO);
  }
  return env.MURO;
}

async function leerClave(db) {
  const leer = async () => (await db.prepare("SELECT jwk FROM avisos_clave WHERE id = 1").first())?.jwk;
  let jwk = await leer();
  if (!jwk) {
    // Si dos pedidos llegan juntos, gana el primero y los dos usan la misma.
    await db.prepare("INSERT OR IGNORE INTO avisos_clave (id, jwk) VALUES (1, ?)").bind(JSON.stringify(await crearClaves())).run();
    jwk = await leer();
  }
  return JSON.parse(jwk);
}

export function direccionValida(direccion) {
  if (typeof direccion !== "string" || direccion.length > 1000) return false;
  try {
    const u = new URL(direccion);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && SERVICIOS.some((s) => s.test(u.hostname));
  } catch {
    return false;
  }
}

function llaveValida(llave, bytes) {
  if (typeof llave !== "string" || !/^[\w-]{1,100}$/.test(llave)) return false;
  try {
    return deB64(llave).length === bytes;
  } catch {
    return false;
  }
}

async function identificar(direccion) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(direccion));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- Qué dice ----------

/** El mensaje de hoy a partir del diario publicado, o null si hoy no hubo diario. */
export function armarAviso(publicado, dia) {
  const primera = publicado?.noticias?.[0];
  if (!primera || publicado.fecha !== dia) return null;
  const a = publicado.aviso;
  const noticia = publicado.noticias.find((n) => n.id === a?.id && n.enlace === a?.enlace) || primera;
  const punto = (t) => (/[.!?…]$/.test(t) ? t : `${t}.`);
  let cuerpo = `${noticia.titular.replace(/\.$/, "")} (${noticia.medio}).`;
  if (a?.frase && noticia.enlace === a.enlace) cuerpo += ` ${punto(a.frase)}`;
  if (a?.dato) cuerpo += `\nDato útil: ${a.dato.replace(/\.$/, "")} (${a.datoMedio}).`;
  // Con víctimas o tragedias, sin cacerolazo.
  return { titulo: a?.sobrio ? "Para que lo sepas" : "¡Que se entere la gente!", cuerpo, dia };
}

// ---------- Mandar ----------

/** "ok", "no-existe" (hay que borrarla) o "falla". */
async function mandar(fila, mensaje, clave, firmas, buscar) {
  try {
    const { origin } = new URL(fila.direccion);
    firmas[origin] ||= firmar(origin, clave, SITIO);
    const r = await buscar(fila.direccion, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(PLAZO_MS),
      headers: {
        Authorization: await firmas[origin],
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        // Si el teléfono está apagado, sirve hasta la tarde. Después ya es noticia vieja.
        TTL: "28800",
        Urgency: "normal",
      },
      body: await cifrar(mensaje, fila),
    });
    if (r.status === 404 || r.status === 410) return "no-existe";
    return r.ok ? "ok" : "falla";
  } catch {
    return "falla";
  }
}

export function horaEnChile(ahora) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Santiago", hour: "2-digit", hourCycle: "h23" }).format(ahora));
}

/**
 * Manda el aviso del día. Cada tanda se marca como avisada antes de mandar: si el cron se
 * repite, nadie recibe dos (a cambio, un envío que falla no se reintenta ese día).
 */
export async function mandarAvisos(env, dia, ahora = new Date(), buscar = fetch) {
  const cuenta = { ok: 0, borradas: 0, fallas: 0 };
  if (!env.MURO || horaEnChile(ahora) !== HORA_AVISO) return cuenta;
  const aviso = armarAviso(await leerPublicado(env), dia);
  if (!aviso) return cuenta;
  const db = await base(env);
  const clave = await leerClave(db);
  const mensaje = JSON.stringify(aviso);
  const firmas = {};
  for (;;) {
    const { results } = await db
      .prepare("UPDATE avisos SET ultimo = ? WHERE id IN (SELECT id FROM avisos WHERE ultimo <> ? LIMIT ?) RETURNING id, direccion, p256dh, auth")
      .bind(dia, dia, TANDA)
      .all();
    if (!results.length) return cuenta;
    const estados = await Promise.all(results.map((f) => mandar(f, mensaje, clave, firmas, buscar)));
    const muertas = results.filter((_, i) => estados[i] === "no-existe");
    if (muertas.length) await db.batch(muertas.map((f) => db.prepare("DELETE FROM avisos WHERE id = ?").bind(f.id)));
    cuenta.ok += estados.filter((e) => e === "ok").length;
    cuenta.borradas += muertas.length;
    cuenta.fallas += estados.filter((e) => e === "falla").length;
  }
}

// ---------- Rutas ----------

const ok = (cuerpo) => ({ estado: 200, cuerpo });
const mal = (estado, error) => ({ estado, cuerpo: { error } });

/** GET /avisos: la clave pública, si la portada ya la muestra y si se puede pedir por correo. */
export async function estadoAvisos(env) {
  return ok({ abierto: env.AVISOS_ABIERTOS === "1", correo: correoListo(env), clave: clavePublica(await leerClave(await base(env))) });
}

/** `ip` se usa solo para el limitador de Cloudflare, en el momento: no se guarda. */
export async function atenderAvisos(ruta, env, datos, { ip, dia, buscar = fetch }) {
  if (env.MURO_LIMITE) {
    const { success } = await env.MURO_LIMITE.limit({ key: `${ruta}:${ip}` });
    if (!success) return mal(429, "muy-seguido");
  }
  const direccion = datos?.direccion;
  if (!direccionValida(direccion)) return mal(400, "pedido-invalido");
  const db = await base(env);
  const id = await identificar(direccion);

  if (ruta === "/avisos/borrar") {
    await db.prepare("DELETE FROM avisos WHERE id = ?").bind(id).run();
    return ok({ activada: false });
  }
  if (ruta === "/avisos/probar") {
    // Manda el aviso de hoy solo a quien lo pide. No cuenta como el de las 8:00.
    const fila = await db.prepare("SELECT direccion, p256dh, auth FROM avisos WHERE id = ?").bind(id).first();
    if (!fila) return mal(404, "no-activada");
    const aviso = armarAviso(await leerPublicado(env), dia);
    if (!aviso) return mal(409, "sin-diario");
    const estado = await mandar(fila, JSON.stringify(aviso), await leerClave(db), {}, buscar);
    return estado === "ok" ? ok({ mandado: true }) : mal(502, "no-salio");
  }
  if (ruta === "/avisos") {
    const { p256dh, auth } = datos;
    if (!llaveValida(p256dh, 65) || !llaveValida(auth, 16)) return mal(400, "pedido-invalido");
    await db
      .prepare(
        `INSERT INTO avisos (id, direccion, p256dh, auth, activado)
         SELECT ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM avisos) < ? OR EXISTS (SELECT 1 FROM avisos WHERE id = ?)
         ON CONFLICT (id) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth`,
      )
      .bind(id, direccion, p256dh, auth, dia, Number(env.TOPE_AVISOS) || 0, id)
      .run();
    const fila = await db.prepare("SELECT id FROM avisos WHERE id = ?").bind(id).first();
    return fila ? ok({ activada: true }) : mal(429, "sin-cupo");
  }
  return mal(404, "no-existe");
}
