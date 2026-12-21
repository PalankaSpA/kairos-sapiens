// kairos-proxy: el Worker que conecta a Kairos con el modelo.
// Reemplaza al proxy anterior, que dejaba pasar cualquier pedido sin tope.
//
// Qué protege:
// - Solo responde a pedidos desde el sitio de Kairos (ORIGENES_PERMITIDOS).
// - Tope diario de llamadas al modelo (TOPE_DIARIO), contado en KV por día de Chile.
//   Es la protección de costo: aunque alguien falsifique el origen desde fuera del
//   navegador, nunca se gasta más que el tope.
// - Largos máximos para el prompt y los mensajes, y tope de tokens de salida.
//
// Qué no hace: no guarda ni loguea nada de la conversación (el Worker no escribe nada en los registros), y no
// guarda IPs ni identificadores. El contador solo tiene un número por día.
//
// Contrato:
//   POST / con { system, messages: [{ role: "user"|"assistant", content }] }
//   → 200 { text }  |  4xx/5xx { error }
//   Con café (Pau, 21-12-2026: "que les compren créditos"), el pedido suma { codigo } y,
//   al empezar una conversación, { nueva: true }: esa llamada gasta una conversación del
//   código (solo si el modelo respondió) y devuelve { pase, conversaciones }. Las
//   siguientes de esa conversación mandan { pase }. Lo pagado usa su propio tope
//   (TOPE_PAGADO_DIARIO): si se acaba el cupo gratis de todo el sitio, quien invitó un
//   café sigue conversando.
//   POST /codigo { codigo } → { conversaciones }
//   POST /cafe → { url } para pagar en Mercado Pago
//   POST /cafe/canje { pago, referencia } → { codigo, conversaciones }

const MODELO_POR_DEFECTO = "@cf/deepseek-ai/deepseek-v4.1-flash-1017";
const LARGO_MAXIMO_SYSTEM = 20000;
const LARGO_MAXIMO_MENSAJE = 4000;
const MAXIMO_MENSAJES = 16;
const TOKENS_SALIDA = 700;
const PLAZO_MS = 55000;

