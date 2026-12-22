// Contadores de la portada (Pau, 22-12-2026): visitas del sitio y la encuesta de qué
// contador le gustaría ver a la gente. Solo números en el KV CONTADORES: ni IP, ni
// identificadores. Los números son aproximados (KV no suma exacto si dos escriben a la vez).
// Lo que se escribe en "otro" va a Analytics Engine (como la encuesta), nunca se muestra.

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
  return { visitas, votos: await votos(env) };
}

// POST /contadores/voto { opcion, otro? } → { votos } | null si no vale
export async function atenderVoto(env, datos) {
  const opcion = datos?.opcion;
  if (!OPCIONES_VOTO.includes(opcion)) return null;
  await sumar(env, claveVoto(opcion));
  const otro = typeof datos.otro === "string" ? datos.otro.trim().slice(0, 80) : "";
  if (opcion === "otro" && otro) {
    try {
      env.ENCUESTA?.writeDataPoint({ indexes: ["contador"], blobs: [otro], doubles: [1] });
    } catch { /* da igual */ }
  }
  return { votos: await votos(env) };
}
