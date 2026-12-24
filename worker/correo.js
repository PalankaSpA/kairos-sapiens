// El diario por correo (Pau, 23-12-2026: "solo de los que tengan newsletter y se pueden ir
// cuando quieran"). Se manda con Brevo, a las 8:00, junto con la cacerola.
//
// - Los correos quedan SOLO en Brevo: aquí no se guardan ni se anotan en ningún registro.
// - Inscripción con doble confirmación: nadie entra a la lista sin tocar el enlace que le llega.
// - Cada correo trae el enlace para darse de baja, que maneja Brevo.
//
// Está apagado mientras no existan el secreto BREVO_API_KEY y las variables BREVO_LISTA,
// BREVO_PLANTILLA y CORREO_DE. Michi Tarot usa la misma cuenta con otra lista.

import { leerPublicado } from "./diario.js";

const API = "https://api.brevo.com/v3";
const PLAZO_MS = 10000;
const SITIO = "https://kairos.palanka.cl";

const numero = (v) => (Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : 0);
export const correoListo = (env) =>
  Boolean(env.BREVO_API_KEY && numero(env.BREVO_LISTA) && numero(env.BREVO_PLANTILLA) && correoValido(env.CORREO_DE));

/** Lo justo para atajar errores de tipeo: la prueba de verdad es la confirmación. */
export function correoValido(correo) {
  return typeof correo === "string" && correo.length <= 254 && /^[^\s@<>"',;:\\()[\]]{1,64}@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(correo);
}

async function brevo(env, buscar, metodo, ruta, cuerpo) {
  const r = await buscar(API + ruta, {
    method: metodo,
    signal: AbortSignal.timeout(PLAZO_MS),
    headers: { "api-key": env.BREVO_API_KEY, Accept: "application/json", ...(cuerpo && { "Content-Type": "application/json" }) },
    body: cuerpo && JSON.stringify(cuerpo),
  });
  return { bien: r.ok, datos: await r.json().catch(() => ({})) };
}

/** Cuánta gente hay en la lista, o null si Brevo no contesta. */
async function inscritos(env, buscar) {
  const { bien, datos } = await brevo(env, buscar, "GET", `/contacts/lists/${numero(env.BREVO_LISTA)}`);
  const n = datos.uniqueSubscribers ?? datos.totalSubscribers;
  return bien && Number.isFinite(n) ? n : null;
}

/** Suma uno al contador si queda cupo. Es atómico: no se pasa del tope. */
async function reservar(db, clave, tope) {
  await db.prepare("CREATE TABLE IF NOT EXISTS correo_dias (clave TEXT PRIMARY KEY, n INTEGER NOT NULL)").run();
  if (tope <= 0) return false;
  return (await db
    .prepare("INSERT INTO correo_dias (clave, n) VALUES (?, 1) ON CONFLICT (clave) DO UPDATE SET n = n + 1 WHERE n < ? RETURNING n")
    .bind(clave, tope)
    .first()) !== null;
}

// ---------- Inscribirse ----------

const ok = (cuerpo) => ({ estado: 200, cuerpo });
const mal = (estado, error) => ({ estado, cuerpo: { error } });

/** `ip` se usa solo para el limitador de Cloudflare, en el momento: no se guarda. */
export async function inscribir(env, datos, { ip, dia, buscar = fetch }) {
  if (!correoListo(env)) return mal(404, "correo-apagado");
  if (env.MURO_LIMITE) {
    const { success } = await env.MURO_LIMITE.limit({ key: `/correo:${ip}` });
    if (!success) return mal(429, "muy-seguido");
  }
  const correo = typeof datos?.correo === "string" ? datos.correo.trim() : "";
  if (!correoValido(correo)) return mal(400, "correo-invalido");
  if (datos.acepta !== true) return mal(400, "falta-aceptar");
  const hay = await inscritos(env, buscar);
  if (hay === null) return mal(503, "correo-caido");
  if (hay >= numero(env.TOPE_CORREO)) return mal(429, "sin-cupo");
  // Las confirmaciones también gastan de los 300 envíos gratis al día de Brevo.
  if (!(await reservar(env.MURO, `confirmar:${dia}`, numero(env.TOPE_CONFIRMACIONES)))) return mal(429, "sin-cupo");
  const { bien } = await brevo(env, buscar, "POST", "/contacts/doubleOptinConfirmation", {
    email: correo,
    includeListIds: [numero(env.BREVO_LISTA)],
    templateId: numero(env.BREVO_PLANTILLA),
    redirectionUrl: `${SITIO}/cacerola.html?correo=confirmado`,
  });
  // La misma respuesta esté o no inscrito: no se le cuenta a nadie quién está en la lista.
  return bien ? ok({ enviado: true }) : mal(503, "correo-caido");
}

// ---------- El correo del día ----------

// Además del HTML, se rompen las llaves dobles: Brevo las leería como variables suyas.
const seguro = (t) =>
  String(t ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")
    .replace(/\{(?=[{%])/g, "&#123;");
const enlaceSeguro = (u) => (/^https:\/\//.test(u || "") ? seguro(u) : SITIO);

function fechaLarga(dia) {
  const t = new Intl.DateTimeFormat("es-CL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${dia}T12:00:00Z`));
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** { asunto, html } con el diario completo, o null si hoy no hubo diario. */
export function armarCorreo(publicado, dia) {
  if (!publicado?.noticias?.length || publicado.fecha !== dia) return null;
  const a = publicado.aviso;
  const primera = publicado.noticias.find((n) => n.id === a?.id && n.enlace === a?.enlace) || publicado.noticias[0];
  const lista = [primera, ...publicado.noticias.filter((n) => n !== primera)];
  const letra = "font-family:Verdana,Arial,sans-serif;";
  const noticias = lista.map((n) => `
<tr><td style="padding:22px 24px;border-top:3px solid #463f52;${letra}">
<h2 style="margin:0 0 8px;font-size:19px;line-height:1.35;color:#d4b273;">${seguro(n.titular)}</h2>
<p style="margin:0 0 10px;font-size:15px;line-height:1.6;color:#ece4d8;">${seguro(n.quePaso)}</p>
<p style="margin:0 0 10px;font-size:15px;line-height:1.6;color:#ece4d8;border-left:3px solid #8a6f43;padding-left:12px;"><strong>Kairos opina:</strong> ${seguro(n.opina)}</p>
<p style="margin:0;font-size:14px;"><a href="${enlaceSeguro(n.enlace)}" style="color:#d4b273;">Leer en ${seguro(n.medio)}</a></p>
</td></tr>`).join("");
  const dato = a?.dato
    ? `
<tr><td style="padding:14px 24px;background:#2a2438;font-size:15px;line-height:1.6;color:#ece4d8;${letra}"><strong style="color:#d4b273;">Dato útil:</strong> ${seguro(a.dato)} (${seguro(a.datoMedio)}).</td></tr>`
    : "";
  const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>El Diario de Kairos</title></head>
<body style="margin:0;padding:0;background:#12101a;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#12101a;"><tr><td align="center" style="padding:16px 8px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#1c1922;border:3px solid #8a6f43;">
<tr><td style="padding:24px;${letra}">
<img src="${SITIO}/icons/cacerola-192.png" width="64" height="64" alt="" style="display:block;margin-bottom:12px;">
<h1 style="margin:0;font-size:24px;color:#d4b273;">${a?.sobrio ? "Para que lo sepas" : "¡Que se entere la gente!"}</h1>
<p style="margin:6px 0 0;font-size:14px;color:#b8afa2;">El Diario de Kairos. ${fechaLarga(dia)}.</p>
</td></tr>${dato}${noticias}
<tr><td style="padding:22px 24px;border-top:3px solid #463f52;font-size:13px;line-height:1.6;color:#b8afa2;${letra}">
<p style="margin:0 0 8px;"><a href="${SITIO}/" style="color:#d4b273;">Conversar con Kairos sobre esto</a></p>
<p style="margin:0 0 8px;">Kairos es un personaje hecho con IA: elige y comenta noticias de otros medios. Si algo te importa, léelo en la fuente.</p>
<p style="margin:0;">Te llega porque te inscribiste en kairos.palanka.cl. <a href="{{ unsubscribe }}" style="color:#d4b273;">Darme de baja</a>. Palanka SpA, Chile. hola@palanka.cl</p>
</td></tr>
</table></td></tr></table></body></html>`;
  return { asunto: `${a?.sobrio ? "" : "¡Que se entere la gente! "}${primera.titular}`.replace(/\{(?=[{%])/g, "("), html };
}

/** Manda el diario de hoy a la lista, una sola vez al día. Devuelve qué pasó. */
export async function mandarCorreo(env, dia, buscar = fetch) {
  if (!correoListo(env) || !env.MURO) return "apagado";
  const correo = armarCorreo(await leerPublicado(env), dia);
  if (!correo) return "sin-diario";
  if (!(await inscritos(env, buscar))) return "sin-inscritos";
  // Se reserva antes de mandar: si el cron se repite, no salen dos.
  if (!(await reservar(env.MURO, `diario:${dia}`, 1))) return "ya-salio";
  const campana = await brevo(env, buscar, "POST", "/emailCampaigns", {
    name: `Kairos ${dia}`,
    subject: correo.asunto,
    sender: { name: "Kairos Del Río", email: env.CORREO_DE },
    htmlContent: correo.html,
    recipients: { listIds: [numero(env.BREVO_LISTA)] },
  });
  if (!campana.bien || !numero(campana.datos.id)) return "falla";
  return (await brevo(env, buscar, "POST", `/emailCampaigns/${campana.datos.id}/sendNow`)).bien ? "enviado" : "falla";
}
