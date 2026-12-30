// El Instagram de los michis (Pau, 30-12-2026): lo anotado en michis-calendario.js sale solo a las
// 18:10 de Chile. Usa las mismas llamadas a Meta que el de Kairos (instagram.js), pero con su propio
// permiso (MICHI_INSTAGRAM_TOKEN), su propia cuenta y sus propias tablas: no se pueden cruzar.
import { esperarDeVerdad, estadoInstagram, leerPermiso, PLAZO_API_MS, prepararCarrusel, probarConexion, PROXY, publicarUnaVez, renovarPermiso, servirArchivo, subirReel } from "./instagram.js";
import { CALENDARIO, TEXTOS } from "./michis-calendario.js";

export const CRONS_MICHIS = ["10,40 21,22 * * *"]; // verano e invierno; la segunda vuelta es por si la primera falló
export const HORA_MICHIS = 18;
// Aquí deja los archivos .github/workflows/michis.yml.
const ARCHIVOS = "https://github.com/PalankaSpA/kairos-sapiens/releases/download/michis/";

const deLosMichis = (env) => ({
  MURO: env.MURO, TABLAS_IG: "michis",
  INSTAGRAM: env.MICHI_INSTAGRAM, INSTAGRAM_TOKEN: env.MICHI_INSTAGRAM_TOKEN, INSTAGRAM_CUENTA: String(env.MICHI_INSTAGRAM_CUENTA || "").trim(),
});
// Sin el usuario no hay contra qué comprobar el permiso, y nunca puede ser la cuenta de Kairos.
const faltaCuenta = (suyo, env) => !suyo.INSTAGRAM_CUENTA || suyo.INSTAGRAM_CUENTA === env.INSTAGRAM_CUENTA;

/** Publica lo de hoy, una sola vez. */
export async function publicarMichis(env, dia, { esperar = esperarDeVerdad, calendario = CALENDARIO, textos = TEXTOS } = {}) {
  const suyo = deLosMichis(env);
  if (suyo.INSTAGRAM !== "1") return { estado: "apagado" };
  if (faltaCuenta(suyo, env)) return { estado: "sin-cuenta" };
  await renovarPermiso(suyo).catch(() => false);
  const toca = calendario.find((c) => c.fecha === dia);
  if (!toca) return { estado: "nada-hoy" };
  const permiso = await leerPermiso(suyo);
  if (!permiso) return { estado: "sin-permiso" };
  const r = await fetch(`${ARCHIVOS}${toca.pieza}.json`, { signal: AbortSignal.timeout(PLAZO_API_MS) });
  const ficha = r.ok ? await r.json().catch(() => null) : null;
  const base = `${PROXY}/instagram/michis/${toca.pieza}`;
  if (toca.tipo === "reel") {
    if (!ficha?.reel) return { estado: "sin-archivo" };
    return subirReel(suyo, dia, permiso, `${base}.mp4`, textos[toca.pieza], esperar);
  }
  if (!ficha?.laminas?.length) return { estado: "sin-archivo" };
  const laminas = ficha.laminas.map((alt, i) => ({ alt, url: `${base}-${i + 1}.jpg` }));
  return publicarUnaVez(suyo, dia, permiso, esperar, (cuenta) => prepararCarrusel(cuenta, permiso.token, dia, laminas, textos[toca.pieza], esperar));
}

/** GET /instagram/michis/<pieza>.mp4 o /instagram/michis/<pieza>-<n>.jpg, para que Meta los baje. */
export async function servirMichis(ruta, pedido) {
  const m = ruta.match(/^\/instagram\/michis\/([a-z0-9-]{1,60}\.(mp4|jpg))$/);
  return m ? servirArchivo(ARCHIVOS + m[1], m[2] === "mp4" ? "video/mp4" : "image/jpeg", pedido) : new Response(null, { status: 404 });
}

export async function probarMichis(env) {
  const suyo = deLosMichis(env);
  return faltaCuenta(suyo, env) ? { estado: "sin-cuenta" } : probarConexion(suyo);
}

/** Para diario-admin.html. Nunca devuelve el permiso. */
export async function estadoMichis(env, dia) {
  const suyo = deLosMichis(env);
  return { ...(await estadoInstagram(suyo)), cuenta: suyo.INSTAGRAM_CUENTA, proximos: CALENDARIO.filter((c) => c.fecha >= dia).slice(0, 7) };
}
