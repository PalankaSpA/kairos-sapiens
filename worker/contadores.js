// Contadores de la portada (Pau, 22-12-2026): visitas del sitio y la encuesta de qué
// contador le gustaría ver a la gente. Solo números en el KV CONTADORES: ni IP, ni
// identificadores. Los números son aproximados (KV no suma exacto si dos escriben a la vez).
// Lo que se escribe en "otro" y los medios que recomienda la gente quedan en una lista corta
// en el KV (las últimas 100, 90 días), solo el texto y el día, para que Pau las lea en
// diario-admin.html. Nunca se muestran en el sitio ni entran solas al diario.

export const OPCIONES_VOTO = ["gabinete", "renuncias", "otro"];
const CLAVE_VISITAS = "contador:visitas";
const claveVoto = (op) => `contador:voto:${op}`;

async function leerNumero(env, clave) {
  try {
    return Number(await env.CONTADORES.get(clave)) || 0;
  } catch {
    return 0;
  }
}

async function sumar(env, clave) {
  const n = (await leerNumero(env, clave)) + 1;
  try {
    await env.CONTADORES.put(clave, String(n));
  } catch { /* si KV falla, el número no sube y nada más */ }
  return n;
}

async function votos(env) {
  const out = {};
  for (const op of OPCIONES_VOTO) out[op] = await leerNumero(env, claveVoto(op));
  return out;
}

// POST /contadores { visita: bool } → { visitas, votos }
export async function atenderContadores(env, datos) {
  const visitas = datos?.visita === true ? await sumar(env, CLAVE_VISITAS) : await leerNumero(env, CLAVE_VISITAS);
  // recomendar: avisa al sitio que este Worker ya recibe medios recomendados.
  return { visitas, votos: await votos(env), recomendar: true };
}

// POST /contadores/voto { opcion, otro? } → { votos } | null si no vale
export async function atenderVoto(env, datos) {
  const opcion = datos?.opcion;
  if (!OPCIONES_VOTO.includes(opcion)) return null;
  await sumar(env, claveVoto(opcion));
  const otro = typeof datos.otro === "string" ? datos.otro.trim().slice(0, 80) : "";
  if (opcion === "otro" && otro) await anotarSugerencia(env, "contador", otro);
  return { votos: await votos(env) };
}

// POST /contadores/fuente { fuente } → { ok } | null si viene vacía (Pau, 23-12-2026:
// "fuentes de noticias que nos recomiendan"). Solo el texto y el día, al KV (90 días),
// para que Pau las revise. Nunca entra sola al diario ni se muestra en el sitio.
export async function atenderFuente(env, datos, hoy) {
  const fuente = typeof datos?.fuente === "string" ? datos.fuente.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  if (fuente.length < 2) return null;
  await anotarSugerencia(env, "fuente", fuente, hoy);
  return { ok: true };
}

// Temas que la gente le sugiere a Kairos para seguir (temas.html). Le llegan a Pau, que
// decide si lo suma: un especial automático por persona gastaría IA por cada una.
export async function atenderTema(env, datos, hoy) {
  const tema = typeof datos?.tema === "string" ? datos.tema.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  if (tema.length < 3) return null;
  await anotarSugerencia(env, "tema", tema, hoy);
  return { ok: true };
}

const CLAVE_SUGERENCIAS = "contador:sugerencias";
const MAXIMO_SUGERENCIAS = 100;
const DIAS_SUGERENCIAS = 90;
// Cada una dura 90 días desde que se escribió, como dice privacidad.html.
const vigentes = (lista, hoy) => {
  const limite = new Date(Date.parse(`${hoy}T12:00:00Z`) - DIAS_SUGERENCIAS * 86400000).toISOString().slice(0, 10);
  return lista.filter((s) => s.dia >= limite);
};

/** Saca las que cumplieron 90 días. Con el cron de la mañana. */
export async function limpiarSugerencias(env, hoy) {
  const lista = await leerSugerencias(env);
  const quedan = vigentes(lista, hoy);
  if (quedan.length === lista.length) return;
  if (quedan.length) await env.CONTADORES.put(CLAVE_SUGERENCIAS, JSON.stringify(quedan), { expirationTtl: 60 * 60 * 24 * DIAS_SUGERENCIAS });
  else await env.CONTADORES.delete(CLAVE_SUGERENCIAS);
}

export async function leerSugerencias(env) {
  try {
    const t = await env.CONTADORES.get(CLAVE_SUGERENCIAS);
    const lista = t ? JSON.parse(t) : [];
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

async function anotarSugerencia(env, tipo, texto, hoy = new Date().toISOString().slice(0, 10)) {
  const lista = await leerSugerencias(env);
  lista.unshift({ tipo, texto, dia: hoy });
  try {
    await env.CONTADORES.put(CLAVE_SUGERENCIAS, JSON.stringify(lista.slice(0, MAXIMO_SUGERENCIAS)), { expirationTtl: 60 * 60 * 24 * 90 });
  } catch { /* si KV falla, se pierde esta y nada más */ }
}
