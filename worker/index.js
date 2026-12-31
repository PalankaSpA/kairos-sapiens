// kairos-proxy: el Worker que conecta a Kairos con el modelo.
// Reemplaza al proxy anterior, que dejaba pasar cualquier pedido sin tope.
//
// Qué protege:
// - Solo responde a pedidos desde el sitio de Kairos (ORIGENES_PERMITIDOS).
// - Tope diario de llamadas al modelo (TOPE_DIARIO), contado en D1 por día de Chile
//   (cupos.js). Es la protección de costo: aunque alguien falsifique el origen desde fuera
//   del navegador, nunca se gasta más que el tope.
// - Límite de pedidos por minuto y por conexión, para que uno solo no se coma el día.
// - Largos máximos para el prompt y los mensajes, y tope de tokens de salida.
//
// Qué no hace: no guarda ni loguea nada de la conversación (el Worker no escribe nada en los registros), y no
// guarda IPs ni identificadores: la IP se usa solo en el momento, para el limitador de
// Cloudflare. El contador solo tiene un número por día.
//
// Contrato (igual al anterior, para no tocar index.html):
//   POST / con { system: string, messages: [{ role: "user"|"assistant", content: string }] }
//   Un mensaje "user" por pedido puede traer además `imagen` (data URI JPEG): una captura.
//   → 200 { text }  |  4xx/5xx { error }

import { atenderContadores, atenderVoto, atenderFuente, atenderTema, leerSugerencias, limpiarSugerencias } from "./contadores.js";
import { leerCupo, limpiarCupos, reservarCupo } from "./cupos.js";
import { armarBorrador, guardarBorrador, leerBorrador, leerPublicado, prepararPublicacion, publicacionAutomatica, claveCorrecta, EDICIONES, EDICION_INICIAL, unirEdicion, edicionPorCron, edicionPorHora, archivar, conservarArchivo, paginaDelIndice, leerEdicion, yaPublicadas, estadoFuentes, bajarFeed } from "./diario.js";
import { crearPago, contarPago, confirmarPago, estadoDonaciones } from "./donar.js";
import { atenderAvisos, CRONS_AVISO, estadoAvisos, HORA_AVISO, horaEnChile, mandarAvisos } from "./avisos.js";
import { inscribir, mandarCorreo } from "./correo.js";
import { CRONS_MICHIS, estadoMichis, estadoPublico, HORA_MICHIS, probarMichis, publicarMichis, servirMichis, tocaMichis } from "./michis.js";
import { armarMuestra, CRONS_BUENA, CRONS_INSTAGRAM, CRONS_PROGRAMADOS, CRONS_REEL, CRONS_REFLEXION, estadoInstagram, HORA_BUENA, HORA_INSTAGRAM, HORA_PROGRAMADOS, instagramDelDia, probarConexion, publicarEnInstagram, publicarProgramado, publicarReel, reelDeAhora, tocaReelDeReflexion, servirImagen } from "./instagram.js";
import { lanzarTarea, lanzarVideo } from "./github.js";
import { armarCorto, armarDiario, armarNoticiero, CRON_BUENA, CRON_ESPECIAL, CRON_NOTICIERO, leerCorto, leerNoticiero } from "./noticiero.js";
import { armarPreguntas, leerPreguntas, probarYouTube } from "./preguntas.js";
import { actualizarTemasPropios, atenderTemaPropio, estadoTemaPropio, limpiarTemas, temaAbierto } from "./tema-propio.js";
import { borradorDeFrase, diaDeVideo, leerReflexiones, leerVideo, publicarReflexion, quitarReflexion, reflexionDeLaSemana, videoDeLaSemana } from "./reflexiones.js";
import { atenderMuro, leerMuro, limpiarMuro } from "./muro.js";
import { actualizarLinea, atenderLinea, leerEspera, leerLinea } from "./linea.js";
import { leerPasado, pedirPasado } from "./pasado.js";
import { especialesConfig, guardarTema, vigente, bajarTodas, leerEspecial, actualizarEspecial, actualizarEspeciales, listaEspeciales, leFalta } from "./especiales.js";

const MODELO_POR_DEFECTO = "@cf/deepseek-ai/deepseek-v4.1-flash-1017";
// 26-12-2026: con 20.000, conversar del Mapocho y subir una captura pasaba el límite y Kairos
// no respondía nunca. El prompt solo ya mide 14.000; el sitio no arma más de 28.000.
const LARGO_MAXIMO_SYSTEM = 32000;
const LARGO_MAXIMO_MENSAJE = 4000;
const MAXIMO_MENSAJES = 16;
// Todos los mensajes juntos. Si pasan, se sueltan los más viejos: así una llamada no puede
// costar varias veces lo que cuesta una conversación normal.
const LARGO_MAXIMO_CONVERSACION = 24000;
// Lo que puede pesar un pedido, en bytes: el chat puede traer una captura.
const PESO_MAXIMO_CHAT = 2_600_000;
const PESO_MAXIMO = 256_000;
// Captura en base64. El sitio la achica a ~1300×1300 px (0,2 a 0,8 MB); esto deja holgura.
const LARGO_MAXIMO_IMAGEN = 2_000_000;
const FORMATO_IMAGEN = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
const TOKENS_SALIDA = 700;
const PLAZO_MS = 55000;

