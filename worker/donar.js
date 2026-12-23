// El tarrito del sucucho (Pau, 23-12-2026): "una barra para mantener al sucucho y a los
// cuchos". Dos cosas distintas, por Mercado Pago (cuenta de Palanka SpA):
//   - Tarrito: aporte voluntario, sin nada a cambio. Montos fijos (MONTOS_TARRITO).
//   - Un mes sin publicidad: una venta (Pau: "hacemos la venta", con boleta), $1.000.
//     Apagada hasta que haya publicidad que sacar (SIN_PUBLICIDAD_ABIERTA = "1").
// Las dos suman a la barra del mes ("donaciones:AAAA-MM").
//
// Flujo, sin cuentas ni correos:
//   1. POST /donar { tipo, monto } crea el pago (Checkout Pro) con una referencia al azar
//      y devuelve a dónde ir a pagar.
//   2. Mercado Pago vuelve a kairos.palanka.cl con el número de pago y la referencia, y el
//      sitio llama a POST /donar/confirmar. Además Mercado Pago avisa a /donar/aviso, para
//      que el pago cuente aunque la persona cierre la pestaña.
//   3. El Worker le pregunta a Mercado Pago si el pago está aprobado, en pesos, por un
//      monto válido y con referencia de Kairos, y recién ahí lo suma. Cada pago cuenta una
//      sola vez (huella HMAC del número de pago).
//
// Lo que se guarda (KV CONTADORES): el total del mes y la huella de cada pago contado.
// Nada de quien pagó: Mercado Pago responde con su nombre y correo, y eso no se lee.

const API_MP = "https://api.mercadopago.com";
const PLAZO_MP_MS = 10000;
export const MONTOS_TARRITO = [1000, 3000, 5000];
export const PRECIO_SIN_PUBLICIDAD = 1000;
// La barra del mes tiene dos tramos seguidos (Pau, 23-12-2026): primero que el sitio se
// pague solo (la IA y el servidor de Kairos y los michis) y, cuando se llena, los cafecitos
// para la creadora. Montos propuestos, falta que Pau los confirme; se cambian aquí y la
// portada los lee de /contadores.
export const META_MES = 25000;
export const META_CAFECITOS = 25000;
const PREFIJO = { tarrito: "kairos-tarrito:", "sin-publicidad": "kairos-sinpub:" };

export const claveMes = (mes) => `donaciones:${mes}`;

// Cada peso que entra libera conversaciones para todos, ese mismo día (Pau, 23-12-2026:
// "si alguien dona se liberan más"). $1.000 = 120 llamadas al modelo (unas 8 a 17
// conversaciones), que cuestan ~USD 0,15. Borrador para Pau.
export const LLAMADAS_POR_1000 = 120;
export const claveExtra = (dia) => `extra:${dia}`;
export const llamadasLiberadas = (monto) => Math.round((monto * LLAMADAS_POR_1000) / 1000);

export async function leerExtra(env, dia) {
  try {
    return Number(await env.CONTADORES.get(claveExtra(dia))) || 0;
  } catch {
    return 0;
  }
}

async function sumarExtra(env, dia, llamadas) {
  try {
    const actual = await leerExtra(env, dia);
    await env.CONTADORES.put(claveExtra(dia), String(actual + llamadas), { expirationTtl: 60 * 60 * 72 });
  } catch {
    // Sin KV no se suma el regalo; el pago igual quedó contado en el mes.
  }
}
const mesDe = (dia) => dia.slice(0, 7);

