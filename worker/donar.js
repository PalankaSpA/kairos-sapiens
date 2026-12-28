// El tarrito del sucucho (Pau, 23-12-2026): "una barra para mantener al sucucho y a los
// cuchos". Dos cosas distintas, por Mercado Pago (cuenta de Palanka SpA):
//   - Tarrito: aporte voluntario, sin nada a cambio. Montos fijos (MONTOS_TARRITO).
//   - Un mes sin publicidad: una venta (Pau: "hacemos la venta", con boleta), $1.000.
//     Apagada hasta que haya publicidad que sacar (SIN_PUBLICIDAD_ABIERTA = "1").
//   - Tema propio: el pase de 30 días (tema-propio.js), $1.000. También es una venta.
// Todas suman a la barra del mes ("donaciones:AAAA-MM").
//
// Flujo, sin cuentas ni correos:
//   1. POST /donar { tipo, monto } crea la orden (Checkout Pro, API de Orders) con una
//      referencia al azar y devuelve a dónde ir a pagar.
//   2. Mercado Pago vuelve a kairos.palanka.cl con la referencia, y el sitio llama a
//      POST /donar/confirmar. Además Mercado Pago avisa a /donar/aviso (si
//      está puesto en su panel), para que el pago cuente aunque la persona cierre la pestaña.
//   3. El Worker le pregunta a Mercado Pago si el pago está aprobado, en pesos, por un
//      monto válido y con referencia de Kairos, y recién ahí lo suma. Cada pago cuenta una
//      sola vez (huella HMAC del número de pago).
//
// Lo que se guarda: el total del mes y la huella de cada orden contada (D1, cupos.js) y, por
// 3 días, qué orden corresponde a cada referencia (KV CONTADORES).
// Nada de quien pagó: Mercado Pago responde con su nombre y correo, y eso no se lee.

import { baseCupos, claveExtra } from "./cupos.js";
import { anotarPagoTema, pagoTemaAbierto, PRECIO_TEMA, sumarPase, temaDeCodigo } from "./tema-propio.js";

const API_MP = "https://api.mercadopago.com";
const PLAZO_MP_MS = 10000;
export const MONTOS_TARRITO = [500, 1000, 3000, 5000]; // $500 desde el 23-12-2026 (Pau)
export const PRECIO_SIN_PUBLICIDAD = 1000;
// La barra del mes tiene dos tramos seguidos (Pau, 23-12-2026): primero que el sitio se
// pague solo (la IA y el servidor de Kairos y los michis) y, cuando se llena, los cafecitos
// para la creadora. Montos propuestos, falta que Pau los confirme; se cambian aquí y la
// portada los lee de /contadores.
export const META_MES = 25000;
export const META_CAFECITOS = 25000;
// Mercado Pago acepta en la referencia solo letras, números, "-" y "_", hasta 64. Con ":" (hasta
// el 28-12-2026) rechazaba la orden y nadie podía pagar.
const PREFIJO = { tarrito: "kairos-tarrito-", "sin-publicidad": "kairos-sinpub-", tema: "kairos-tema-" };

export const claveMes = (mes) => `donaciones:${mes}`;

// Cada peso que entra libera conversaciones para todos, ese mismo día (Pau, 23-12-2026:
// "si alguien dona se liberan más"). $1.000 = 120 llamadas al modelo (unas 8 a 17
// conversaciones), que cuestan ~USD 0,15. Borrador para Pau.
export const LLAMADAS_POR_1000 = 120;
export const llamadasLiberadas = (monto) => Math.round((monto * LLAMADAS_POR_1000) / 1000);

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
  if (tipo === "tema") return monto === PRECIO_TEMA;
  return false;
}

const abierto = (env, tipo) => tipo === "tema" ? pagoTemaAbierto(env) :
  Boolean(env.MP_ACCESS_TOKEN) && (tipo === "tarrito" || env.SIN_PUBLICIDAD_ABIERTA === "1");

function pedirMP(env, ruta, init = {}, f = fetch) {
  return f(`${API_MP}${ruta}`, {
    ...init,
    headers: { Authorization: `Bearer ${env.MP_ACCESS_TOKEN}`, "Content-Type": "application/json", ...(init.headers || {}) },
    signal: AbortSignal.timeout(PLAZO_MP_MS),
  });
}