function origenesPermitidos(env) {
  return String(env.ORIGENES_PERMITIDOS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

function cabecerasCors(origen) {
  return {
    "Access-Control-Allow-Origin": origen,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function responder(cuerpo, estado, origen) {
  const cabeceras = { "Content-Type": "application/json; charset=utf-8" };
  if (origen) Object.assign(cabeceras, cabecerasCors(origen));
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: cabeceras });
}

/** Fecha de hoy en Chile, AAAA-MM-DD. */
export function hoyEnChile(ahora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ahora);
}

/** Valida el pedido. Devuelve { system, messages } o null. */
export function validarPedido(datos) {
  if (typeof datos !== "object" || datos === null) return null;
  const { system, messages } = datos;
  if (typeof system !== "string" || system.length === 0 || system.length > LARGO_MAXIMO_SYSTEM)
    return null;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAXIMO_MENSAJES)
    return null;
  const limpios = [];
  let conImagen = false;
  for (const m of messages) {
    if (typeof m !== "object" || m === null) return null;
    if (m.role !== "user" && m.role !== "assistant") return null;
    if (typeof m.content !== "string" || m.content.length === 0) return null;
    if (m.content.length > LARGO_MAXIMO_MENSAJE) return null;
    if (m.imagen === undefined) {
      limpios.push({ role: m.role, content: m.content });
      continue;
    }
    // Una sola captura por pedido, y solo de la persona. Nunca una dirección web: el modelo
    // iría a buscarla.
    if (conImagen || m.role !== "user" || typeof m.imagen !== "string") return null;
    if (m.imagen.length > LARGO_MAXIMO_IMAGEN || !FORMATO_IMAGEN.test(m.imagen)) return null;
    conImagen = true;
    limpios.push({
      role: "user",
      content: [
        { type: "text", text: m.content },
        { type: "image_url", image_url: { url: m.imagen } },
      ],
    });
  }
  if (limpios[0].role !== "user") return null;
  return { system, messages: recortarConversacion(limpios) };
}

/** Suelta los mensajes más viejos hasta que quepan. Siempre parte con uno de la persona. */
export function recortarConversacion(messages, maximo = LARGO_MAXIMO_CONVERSACION) {
  const largo = (m) => (typeof m.content === "string" ? m.content : m.content[0].text).length;
  let total = messages.reduce((n, m) => n + largo(m), 0);
  let desde = 0;
  while (desde < messages.length - 1 && (total > maximo || messages[desde].role !== "user")) total -= largo(messages[desde++]);
  return messages.slice(desde);
}

/** El JSON del pedido. Lanza si pesa más de `maximo` bytes, sin leer el resto. */
async function leerCuerpo(request, maximo) {
  if (Number(request.headers.get("Content-Length")) > maximo) throw new Error("muy-pesado");
  const lector = request.body?.getReader();
  if (!lector) throw new Error("vacio");
  const letras = new TextDecoder();
  let texto = "";
  let peso = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    peso += value.byteLength;
    if (peso > maximo) {
      await lector.cancel().catch(() => null);
      throw new Error("muy-pesado");
    }
    texto += letras.decode(value, { stream: true });
  }
  return JSON.parse(texto + letras.decode());
}

/**
 * ¿Esta conexión va muy seguido? La IP se usa solo aquí, en el momento: no se guarda. Sin IP el
 * pedido viene de otro Worker nuestro (Michi Tarot lee el tarrito así) y no se limita.
 */
async function muySeguido(limite, request, clave) {
  const ip = request.headers.get("CF-Connecting-IP");
  if (!limite || !ip) return false;
  const r = await limite.limit({ key: `${clave}:${ip}` }).catch(() => null);
  return r?.success === false;
}

/**
 * Reserva una llamada del tope diario. Devuelve false si ya no queda cupo. Es exacto aunque
 * lleguen muchos pedidos juntos. Si la base falla, no se llama al modelo: un rato de Kairos
 * dormido es mejor que gastar sin saber cuánto.
 */
export async function reservarLlamada(env, ahora = new Date()) {
  // Lo que liberaron las donaciones de hoy se suma al tope (Pau, 23-12-2026).
  return reservarCupo(env, "llamadas", hoyEnChile(ahora), Number(env.TOPE_DIARIO) || 0, true);
}

/**
 * El cupo común de hoy (Pau, 23-12-2026: "si alguien dona se liberan más"): cuántas
 * llamadas van, el total del día (tope + lo liberado) y lo liberado por donaciones.
 * Lo lee la portada desde /contadores.
 */
export async function estadoCupo(env, dia) {
  const tope = Number(env.TOPE_DIARIO) || 0;
  try {
    const [usadas, extra] = await Promise.all([leerCupo(env, "llamadas", dia), leerCupo(env, "extra", dia)]);
    return { usadas: Math.min(usadas, tope + extra), total: tope + extra, extra };
  } catch {
    return null;
  }
}

async function pedirAlModelo(env, system, messages) {
  let temporizador;
  const plazo = new Promise((resolver) => {
    temporizador = setTimeout(() => resolver(null), PLAZO_MS);
  });
  try {
    const pedido = env.AI.run(env.MODELO || MODELO_POR_DEFECTO, {
      messages: [{ role: "system", content: system }, ...messages],
      temperature: 0.8,
      // DeepSeek V4.1 piensa antes de responder si no se le dice; "none" lo apaga
      // (igual que Melisa en Michi Tarot).
      reasoning_effort: "none",
      max_completion_tokens: TOKENS_SALIDA,
    }).then((cuerpo) => {
      let contenido = cuerpo?.choices?.[0]?.message?.content ?? cuerpo?.response;
      // A veces el modelo deja pasar un token especial (<|endoftext|>): se corta ahí.
      if (typeof contenido === "string") contenido = contenido.split("<|")[0];
      return typeof contenido === "string" && contenido.trim() ? contenido.trim() : null;
    });
    return await Promise.race([pedido, plazo]);
  } catch {
    return null;
  } finally {
    clearTimeout(temporizador);
  }
}