function referenciaNueva(tipo) {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return PREFIJO[tipo] + [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function tipoDeReferencia(ref) {
  if (typeof ref !== "string" || ref.length > 100) return null;
  return Object.keys(PREFIJO).find((t) => ref.startsWith(PREFIJO[t])) || null;
}

export function montoValido(tipo, monto) {
  if (tipo === "tarrito") return MONTOS_TARRITO.includes(monto);
  if (tipo === "sin-publicidad") return monto === PRECIO_SIN_PUBLICIDAD;
  return false;
}

const abierto = (env, tipo) =>
  Boolean(env.MP_ACCESS_TOKEN) && (tipo === "tarrito" || env.SIN_PUBLICIDAD_ABIERTA === "1");

function pedirMP(env, ruta, init = {}, f = fetch) {
  return f(`${API_MP}${ruta}`, {
    ...init,
    headers: { Authorization: `Bearer ${env.MP_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(PLAZO_MP_MS),
  });
}

async function huella(env, pago) {
  const clave = await crypto.subtle.importKey("raw", new TextEncoder().encode(`donacion:${env.DIARIO_CLAVE || ""}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = await crypto.subtle.sign("HMAC", clave, new TextEncoder().encode(String(pago)));
  return "donacion:pago:" + [...new Uint8Array(firma)].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");
}

export async function totalDelMes(env, dia) {
  try {
    return Number(await env.CONTADORES.get(claveMes(mesDe(dia)))) || 0;
  } catch {
    return 0;
  }
}

// Para la portada: cuánto va el mes, la meta y qué se puede pagar.
export async function estadoDonaciones(env, dia) {
  return {
    total: await totalDelMes(env, dia),
    meta: META_MES,
    cafecitos: META_CAFECITOS,
    tarrito: abierto(env, "tarrito") ? MONTOS_TARRITO : [],
    sinPublicidad: abierto(env, "sin-publicidad") ? PRECIO_SIN_PUBLICIDAD : null,
  };
}

// POST /donar { tipo, monto } → { url }
export async function crearPago(env, datos, sitio, avisoUrl, f = fetch) {
  const tipo = datos?.tipo;
  const monto = datos?.monto;
  if (!PREFIJO[tipo] || !montoValido(tipo, monto)) return { estado: 400, cuerpo: { error: "pedido-invalido" } };
  if (!abierto(env, tipo)) return { estado: 503, cuerpo: { error: "donar-apagado" } };
  const venta = tipo === "sin-publicidad";
  let res;
  try {
    res = await pedirMP(env, "/checkout/preferences", {
      method: "POST",
      body: JSON.stringify({
        items: [{
          id: venta ? "kairos-sin-publicidad-1-mes" : `kairos-tarrito-${monto}`,
          title: venta ? "Kairos sin publicidad por un mes" : "Una moneda para el tarrito de Kairos",
          quantity: 1,
          currency_id: "CLP",
          unit_price: monto,
        }],
        back_urls: { success: `${sitio}/?pago=volvio`, pending: `${sitio}/?pago=volvio`, failure: `${sitio}/?pago=no` },
        auto_return: "approved",
        external_reference: referenciaNueva(tipo),
        notification_url: avisoUrl,
        statement_descriptor: "KAIROS",
      }),
    }, f);
  } catch {
    return { estado: 502, cuerpo: { error: "mercado-pago-caido" } };
  }
  if (!res.ok) return { estado: 502, cuerpo: { error: "mercado-pago-caido" } };
  const pref = await res.json().catch(() => null);
  const url = pref?.init_point;
  if (typeof url !== "string" || !url.startsWith("https://")) return { estado: 502, cuerpo: { error: "mercado-pago-caido" } };
  return { estado: 200, cuerpo: { url } };
}

// Pregunta por el pago y, si vale, lo suma una vez. referencia: la que trajo la persona
// (en /donar/confirmar tiene que calzar); en el aviso de Mercado Pago basta que sea de Kairos.
export async function contarPago(env, pago, referencia, dia, f = fetch) {
  if (!env.MP_ACCESS_TOKEN) return { estado: 503, cuerpo: { error: "donar-apagado" } };
  if (!/^\d{1,20}$/.test(String(pago || ""))) return { estado: 400, cuerpo: { error: "pedido-invalido" } };
  let res;
  try {
    res = await pedirMP(env, `/v1/payments/${pago}`, {}, f);
  } catch {
    return { estado: 502, cuerpo: { error: "mercado-pago-caido" } };
  }
  if (res.status === 404) return { estado: 404, cuerpo: { error: "pago-invalido" } };
  if (!res.ok) return { estado: 502, cuerpo: { error: "mercado-pago-caido" } };
  const p = await res.json().catch(() => null);
  const tipo = tipoDeReferencia(p?.external_reference);
  if (!tipo || (referencia !== undefined && p.external_reference !== referencia)) return { estado: 404, cuerpo: { error: "pago-invalido" } };
  if (["pending", "in_process", "authorized"].includes(p.status)) return { estado: 409, cuerpo: { error: "pago-pendiente" } };
  if (p.status !== "approved" || p.currency_id !== "CLP" || !montoValido(tipo, p.transaction_amount)) {
    return { estado: 404, cuerpo: { error: "pago-invalido" } };
  }
  const h = await huella(env, pago);
  if (!(await env.CONTADORES.get(h))) {
    await env.CONTADORES.put(h, "1", { expirationTtl: 60 * 60 * 24 * 400 });
    const clave = claveMes(mesDe(dia));
    const total = (Number(await env.CONTADORES.get(clave)) || 0) + p.transaction_amount;
    await env.CONTADORES.put(clave, String(total));
    await sumarExtra(env, dia, llamadasLiberadas(p.transaction_amount));
  }
  return { estado: 200, cuerpo: { ok: true, tipo, monto: p.transaction_amount } };
}