// Un café para Kairos (Pau, 21-12-2026). Precio y conversaciones: borrador para Pau. Tienen
// que calzar con CAFE en index.html.
export const CAFE = { precio: 990, conversaciones: 5 };
const PASE_DURA_S = 3 * 60 * 60;
const API_MP = "https://api.mercadopago.com";
const PREFIJO_REFERENCIA = "cafe:";
const SITIO_POR_DEFECTO = "https://palankaspa.github.io/kairos-sapiens/";
// Sin letras ni números que se confundan (0/O, 1/I/L).
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function origenesPermitidos(env) {
  return String(env.ORIGENES_PERMITIDOS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

function cabecerasCors(origen) {
  return {
    "Access-Control-Allow-Origin": origen,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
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
  for (const m of messages) {
    if (typeof m !== "object" || m === null) return null;
    if (m.role !== "user" && m.role !== "assistant") return null;
    if (typeof m.content !== "string" || m.content.length === 0) return null;
    if (m.content.length > LARGO_MAXIMO_MENSAJE) return null;
    limpios.push({ role: m.role, content: m.content });
  }
  if (limpios[0].role !== "user") return null;
  return { system, messages: limpios };
}

/**
 * Reserva una llamada del tope diario. Devuelve false si ya no queda cupo.
 * KV no es exacto con escrituras simultáneas: el tope es aproximado, y para esto basta.
 * Si KV falla, deja pasar (mejor un Kairos que responde que uno caído por el contador).
 */
export async function reservarLlamada(env, ahora = new Date(), pagada = false) {
  const tope = Number(pagada ? env.TOPE_PAGADO_DIARIO : env.TOPE_DIARIO) || 0;
  if (tope <= 0) return false;
  if (!env.CONTADORES) return true;
  const clave = `${pagada ? "llamadas-pagadas" : "llamadas"}:${hoyEnChile(ahora)}`;
  try {
    const usadas = Number(await env.CONTADORES.get(clave)) || 0;
    if (usadas >= tope) return false;
    await env.CONTADORES.put(clave, String(usadas + 1), { expirationTtl: 60 * 60 * 48 });
    return true;
  } catch {
    return true;
  }
}


// ---------- Códigos y café ----------

const alAzar = (n) => {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return bytes;
};

/** KAIROS-XXXX-XXXX. El sorteo usa rechazo para no cargar letras (sesgo de módulo). */
export function generarCodigo() {
  const letras = [];
  while (letras.length < 8) {
    for (const b of alAzar(16)) {
      if (b < 248 && letras.length < 8) letras.push(ALFABETO[b % ALFABETO.length]);
    }
  }
  return `KAIROS-${letras.slice(0, 4).join("")}-${letras.slice(4).join("")}`;
}

/** Normaliza lo que escribió la persona; null si no tiene la forma de un código. */
export function leerCodigo(texto) {
  if (typeof texto !== "string") return null;
  const limpio = texto.trim().toUpperCase().replace(/\s+/g, "");
  return /^KAIROS-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(limpio) ? limpio : null;
}

async function saldoDe(env, codigo) {
  if (!env.CONTADORES) return null;
  const valor = await env.CONTADORES.get(`codigo:${codigo}`);
  if (valor === null) return null;
  const n = Number(JSON.parse(valor)?.conversaciones);
  return Number.isFinite(n) ? n : null;
}

const guardarSaldo = (env, codigo, conversaciones) =>
  env.CONTADORES.put(`codigo:${codigo}`, JSON.stringify({ conversaciones }));

/** Un pase al azar para seguir una conversación pagada; vive 3 horas en KV. */
async function paseNuevo(env, codigo) {
  const pase = [...alAzar(16)].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.CONTADORES.put(`pase:${pase}`, codigo, { expirationTtl: PASE_DURA_S });
  return pase;
}

async function paseValido(env, pase, codigo) {
  if (typeof pase !== "string" || !/^[0-9a-f]{32}$/.test(pase) || !env.CONTADORES) return false;
  return (await env.CONTADORES.get(`pase:${pase}`)) === codigo;
}

async function huellaDePago(pago) {
  const datos = new TextEncoder().encode(`cafe:${pago}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", datos));
  return [...hash].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const pedirMP = (ruta, token, init = {}) =>
  fetch(`${API_MP}${ruta}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(10000),
  });

async function crearCafe(env, origen) {
  if (!env.MP_ACCESS_TOKEN) return responder({ error: "cafe-apagado" }, 503, origen);
  const sitio = env.SITIO || SITIO_POR_DEFECTO;
  const referencia =
    PREFIJO_REFERENCIA + [...alAzar(16)].map((b) => b.toString(16).padStart(2, "0")).join("");
  let res;
  try {
    res = await pedirMP("/checkout/preferences", env.MP_ACCESS_TOKEN, {
      method: "POST",
      body: JSON.stringify({
        items: [
          {
            id: "cafe-kairos",
            title: "Un café para Kairos",
            description: `Kairos Sapiens: ${CAFE.conversaciones} conversaciones`,
            quantity: 1,
            currency_id: "CLP",
            unit_price: CAFE.precio,
          },
        ],
        back_urls: { success: sitio, pending: sitio, failure: sitio },
        auto_return: "approved",
        external_reference: referencia,
        statement_descriptor: "KAIROS",
      }),
    });
  } catch {
    return responder({ error: "mercado-pago-caido" }, 502, origen);
  }
  if (!res.ok) return responder({ error: "mercado-pago-caido" }, 502, origen);
  const url = (await res.json().catch(() => null))?.init_point;
  if (typeof url !== "string" || !url.startsWith("https://"))
    return responder({ error: "mercado-pago-caido" }, 502, origen);
  return responder({ url }, 200, origen);
}

async function canjearCafe(env, datos, origen) {
  if (!env.MP_ACCESS_TOKEN) return responder({ error: "cafe-apagado" }, 503, origen);
  const pago = datos?.pago;
  const referencia = datos?.referencia;
  if (
    typeof pago !== "string" ||
    !/^\d{1,20}$/.test(pago) ||
    typeof referencia !== "string" ||
    !referencia.startsWith(PREFIJO_REFERENCIA) ||
    referencia.length > 100
  )
    return responder({ error: "pedido-invalido" }, 400, origen);

  // Un pago ya canjeado devuelve el mismo código: recargar la página no lo pierde.
  const huella = `cafe:${await huellaDePago(pago)}`;
  const yaCanjeado = await env.CONTADORES.get(huella);
  if (yaCanjeado) return responder(JSON.parse(yaCanjeado), 200, origen);

  let res;
  try {
    res = await pedirMP(`/v1/payments/${pago}`, env.MP_ACCESS_TOKEN);
  } catch {
    return responder({ error: "mercado-pago-caido" }, 502, origen);
  }
  if (res.status === 404) return responder({ error: "pago-invalido" }, 404, origen);
  if (!res.ok) return responder({ error: "mercado-pago-caido" }, 502, origen);
  // Solo se miran estos campos: quién pagó (nombre, correo) no se lee ni se guarda.
  const p = await res.json().catch(() => null);
  if (!p) return responder({ error: "mercado-pago-caido" }, 502, origen);
  if (p.external_reference !== referencia) return responder({ error: "pago-invalido" }, 404, origen);
  if (["pending", "in_process", "authorized"].includes(p.status))
    return responder({ error: "pago-pendiente" }, 409, origen);
  if (p.status !== "approved" || p.currency_id !== "CLP" || p.transaction_amount !== CAFE.precio)
    return responder({ error: "pago-invalido" }, 404, origen);

  const codigo = generarCodigo();
  const respuesta = { codigo, conversaciones: CAFE.conversaciones };
  await guardarSaldo(env, codigo, CAFE.conversaciones);
  await env.CONTADORES.put(huella, JSON.stringify(respuesta));
  return responder(respuesta, 200, origen);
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
      const contenido = cuerpo?.choices?.[0]?.message?.content ?? cuerpo?.response;
      return typeof contenido === "string" && contenido.trim() ? contenido.trim() : null;
    });
    return await Promise.race([pedido, plazo]);
  } catch {
    return null;
  } finally {
    clearTimeout(temporizador);
  }
}