// ---------- Encuesta anónima y regalo para Michi Tarot (Pau, 21-12-2026) ----------
//
// Al final de una conversación, la persona puede contar qué le gusta de Kairos, qué no
// y qué le gustaría. Se guarda SOLO lo que escribe en la encuesta (en Analytics Engine,
// dataset kairos_encuesta, que lo borra a los 3 meses): ni la conversación, ni IP, ni
// identificadores. De regalo recibe un código de 1 lectura con Melisa en Michi Tarot,
// del mismo tipo que los de Michi (`codigo:MICHI-XXXX-XXXX` en su KV), con tope diario.

const LARGO_MAXIMO_RESPUESTA = 500;
const ALFABETO_CODIGO = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const VIGENCIA_REGALO_S = 60 * 60 * 24 * 60; // 60 días

function textoEncuesta(valor) {
  if (typeof valor !== "string") return "";
  return valor.replace(/\s+/g, " ").trim().slice(0, LARGO_MAXIMO_RESPUESTA);
}

/** Valida la encuesta. Devuelve las respuestas limpias, o null si no trae nada. */
// Pau, 23-12-2026: "¿Qué te gustaría ver a futuro en la web?" (varias a la vez). Son
// ideas para medir interés; ninguna está construida.
export const FUTURO_ENCUESTA = ["socializar", "chascarros", "candidato", "presidente"];

export function validarEncuesta(datos) {
  if (typeof datos !== "object" || datos === null) return null;
  const respuestas = {
    gusta: textoEncuesta(datos.gusta),
    noGusta: textoEncuesta(datos.noGusta),
    quisiera: textoEncuesta(datos.quisiera),
    estado: textoEncuesta(datos.estado).slice(0, 20),
    volver: ["si", "tal-vez", "no"].includes(datos.volver) ? datos.volver : "",
    futuro: FUTURO_ENCUESTA.filter((f) => Array.isArray(datos.futuro) && datos.futuro.includes(f)).join(","),
  };
  if (!respuestas.volver && !respuestas.gusta && !respuestas.noGusta && !respuestas.quisiera && !respuestas.futuro)
    return null;
  return respuestas;
}

export function generarCodigo(fuente = crypto) {
  const bytes = new Uint8Array(8);
  fuente.getRandomValues(bytes);
  const letras = [...bytes].map((b) => ALFABETO_CODIGO[b % ALFABETO_CODIGO.length]).join("");
  return `MICHI-${letras.slice(0, 4)}-${letras.slice(4)}`;
}

/** Crea un código de regalo si queda cupo hoy. Devuelve el código o null. */
export async function crearRegalo(env, ahora = new Date()) {
  const tope = Number(env.TOPE_REGALOS_DIARIO) || 0;
  if (tope <= 0 || !env.MICHI_CODIGOS) return null;
  try {
    if (!(await reservarCupo(env, "regalos", hoyEnChile(ahora), tope))) return null;
    const codigo = generarCodigo();
    await env.MICHI_CODIGOS.put(`codigo:${codigo}`, JSON.stringify({ creditos: 1 }), {
      expirationTtl: VIGENCIA_REGALO_S,
    });
    return codigo;
  } catch {
    return null;
  }
}

async function atenderEncuesta(env, datos, origen) {
  const respuestas = validarEncuesta(datos);
  if (!respuestas) return responder({ error: "encuesta-vacia" }, 400, origen);
  try {
    env.ENCUESTA?.writeDataPoint({
      indexes: ["kairos"],
      // blob1 gusta, blob2 no le gustó, blob3 quisiera, blob4 estado, blob5 volvería,
      // blob6 lo que le gustaría ver a futuro (separado por comas)
      blobs: [respuestas.gusta, respuestas.noGusta, respuestas.quisiera, respuestas.estado, respuestas.volver, respuestas.futuro],
      doubles: [1],
    });
  } catch {
    // Si Analytics Engine falla, la persona igual recibe su regalo.
  }
  const codigo = await crearRegalo(env);
  return responder({ ok: true, codigo }, 200, origen);
}

// ---------- El diario de Kairos (worker/diario.js) ----------

