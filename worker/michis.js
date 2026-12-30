// El Instagram de los michis (Pau, 30-12-2026): lo anotado en michis-calendario.js sale solo, a las
// 18:10 de Chile si no dice otra hora. Usa las mismas llamadas a Meta que el de Kairos (instagram.js), pero con su propio
// permiso (MICHI_INSTAGRAM_TOKEN), su propia cuenta y sus propias tablas: no se pueden cruzar.
import { buscarCuenta, esperarDeVerdad, estadoInstagram, leerPermiso, llamar, PLAZO_API_MS, prepararCarrusel, probarConexion, PROXY, publicarUnaVez, renovarPermiso, servirArchivo, subirReel } from "./instagram.js";
import { CALENDARIO, TEXTOS } from "./michis-calendario.js";

export const CRONS_MICHIS = ["10,40 * * * *"]; // casi siempre no hay nada que hacer; la segunda vuelta es por si la primera falló
export const HORA_MICHIS = 18;
// Aquí deja los archivos .github/workflows/michis.yml.
const ARCHIVOS = "https://github.com/PalankaSpA/kairos-sapiens/releases/download/michis/";

const deLosMichis = (env) => ({
  MURO: env.MURO, TABLAS_IG: "michis",
  INSTAGRAM: env.MICHI_INSTAGRAM, INSTAGRAM_TOKEN: env.MICHI_INSTAGRAM_TOKEN, INSTAGRAM_CUENTA: String(env.MICHI_INSTAGRAM_CUENTA || "").trim(),
});
// Sin el usuario no hay contra qué comprobar el permiso, y nunca puede ser la cuenta de Kairos.
const faltaCuenta = (suyo, env) => !suyo.INSTAGRAM_CUENTA || suyo.INSTAGRAM_CUENTA === env.INSTAGRAM_CUENTA;

/** Lo que toca a esta hora, si hay algo. */
export const tocaMichis = (dia, hora, calendario = CALENDARIO) => calendario.find((c) => c.fecha === dia && (c.hora ?? HORA_MICHIS) === hora);

/** ¿Pau ya lo subió a mano? Se mira si algo reciente del mismo tipo parte con el mismo texto (el reel y el carrusel de un tema lo comparten). Si Meta no responde, se sigue. */
async function yaSubido(cuenta, token, tipo, texto) {
  const parte = texto.slice(0, 60);
  const clase = tipo === "reel" ? "VIDEO" : "CAROUSEL_ALBUM";
  const { data = [] } = await llamar(`${cuenta}/media?fields=caption,media_type&limit=25`, token).catch(() => ({}));
  return data.some((m) => m.media_type === clase && m.caption?.trim().startsWith(parte));
}

/** Publica lo que toca a esta hora, una sola vez. */
export async function publicarMichis(env, dia, hora, { esperar = esperarDeVerdad, calendario = CALENDARIO, textos = TEXTOS } = {}) {
  const suyo = deLosMichis(env);
  if (suyo.INSTAGRAM !== "1") return { estado: "apagado" };
  if (faltaCuenta(suyo, env)) return { estado: "sin-cuenta" };
  await renovarPermiso(suyo).catch(() => false);
  const toca = tocaMichis(dia, hora, calendario);
  if (!toca) return { estado: "nada-hoy" };
  const permiso = await leerPermiso(suyo);
  if (!permiso) return { estado: "sin-permiso" };
  const r = await fetch(`${ARCHIVOS}${toca.pieza}.json`, { signal: AbortSignal.timeout(PLAZO_API_MS) });
  const ficha = r.ok ? await r.json().catch(() => null) : null;
  const base = `${PROXY}/instagram/michis/${toca.pieza}`;
  const texto = textos[toca.pieza];
  const clave = `${dia}:${toca.pieza}`;
  const { id } = await buscarCuenta(suyo, permiso.token).catch(() => ({})); // si no calza, falla abajo con su motivo
  if (id && (await yaSubido(id, permiso.token, toca.tipo, texto))) return { estado: "ya-subido" };
  if (toca.tipo === "reel") {
    if (!ficha?.reel) return { estado: "sin-archivo" };
    return subirReel(suyo, clave, permiso, `${base}.mp4`, texto, esperar);
  }
  if (!ficha?.laminas?.length) return { estado: "sin-archivo" };
  const laminas = ficha.laminas.map((alt, i) => ({ alt, url: `${base}-${i + 1}.jpg` }));
  return publicarUnaVez(suyo, clave, permiso, esperar, (cuenta) => prepararCarrusel(cuenta, permiso.token, dia, laminas, texto, esperar));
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

/** GET /instagram/michis/estado, sin clave: si la conexión sirve y qué salió. Sin nombres de otras cuentas ni motivos: esos van en diario-admin.html. */
export async function estadoPublico(env) {
  const { success } = (await env.PEDIDOS_LIMITE?.limit({ key: "michis-estado" })) ?? { success: true };
  if (!success) return Response.json({ error: "espera" }, { status: 429 });
  const { estado } = await probarMichis(env);
  const { dias } = await estadoInstagram(deLosMichis(env));
  return Response.json({ conexion: estado, dias: dias.map((d) => ({ que: d.fecha, estado: d.estado })) }, { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}

/** Para diario-admin.html. Nunca devuelve el permiso. */
export async function estadoMichis(env, dia) {
  const suyo = deLosMichis(env);
  return { ...(await estadoInstagram(suyo)), cuenta: suyo.INSTAGRAM_CUENTA, proximos: CALENDARIO.filter((c) => c.fecha >= dia).slice(0, 7) };
}