export default {
  async fetch(request, env) {
    const origen = request.headers.get("Origin") || "";
    const permitido = origenesPermitidos(env).includes(origen);

    if (request.method === "OPTIONS") {
      if (!permitido) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cabecerasCors(origen) });
    }
    if (!permitido) return responder({ error: "origen-no-permitido" }, 403);
    if (request.method !== "POST") return responder({ error: "solo-post" }, 405, origen);

    const ruta = new URL(request.url).pathname;
    if (ruta === "/cafe") return crearCafe(env, origen);

    let datos;
    try {
      datos = await request.json();
    } catch {
      return responder({ error: "pedido-invalido" }, 400, origen);
    }
    if (ruta === "/cafe/canje") return canjearCafe(env, datos, origen);
    if (ruta === "/codigo") {
      const codigo = leerCodigo(datos?.codigo);
      const saldo = codigo ? await saldoDe(env, codigo) : null;
      if (saldo === null) return responder({ error: "codigo-invalido" }, 404, origen);
      return responder({ codigo, conversaciones: saldo }, 200, origen);
    }
    if (ruta !== "/") return responder({ error: "no-existe" }, 404, origen);

    const pedido = validarPedido(datos);
    if (!pedido) return responder({ error: "pedido-invalido" }, 400, origen);

    // ¿Conversación pagada? Al empezarla hace falta saldo; después, el pase.
    let codigo = null;
    if (datos.codigo !== undefined) {
      codigo = leerCodigo(datos.codigo);
      if (!codigo) return responder({ error: "codigo-invalido" }, 404, origen);
      if (datos.nueva === true) {
        const saldo = await saldoDe(env, codigo);
        if (saldo === null) return responder({ error: "codigo-invalido" }, 404, origen);
        if (saldo <= 0) return responder({ error: "codigo-sin-saldo" }, 402, origen);
      } else if (!(await paseValido(env, datos.pase, codigo))) {
        return responder({ error: "pase-invalido" }, 403, origen);
      }
    }

    if (!(await reservarLlamada(env, new Date(), codigo !== null)))
      return responder({ error: "sin-cupo" }, 429, origen);

    const texto = await pedirAlModelo(env, pedido.system, pedido.messages);
    if (!texto) return responder({ error: "kairos-dormido" }, 503, origen);

    // La conversación se cobra recién cuando Kairos respondió.
    if (codigo && datos.nueva === true) {
      const saldo = Math.max(0, ((await saldoDe(env, codigo)) ?? 1) - 1);
      await guardarSaldo(env, codigo, saldo);
      const pase = await paseNuevo(env, codigo);
      return responder({ text: texto, pase, conversaciones: saldo }, 200, origen);
    }
    return responder({ text: texto }, 200, origen);
  },
};