async function atenderDiarioAdmin(env, datos, origen) {
  if (!claveCorrecta(datos?.clave, env.DIARIO_CLAVE)) return responder({ error: "clave-incorrecta" }, 401, origen);
  const fecha = hoyEnChile();
  const edicion = EDICIONES[datos.edicion] ? datos.edicion : edicionPorHora();
  if (datos.accion === "ver") {
    return responder({ fecha, edicion, borrador: await leerBorrador(env, fecha, edicion), publicado: await leerPublicado(env), sugerencias: await leerSugerencias(env) }, 200, origen);
  }
  if (datos.accion === "armar") {
    // Volver a armar gasta una llamada al modelo: a lo más 3 veces al día.
    const clave = `diario:armados:${fecha}`;
    const hechos = Number(await env.CONTADORES.get(clave)) || 0;
    if (hechos >= 3) return responder({ error: "sin-cupo" }, 429, origen);
    await env.CONTADORES.put(clave, String(hechos + 1), { expirationTtl: 60 * 60 * 48 });
    const borrador = await armarBorrador(env, fecha, new Date(), { reservar: () => reservarLlamada(env) }, edicion, await yaPublicadas(env, fecha, edicion), minimoDe(edicion), await temasLargos(env, fecha));
    await guardarBorrador(env, borrador);
    const publicado = await publicarSolo(env, borrador);
    return responder({ fecha, edicion, borrador, publicado }, 200, origen);
  }
  if (datos.accion === "publicar") {
    const publicacion = prepararPublicacion(await leerBorrador(env, datos.fecha || fecha, edicion), datos.elegidas);
    if (!publicacion) return responder({ error: "pedido-invalido" }, 400, origen);
    publicacion.publicado = new Date().toISOString();
    const base = EDICIONES[publicacion.edicion]?.crece;
    const final = base ? unirEdicion(publicacion, await leerEdicion(env, `${publicacion.fecha}:${base}`).catch(() => null)) : publicacion;
    await env.CONTADORES.put("diario:publicado", JSON.stringify(final));
    await archivar(env, final);
    return responder({ ok: true, publicado: final }, 200, origen);
  }
  if (datos.accion === "publicar-todo") {
    const publicado = await publicarSolo(env, await leerBorrador(env, datos.fecha || fecha, edicion));
    if (!publicado) return responder({ error: "pedido-invalido" }, 400, origen);
    return responder({ ok: true, publicado }, 200, origen);
  }
  // Volver a escribir el guion del noticiero (noticiero.js), sin esperar al domingo.
  if (datos.accion === "noticiero") {
    const guion = await armarNoticiero(env, fecha).catch(() => null);
    return guion ? responder({ guion }, 200, origen) : responder({ error: "sin-noticiero" }, 503, origen);
  }
  // El short de una edición que ya salió.
  if (datos.accion === "corto") {
    const guion = await armarCorto(env, fecha, edicion).catch(() => null);
    return guion ? responder({ guion }, 200, origen) : responder({ error: "sin-noticiero" }, 503, origen);
  }
  // El Instagram de los michis (michis.js): cómo va y si el permiso sirve. No publica nada.
  if (["michis", "michis-conexion"].includes(datos.accion)) {
    try {
      const resultado = datos.accion === "michis-conexion" ? await probarMichis(env) : null;
      return responder({ resultado, ...(await estadoMichis(env, hoyEnChile())) }, 200, origen);
    } catch (e) {
      return responder({ error: "instagram-caido", detalle: String(e?.message || "").slice(0, 200) }, 503, origen);
    }
  }
  // El carrusel de Instagram (instagram.js): cómo va, una muestra sin publicar y publicar ahora.
  if (["instagram", "instagram-conexion", "instagram-muestra", "instagram-publicar"].includes(datos.accion)) {
    try {
      const resultado = datos.accion === "instagram-muestra" ? await armarMuestra(env, fecha)
        : datos.accion === "instagram-conexion" ? await probarConexion(env)
        : datos.accion === "instagram-publicar" ? await publicarEnInstagram(env, fecha) : null;
      return responder({ fecha, resultado, ...(await estadoInstagram(env)) }, 200, origen);
    } catch (e) {
      return responder({ error: "instagram-caido", detalle: String(e?.message || "").slice(0, 200) }, 503, origen);
    }
  }
  // Las reflexiones (reflexiones.js). Publicar o quitar rehace las páginas al tiro.
  if (datos.accion === "reflexion-escribir") {
    const r = await borradorDeFrase(env, fecha, datos).catch(() => ({ error: "sin-reflexion" }));
    return responder(r, r.error ? 400 : 200, origen);
  }
  if (datos.accion === "reflexion-publicar" || datos.accion === "reflexion-quitar") {
    const r = datos.accion === "reflexion-publicar" ? await publicarReflexion(env, fecha, datos.reflexion)
      : (await quitarReflexion(env, datos.id)) ? { ok: true } : { error: "pedido-invalido" };
    if (!r.error) await lanzarTarea(env, "paginas.yml");
    return responder(r, r.error ? 400 : 200, origen);
  }
  if (datos.accion === "despublicar") {
    await env.CONTADORES.delete("diario:publicado");
    return responder({ ok: true }, 200, origen);
  }
  return responder({ error: "pedido-invalido" }, 400, origen);
}

// Publica el borrador entero si salió bien; si no, queda el diario anterior. La edición
// que crece (media mañana) se publica junto a la que contiene.
async function publicarSolo(env, borrador) {
  let pub = publicacionAutomatica(borrador);
  if (!pub) return null;
  const base = EDICIONES[pub.edicion]?.crece;
  if (base) pub = unirEdicion(pub, await leerEdicion(env, `${pub.fecha}:${base}`).catch(() => null));
  await env.CONTADORES.put("diario:publicado", JSON.stringify(pub));
  await archivar(env, pub);
  return pub;
}

// Lo nuevo de media mañana puede ser poco: basta 1 noticia, porque se suma a lo de antes.
const minimoDe = (edicion) => (EDICIONES[edicion]?.crece ? 1 : undefined);

// Las palabras de los especiales en curso (no los mini): tienen tope de noticias por edición.
const temasLargos = async (env, fecha) =>
  (await especialesConfig(env)).filter((e) => !e.breve && vigente(e, fecha)).map((e) => e.claves);