async function huella(env, pago) {
  const clave = await crypto.subtle.importKey("raw", new TextEncoder().encode(`donacion:${env.DIARIO_CLAVE || ""}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = await crypto.subtle.sign("HMAC", clave, new TextEncoder().encode(String(pago)));
  return "donacion:pago:" + [...new Uint8Array(firma)].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");
}

// Hasta el 26-12-2026 el total del mes estaba en KV: desde ahí parte la cuenta en D1.
const totalAnterior = async (env, mes) => Number(await env.CONTADORES.get(claveMes(mes))) || 0;

/**
 * Suma el pago una sola vez, todo o nada (batch es una transacción). La vuelta de la persona y el
 * aviso de Mercado Pago llegan casi juntos: con KV los dos podían sumarlo.
 */
async function sumarPago(env, h, dia, monto, liberadas) {
  if (await env.CONTADORES.get(h)) return; // contado antes de pasar a D1
  const db = await baseCupos(env);
  const mes = mesDe(dia);
  const nuevo = "NOT EXISTS (SELECT 1 FROM donaciones_pagos WHERE huella = ?)";
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO donaciones_mes (mes, total) VALUES (?, ?)").bind(mes, await totalAnterior(env, mes)),
    db.prepare(`UPDATE donaciones_mes SET total = total + ? WHERE mes = ? AND ${nuevo}`).bind(monto, mes, h),
    db.prepare(`INSERT INTO cupos (clave, dia, n) SELECT ?, ?, ? WHERE ${nuevo} ON CONFLICT (clave) DO UPDATE SET n = n + excluded.n`).bind(claveExtra(dia), dia, liberadas, h),
    db.prepare("INSERT OR IGNORE INTO donaciones_pagos (huella) VALUES (?)").bind(h),
  ]);
}

export async function totalDelMes(env, dia) {
  const mes = mesDe(dia);
  try {
    const db = await baseCupos(env);
    const fila = await db.prepare("SELECT total FROM donaciones_mes WHERE mes = ?").bind(mes).first();
    return fila ? fila.total : await totalAnterior(env, mes);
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
// Usa la API de Orders de Mercado Pago (Checkout Pro). La de Preferences está por
// descontinuarse (aviso en el panel de Mercado Pago, 23-12-2026).
// La moneda no se manda: la pone Mercado Pago según el país de la cuenta, y contarPago revisa que
// sea CLP. El aviso de pago (/donar/aviso) tampoco: se configura en su panel (worker/README.md).
// motivoMP: por qué rechazó la orden, solo el número y sus códigos de error (nunca sus textos,
// que pueden repetir lo enviado). Sin esto, un pedido mal armado se veía igual que una caída.
async function motivoMP(res) {
  const d = await res.json().catch(() => null);
  const lista = Array.isArray(d?.errors) ? d.errors : [d];
  const codigos = lista.map((e) => e?.code ?? e?.error).filter((c) => /^[A-Za-z0-9_-]{1,60}$/.test(String(c ?? "")));
  return [res.status, ...codigos.slice(0, 3)].join(" ");
}
const claveRef = (ref) => `donacion:ref:${ref}`;
export async function crearPago(env, datos, sitio, f = fetch) {
  const tipo = datos?.tipo;
  const monto = datos?.monto;
  if (!PREFIJO[tipo] || !montoValido(tipo, monto)) return { estado: 400, cuerpo: { error: "pedido-invalido" } };
  if (!abierto(env, tipo)) return { estado: 503, cuerpo: { error: "donar-apagado" } };
  // El pase es de un tema que ya existe: la persona parte siempre por la prueba.
  const tema = tipo === "tema" ? await temaDeCodigo(env, datos.codigo) : null;
  if (tipo === "tema" && !tema) return { estado: 404, cuerpo: { error: "codigo-invalido" } };
  const [titulo, codigoItem] = {
    tarrito: ["Una moneda para el tarrito de Kairos", `kairos-tarrito-${monto}`],
    "sin-publicidad": ["Kairos sin publicidad por un mes", "kairos-sin-publicidad-1-mes"],
    tema: ["Tema propio en Kairos por 30 días", "kairos-tema-propio-30-dias"],
  }[tipo];
  const pagina = tipo === "tema" ? "tema-propio.html" : "";
  const ref = referenciaNueva(tipo);
  const vuelta = `${sitio}/${pagina}?pago=volvio&ref=${encodeURIComponent(ref)}`;
  let res;
  try {
    res = await pedirMP(env, "/v1/orders", {
      method: "POST",
      headers: { "X-Idempotency-Key": ref },
      body: JSON.stringify({
        type: "online",
        processing_mode: "manual", // el único valor de Checkout Pro; "automatic" es de Checkout API
        external_reference: ref,
        total_amount: String(monto),
        description: titulo,
        items: [{
          title: titulo,
          external_code: codigoItem,
          unit_price: String(monto),
          quantity: 1,
        }],
        config: {
          online: {
            success_url: vuelta,
            pending_url: vuelta,
            failure_url: `${sitio}/${pagina}?pago=no`,
            auto_return: "approved",
          },
        },
      }),
    }, f);
  } catch {
    return { estado: 502, cuerpo: { error: "mercado-pago-caido" } };
  }
  if (!res.ok) return { estado: 502, cuerpo: { error: "mercado-pago-caido", motivo: await motivoMP(res) } };
  const orden = await res.json().catch(() => null);
  const url = orden?.checkout_url;
  if (typeof url !== "string" || !url.startsWith("https://") || !orden?.id) return { estado: 502, cuerpo: { error: "mercado-pago-caido" } };
  // Para confirmar a la vuelta: la referencia (que viaja solo a quien pagó) apunta a la orden.
  await env.CONTADORES.put(claveRef(ref), String(orden.id), { expirationTtl: 60 * 60 * 24 * 3 });
  if (tema) await anotarPagoTema(env, ref, tema.id);
  return { estado: 200, cuerpo: { url } };
}

// POST /donar/confirmar { referencia }: busca la orden de esa referencia y la cuenta.
export async function confirmarPago(env, referencia, dia, f = fetch) {
  if (!tipoDeReferencia(referencia)) return { estado: 400, cuerpo: { error: "pedido-invalido" } };
  const id = await env.CONTADORES.get(claveRef(referencia));
  if (!id) return { estado: 404, cuerpo: { error: "pago-invalido" } };
  return contarPago(env, id, referencia, dia, f);
}

const PENDIENTES = ["created", "action_required", "processing", "open", "in_process"];

// Pregunta por la orden y, si está pagada, la suma una vez. referencia: la que trajo la
// persona (tiene que calzar); en el aviso de Mercado Pago basta que sea de Kairos.
export async function contarPago(env, orden, referencia, dia, f = fetch) {
  if (!env.MP_ACCESS_TOKEN) return { estado: 503, cuerpo: { error: "donar-apagado" } };
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(orden || ""))) return { estado: 400, cuerpo: { error: "pedido-invalido" } };
  let res;
  try {
    res = await pedirMP(env, `/v1/orders/${orden}`, {}, f);
  } catch {
    return { estado: 502, cuerpo: { error: "mercado-pago-caido" } };
  }
  if (res.status === 404) return { estado: 404, cuerpo: { error: "pago-invalido" } };
  if (!res.ok) return { estado: 502, cuerpo: { error: "mercado-pago-caido" } };
  const o = await res.json().catch(() => null);
  const tipo = tipoDeReferencia(o?.external_reference);
  if (!tipo || (referencia !== undefined && o.external_reference !== referencia)) return { estado: 404, cuerpo: { error: "pago-invalido" } };
  if (PENDIENTES.includes(o.status)) return { estado: 409, cuerpo: { error: "pago-pendiente" } };
  const monto = Number(o.total_paid_amount ?? o.total_amount);
  if (o.status !== "processed" || o.currency !== "CLP" || !montoValido(tipo, monto) || Number(o.total_amount) !== monto) {
    return { estado: 404, cuerpo: { error: "pago-invalido" } };
  }
  if (tipo === "tema") {
    // Antes de contarlo en el mes: si la base falla, el próximo intento lo repite sin duplicar.
    try { await sumarPase(env, o.external_reference); } catch { return { estado: 502, cuerpo: { error: "tema-caido" } }; }
  }
  // El pase paga su propia IA: no libera conversaciones.
  try {
    await sumarPago(env, await huella(env, orden), dia, monto, tipo === "tema" ? 0 : llamadasLiberadas(monto));
  } catch {
    return { estado: 502, cuerpo: { error: "tarrito-caido" } }; // Mercado Pago vuelve a avisar
  }
  return { estado: 200, cuerpo: { ok: true, tipo, monto } };
}