// Crons (wrangler.jsonc, "triggers"): cada uno arma su edición y la publica sola.
async function armarDiarioDeHoy(env, edicion) {
  const fecha = hoyEnChile();
  if (await leerBorrador(env, fecha, edicion)) return;
  const borrador = await armarBorrador(env, fecha, new Date(), { reservar: () => reservarLlamada(env) }, edicion, await yaPublicadas(env, fecha, edicion), minimoDe(edicion), await temasLargos(env, fecha));
  await guardarBorrador(env, borrador);
  await publicarSolo(env, borrador);
}

// Cada edición también pone al día los especiales vigentes (Pau, 24-12-2026).
async function edicionCompleta(env, edicion) {
  await armarDiarioDeHoy(env, edicion).catch(() => null);
  // El guion de cada edición se escribe siempre, porque el domingo se juntan todos. A YouTube van el de la mañana (Pau, 29-12-2026) y el de la noche;
  // a mediodía sale el youtuber, que no depende de las noticias (Pau, 28-12-2026).
  const corto = await armarCorto(env, hoyEnChile(), edicion).catch(() => null);
  if (edicion === "mediamanana") await lanzarVideo(env, "youtuber");
  else if (corto) await lanzarVideo(env, edicion);
  // Con la edición de la noche ya está todo lo del día: el noticiero de las 21:00 (Pau, 29-12-2026).
  if (edicion === "noche" && (await armarDiario(env, hoyEnChile()).catch(() => null))) await lanzarVideo(env, "diario");
  await conservarArchivo(env).catch(() => null);
  // La reflexión de la semana (reflexiones.js), antes de escribir las páginas.
  if (edicion === EDICION_INICIAL) await reflexionDeLaSemana(env, hoyEnChile()).catch(() => null);
  await lanzarTarea(env, "paginas.yml");
  // Y su video, que sale a las 19:00. Se lanza siempre: puede haber un guion escrito a mano en el repo. Sin guion de hoy, la tarea no hace nada.
  if (edicion === EDICION_INICIAL && diaDeVideo(hoyEnChile())) {
    await videoDeLaSemana(env, hoyEnChile()).catch(() => null);
    await lanzarVideo(env, "reflexion");
  }
  await actualizarLinea(env, hoyEnChile(), edicion).catch(() => null);
  // Los feeds se bajan una vez y sirven para los especiales y para los temas propios.
  const yaBajadas = await bajarTodas((f) => bajarFeed(f, env));
  await actualizarEspeciales(env, hoyEnChile(), new Date(), { edicion, yaBajadas }).catch(() => null);
  if (temaAbierto(env)) await actualizarTemasPropios(env, hoyEnChile(), new Date(), { edicion, yaBajadas }).catch(() => null);
}

const ESCRIBEN = ["/encuesta", "/donar", "/donar/confirmar", "/contadores/voto", "/contadores/fuente", "/contadores/tema"];

export default {
  async scheduled(evento, env, ctx) {
    // La cacerola tiene sus propios crons: uno cae a las 8:00 en verano y el otro en invierno.
    if (CRONS_AVISO.includes(evento?.cron)) {
      const ahora = new Date(evento.scheduledTime ?? Date.now());
      if (horaEnChile(ahora) !== HORA_AVISO) return;
      ctx.waitUntil(mandarAvisos(env, hoyEnChile(ahora), ahora));
      ctx.waitUntil(mandarCorreo(env, hoyEnChile(ahora)).catch(() => null));
      return;
    }
    // El carrusel de Instagram, igual: uno de los dos cae a las 13:00.
    if (CRONS_INSTAGRAM.includes(evento?.cron)) {
      const ahora = new Date(evento.scheduledTime ?? Date.now());
      if (horaEnChile(ahora) === HORA_INSTAGRAM) ctx.waitUntil(instagramDelDia(env, hoyEnChile(ahora)).catch(() => null));
      return;
    }
    // Lo que toque en el Instagram de los michis (michis-calendario.js). A la hora de siempre se renueva el permiso.
    if (CRONS_MICHIS.includes(evento?.cron)) {
      const ahora = new Date(evento.scheduledTime ?? Date.now());
      if (horaEnChile(ahora) === HORA_MICHIS || tocaMichis(hoyEnChile(ahora), horaEnChile(ahora))) ctx.waitUntil(publicarMichis(env, hoyEnChile(ahora), horaEnChile(ahora)).catch(() => null));
      return;
    }
    // Los reels de la campaña (programados.js), a las 19:30 en Chile.
    if (CRONS_PROGRAMADOS.includes(evento?.cron)) {
      const ahora = new Date(evento.scheduledTime ?? Date.now());
      if (horaEnChile(ahora) === HORA_PROGRAMADOS) ctx.waitUntil(publicarProgramado(env, hoyEnChile(ahora)).catch(() => null));
      return;
    }
    // El reel del día, cuando su video ya salió en YouTube.
    if (CRONS_REEL.includes(evento?.cron)) {
      const ahora = new Date(evento.scheduledTime ?? Date.now());
      const cual = reelDeAhora(hoyEnChile(ahora), horaEnChile(ahora));
      if (cual) ctx.waitUntil(publicarReel(env, hoyEnChile(ahora), cual).catch(() => null));
      if (tocaReelDeReflexion(hoyEnChile(ahora), horaEnChile(ahora))) ctx.waitUntil(publicarReel(env, hoyEnChile(ahora), "reflexion").catch(() => null));
      return;
    }
    // El de la reflexión de la semana. Los CRONS_REEL de arriba lo siguen intentando más tarde.
    if (CRONS_REFLEXION.includes(evento?.cron)) {
      const ahora = new Date(evento.scheduledTime ?? Date.now());
      if (tocaReelDeReflexion(hoyEnChile(ahora), horaEnChile(ahora))) ctx.waitUntil(publicarReel(env, hoyEnChile(ahora), "reflexion").catch(() => null));
      return;
    }
    // La buena noticia del día: primero su video y, cuando ya salió en YouTube, el reel.
    if (evento?.cron === CRON_BUENA) {
      ctx.waitUntil(lanzarVideo(env, "buena").catch(() => null));
      return;
    }
    if (CRONS_BUENA.includes(evento?.cron)) {
      const ahora = new Date(evento.scheduledTime ?? Date.now());
      if (horaEnChile(ahora) >= HORA_BUENA) ctx.waitUntil(publicarReel(env, hoyEnChile(ahora), "buena").catch(() => null));
      return;
    }
    // El noticiero en video: los domingos se escribe el guion con lo de la semana.
    if (evento?.cron === CRON_NOTICIERO) {
      const dia = hoyEnChile(new Date(evento.scheduledTime ?? Date.now()));
      ctx.waitUntil(armarNoticiero(env, dia).catch(() => null));
      ctx.waitUntil(armarPreguntas(env, dia).catch(() => null));
      return;
    }
    // Más tarde se arma el video. Si Pau ya aprobó las preguntas, el video ya salió y esta tarea no hace nada.
    if (evento?.cron === CRON_ESPECIAL) {
      const dia = hoyEnChile(new Date(evento.scheduledTime ?? Date.now()));
      ctx.waitUntil(leerNoticiero(env).then((g) => g?.fecha === dia && lanzarVideo(env, "domingo")).catch(() => null));
      return;
    }
    const edicion = edicionPorCron(evento?.cron);
    ctx.waitUntil(edicionCompleta(env, edicion));
    if (edicion === EDICION_INICIAL) {
      ctx.waitUntil(limpiarMuro(env));
      ctx.waitUntil(limpiarTemas(env).catch(() => null));
      ctx.waitUntil(limpiarCupos(env, hoyEnChile()).catch(() => null));
      ctx.waitUntil(limpiarSugerencias(env, hoyEnChile()).catch(() => null));
    }
  },

  async fetch(request, env, ctx) {
    // Aviso de Mercado Pago (worker/donar.js): llega sin Origin. Igual se le pregunta a
    // Mercado Pago por el pago, así que un aviso falso no suma nada.
    if (request.method === "POST" && new URL(request.url).pathname === "/donar/aviso") {
      const url = new URL(request.url);
      const cuerpo = await leerCuerpo(request, PESO_MAXIMO).catch(() => ({}));
      const id = cuerpo?.data?.id || url.searchParams.get("data.id") || url.searchParams.get("id");
      const tipo = cuerpo?.type || cuerpo?.topic || url.searchParams.get("type") || url.searchParams.get("topic");
      if ((tipo === "order" || String(tipo || "").startsWith("order")) && id) {
        const r = await contarPago(env, id, undefined, hoyEnChile()).catch(() => null);
        // Si falló algo pasajero, un 500 hace que Mercado Pago vuelva a avisar.
        if (!r || r.estado === 502) return new Response(null, { status: 500 });
      }
      return new Response(null, { status: 200 });
    }
    // Las imágenes del carrusel y los reels: Meta los baja sin Origin.
    if (["GET", "HEAD"].includes(request.method) && new URL(request.url).pathname.startsWith("/instagram/")) {
      const ruta = new URL(request.url).pathname;
      if (ruta === "/instagram/michis/estado") return estadoPublico(env).catch(() => new Response(null, { status: 503 }));
      if (ruta.startsWith("/instagram/michis/")) return servirMichis(ruta, request).catch(() => new Response(null, { status: 503 }));
      return servirImagen(env, new URL(request.url).pathname, request).catch(() => new Response(null, { status: 503 }));
    }
    const origen = request.headers.get("Origin") || "";
    const permitido = origenesPermitidos(env).includes(origen);

    if (request.method === "OPTIONS") {
      if (!permitido) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cabecerasCors(origen) });
    }
    if (!permitido) return responder({ error: "origen-no-permitido" }, 403);
    const ruta = new URL(request.url).pathname;
    if (request.method === "GET" && ruta === "/diario/fuentes") {
      return responder(await estadoFuentes(env), 200, origen);
    }
    if (request.method === "GET" && ruta === "/diario/archivo") {
      return responder(await paginaDelIndice(env, new URL(request.url).searchParams.get("antes")), 200, origen);
    }
    if (request.method === "GET" && ruta === "/diario") {
      const ed = new URL(request.url).searchParams.get("ed");
      if (ed) {
        const vieja = await leerEdicion(env, ed).catch(() => null);
        return vieja ? responder(vieja, 200, origen) : responder({ error: "sin-diario" }, 404, origen);
      }
      const publicado = await leerPublicado(env).catch(() => null);
      if (!publicado) return responder({ error: "sin-diario" }, 404, origen);
      return responder(publicado, 200, origen);
    }
    if (request.method === "GET" && ruta === "/reflexiones") {
      const reflexiones = await leerReflexiones(env).catch(() => null);
      return reflexiones ? responder({ reflexiones }, 200, origen) : responder({ error: "reflexiones-caidas" }, 503, origen);
    }
    // El guion del video, para .github/workflows/noticiero.yml.
    if (request.method === "GET" && ruta === "/reflexiones/video") {
      const guion = await leerVideo(env).catch(() => null);
      return guion ? responder(guion, 200, origen) : responder({ error: "sin-video" }, 404, origen);
    }
    if (request.method === "GET" && ruta === "/noticiero") {
      const corto = new URL(request.url).searchParams.get("corto");
      const guion = await (corto ? leerCorto(env, corto) : leerNoticiero(env)).catch(() => null);
      return guion ? responder(guion, 200, origen) : responder({ error: "sin-noticiero" }, 404, origen);
    }
    if (request.method === "GET" && ruta === "/noticiero/preguntas") {
      const propuestas = await leerPreguntas(env, hoyEnChile()).catch(() => null);
      return propuestas ? responder(propuestas, 200, origen) : responder({ error: "sin-preguntas" }, 404, origen);
    }
    if (request.method === "GET" && ruta === "/noticiero/youtube") {
      return responder(await probarYouTube(env, hoyEnChile()).catch(() => ({ estado: "sin-cupo" })), 200, origen);
    }
    if (request.method === "GET" && ruta === "/especiales") {
      const todos = new URL(request.url).searchParams.get("todos") === "1";
      return responder({ especiales: await listaEspeciales(env, hoyEnChile(), todos) }, 200, origen);
    }
    if (request.method === "GET" && ruta.startsWith("/especial/")) {
      const especial = (await especialesConfig(env)).find((e) => e.slug === ruta.slice("/especial/".length));
      if (!especial) return responder({ error: "sin-especial" }, 404, origen);
      const fecha = hoyEnChile();
      const estado = await leerEspecial(env, especial.slug);
      // Si el cron no alcanzó a ponerlo al día, se pone al día ahora, por detrás (con candado).
      if (vigente(especial, fecha) && leFalta(estado, fecha) && ctx) ctx.waitUntil(actualizarEspecial(env, especial, fecha).catch(() => null));
      return responder({ slug: especial.slug, titulo: especial.titulo, bajada: especial.bajada || null, vigente: vigente(especial, fecha), ...(estado || { entradas: [] }) }, 200, origen);
    }
    if (request.method === "GET" && ruta === "/avisos") {
      const r = await estadoAvisos(env).catch(() => null);
      return r ? responder(r.cuerpo, r.estado, origen) : responder({ error: "avisos-caidos" }, 503, origen);
    }
    if (request.method === "GET" && ruta === "/tema") {
      const r = estadoTemaPropio(env);
      return responder(r.cuerpo, r.estado, origen);
    }
    if (request.method === "GET" && ruta === "/linea") {
      const r = await leerLinea(env, new URL(request.url)).catch(() => null);
      return r ? responder(r.cuerpo, r.estado, origen) : responder({ error: "linea-caida" }, 503, origen);
    }
    if (request.method === "GET" && ruta === "/linea/pasado") {
      const r = await leerPasado(env, new URL(request.url)).catch(() => null);
      return r ? responder(r.cuerpo, r.estado, origen) : responder({ error: "linea-caida" }, 503, origen);
    }
    if (request.method === "GET" && ruta === "/linea/espera") {
      const r = await leerEspera(env).catch(() => null);
      return r ? responder(r.cuerpo, r.estado, origen) : responder({ error: "linea-caida" }, 503, origen);
    }
    if (request.method === "GET" && ruta === "/muro") {
      const r = await leerMuro(env, new URL(request.url)).catch(() => null);
      return r ? responder(r.cuerpo, r.estado, origen) : responder({ error: "muro-caido" }, 503, origen);
    }
    if (request.method !== "POST") return responder({ error: "solo-post" }, 405, origen);

    // Un límite para todo lo que se manda, también con la clave de Pau: si la clave buena no
    // tuviera límite, se podría probar claves sin parar. 40 por minuto alcanza para revisar.
    if (await muySeguido(env.PEDIDOS_LIMITE, request, ruta)) return responder({ error: "muy-seguido" }, 429, origen);
    // Lo que escribe en la base, en las encuestas o en Mercado Pago, más lento.
    if (ESCRIBEN.includes(ruta) && (await muySeguido(env.MURO_LIMITE, request, ruta))) return responder({ error: "muy-seguido" }, 429, origen);

    let datos;
    try {
      datos = await leerCuerpo(request, ruta === "/" ? PESO_MAXIMO_CHAT : PESO_MAXIMO);
    } catch (e) {
      return e?.message === "muy-pesado" ? responder({ error: "muy-pesado" }, 413, origen) : responder({ error: "pedido-invalido" }, 400, origen);
    }
    if (ruta === "/encuesta") return atenderEncuesta(env, datos, origen);
    if (ruta === "/diario/admin") return atenderDiarioAdmin(env, datos, origen);
    // Los temas que sigue Kairos (especiales-admin.html), con la misma clave del diario.
    if (ruta === "/especiales/admin") {
      if (!claveCorrecta(datos?.clave, env.DIARIO_CLAVE)) return responder({ error: "clave-incorrecta" }, 401, origen);
      if (datos.accion === "guardar") {
        const r = await guardarTema(env, datos.tema);
        if (r.error) return responder(r, 400, origen);
      } else if (datos.accion === "actualizar") {
        // Pau pide ponerlo al día ahora, sin esperar la próxima edición.
        const tema = (await especialesConfig(env)).find((e) => e.slug === datos.slug);
        if (!tema) return responder({ error: "slug-invalido" }, 400, origen);
        await actualizarEspecial(env, tema, hoyEnChile(), new Date(), { forzar: true });
      } else if (datos.accion !== "ver") return responder({ error: "pedido-invalido" }, 400, origen);
      const temas = (await especialesConfig(env)).map(({ claves, ...e }) => ({ ...e, palabras: e.palabras || "", palabrasCodigo: e.palabras ? null : String(claves.source) }));
      return responder({ temas, hoy: hoyEnChile() }, 200, origen);
    }
    if (ruta === "/correo") {
      const r = await inscribir(env, datos, { ip: request.headers.get("CF-Connecting-IP") || "", dia: hoyEnChile() }).catch(() => null);
      return r ? responder(r.cuerpo, r.estado, origen) : responder({ error: "correo-caido" }, 503, origen);
    }
    if (ruta === "/avisos" || ruta.startsWith("/avisos/")) {
      const r = await atenderAvisos(ruta, env, datos, { ip: request.headers.get("CF-Connecting-IP") || "", dia: hoyEnChile() }).catch(() => null);
      return r ? responder(r.cuerpo, r.estado, origen) : responder({ error: "avisos-caidos" }, 503, origen);
    }
    if (ruta.startsWith("/tema/")) {
      const r = await atenderTemaPropio(ruta, env, datos, {
        ip: request.headers.get("CF-Connecting-IP") || "",
        dia: hoyEnChile(),
        despues: ctx && ((p) => ctx.waitUntil(p)),
      }).catch(() => null);
      return r ? responder(r.cuerpo, r.estado, origen) : responder({ error: "tema-caido" }, 503, origen);
    }
    if (ruta === "/linea/pasado") {
      const r = await pedirPasado(env, datos, { ip: request.headers.get("CF-Connecting-IP") || "", dia: hoyEnChile() }).catch(() => null);
      return r ? responder(r.cuerpo, r.estado, origen) : responder({ error: "linea-caida" }, 503, origen);
    }
    if (ruta.startsWith("/linea/")) {
      const r = await atenderLinea(ruta, env, datos, {
        ip: request.headers.get("CF-Connecting-IP") || "",
        dia: hoyEnChile(),
        claveOk: claveCorrecta(datos?.clave, env.DIARIO_CLAVE),
      }).catch(() => null);
      return r ? responder(r.cuerpo, r.estado, origen) : responder({ error: "linea-caida" }, 503, origen);
    }
    if (ruta === "/muro" || ruta.startsWith("/muro/")) {
      // El muro (worker/muro.js) usa la misma clave de revisión que el diario.
      const r = await atenderMuro(ruta, env, datos, {
        ip: request.headers.get("CF-Connecting-IP") || "",
        dia: hoyEnChile(),
        claveOk: claveCorrecta(datos?.clave, env.DIARIO_CLAVE),
      }).catch(() => null);
      return r ? responder(r.cuerpo, r.estado, origen) : responder({ error: "muro-caido" }, 503, origen);
    }
    if (ruta === "/contadores") {
      const c = await atenderContadores(env, datos);
      c.donaciones = await estadoDonaciones(env, hoyEnChile()).catch(() => null);
      c.cupo = await estadoCupo(env, hoyEnChile());
      return responder(c, 200, origen);
    }
    if (ruta === "/donar") {
      const r = await crearPago(env, datos, origen);
      return responder(r.cuerpo, r.estado, origen);
    }
    if (ruta === "/donar/confirmar") {
      if (typeof datos?.referencia !== "string") return responder({ error: "pedido-invalido" }, 400, origen);
      const r = await confirmarPago(env, datos.referencia, hoyEnChile());
      return responder(r.cuerpo, r.estado, origen);
    }
    if (ruta === "/contadores/voto") {
      const r = await atenderVoto(env, datos);
      return r ? responder(r, 200, origen) : responder({ error: "pedido-invalido" }, 400, origen);
    }
    if (ruta === "/contadores/tema") {
      const r = await atenderTema(env, datos, hoyEnChile());
      return r ? responder(r, 200, origen) : responder({ error: "pedido-invalido" }, 400, origen);
    }
    if (ruta === "/contadores/fuente") {
      const r = await atenderFuente(env, datos, hoyEnChile());
      return r ? responder(r, 200, origen) : responder({ error: "pedido-invalido" }, 400, origen);
    }

    const pedido = validarPedido(datos);
    if (!pedido) return responder({ error: "pedido-invalido" }, 400, origen);

    // 503 y no 429: el sitio lee el 429 como "se acabó lo de hoy", y esto se pasa en un minuto.
    if (await muySeguido(env.CHAT_LIMITE, request, "chat")) return responder({ error: "muy-seguido" }, 503, origen);
    const hayCupo = await reservarLlamada(env).catch(() => null);
    if (hayCupo === null) return responder({ error: "kairos-dormido" }, 503, origen);
    if (!hayCupo) return responder({ error: "sin-cupo" }, 429, origen);

    const texto = await pedirAlModelo(env, pedido.system, pedido.messages);
    if (!texto) return responder({ error: "kairos-dormido" }, 503, origen);
    return responder({ text: texto }, 200, origen);
  },
};
