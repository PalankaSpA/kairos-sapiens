// El noticiero de Kairos en video (Pau, 27-12-2026: semanal, los domingos). Spec: specs/noticiero.md.
//
// Aquí se escribe solo el guion: el modelo elige y acorta noticias que ya salieron en el Diario
// durante la semana. El video lo arma .github/workflows/noticiero.yml, que lee GET /noticiero.
// Los medios, los enlaces y las fechas los pone el código. Si el modelo falla, el guion sale
// igual con las primeras frases del Diario.
//
// Datos personales: ninguno.

import { citas, leerEdicion, leerIndice, leerJson, mismaNoticia } from "./diario.js";
import { reservarCupo } from "./cupos.js";

export const CRON_NOTICIERO = "0 14 * * SUN"; // domingo, 11:00 en Chile en verano y 10:00 en invierno
export const NOTICIAS = 5;
const MINIMO = 3;
const POR_SECCION = 2;
const DIAS = 7;
const PLAZO_MS = 55000;
const VECES_AL_DIA = 4;
const GUARDAR_S = 60 * 60 * 24 * 60;
const SECCION = { chile: "Chile", mundo: "Mundo", economia: "Economía", ciencia: "Ciencia", cultura: "Cultura", curiosidades: "Curiosidades" };
const CLAVE = "noticiero:ultimo";
const LARGO = { titular: 100, quePaso: 220, opina: 240 };

export const SALUDO = "Buenas. Soy Kairos Del Río, filósofo cesante. Esto es lo que pasó en la semana, y lo que me quedé pensando.";
export const CIERRE = "Eso fue todo por esta semana. Soy una IA: resumo lo que publican los medios, y opino. Las notas completas están en kairos.palanka.cl. Ahí converso gratis. Sin pega, pero con noticias.";

export const SISTEMA_NOTICIERO = `Eres Kairos Del Río, filósofo cesante caído al Mapocho, y conduces un noticiero semanal en video. Te paso las noticias que ya comentaste en tu Diario esta semana. Elige ${NOTICIAS} y acórtalas para leerlas en voz alta.

Cómo eliges:
- Las que más importaron en la semana para la gente común. Parte con la principal y cierra con una liviana o curiosa.
- Variadas: a lo más ${POR_SECCION} de la misma sección y a lo más 2 del mismo tema. Si un hecho avanzó durante la semana, usa la noticia más reciente.

Cómo escribes cada una:
- "titular": una frase completa, máximo 95 caracteres. Solo se ve en pantalla, no se lee en voz alta.
- "que_paso": tiene que entenderse sin haber leído el titular. Una o dos frases cortas, máximo 200 caracteres en total. Solo datos que estén en esa noticia: no agregues cifras, nombres, causas ni fechas.
- "opina": tu comentario original, acortado a dos o tres frases cortas, máximo 220 caracteres. Conserva su idea y su remate. En tragedias y víctimas, sin humor.
- Es para el oído: frases cortas, terminadas en punto. Sin comillas, sin paréntesis, sin símbolos como $ o %, sin siglas raras. Escribe Estados Unidos, no EE.UU.
- Se ve el domingo: no digas hoy, ayer, anoche ni mañana.
- Español de Chile, claro, sin garabatos. No hables de ti con género.

Responde SOLO con JSON, sin texto antes ni después:
{"noticias":[{"id":<número>,"titular":"…","que_paso":"…","opina":"…"}]}`;

const limpiar = (t) => (typeof t === "string" ? t.replace(/EE\.?\s?UU\.?/g, "Estados Unidos").replace(/\s+/g, " ").trim() : "");
const conPunto = (t) => (/[.?!…]$/.test(t) ? t : `${t}.`);
const numeros = (t) => t.match(/\d+(?:[.,]\d+)*/g) || [];

/** ¿Se puede leer en voz alta un domingo, sin datos que no estén en la noticia? */
export function seLee(texto, largo, fuente) {
  if (!texto || texto.length > largo) return false;
  if (/["“”«»()[\]<>$%€#@*_]|https?:|www\.|\bseg[uú]n [^.]*reddit/i.test(texto)) return false;
  if (/(?<![\p{L}])(hoy|ayer|anoche|anteayer|mañana)(?![\p{L}])/iu.test(texto)) return false;
  const permitidos = numeros(fuente);
  return citas(texto).length === 0 && numeros(texto).every((n) => permitidos.includes(n));
}

const frases = (t) => t.split(/(?<=[.?!…])\s+(?=[¿¡«"“]?\p{Lu})/u);

/** Las primeras frases completas que caben y se pueden leer. "" si no hay. */
function primeras(texto, largo, fuente) {
  let sale = "";
  for (const f of frases(texto)) {
    const mas = sale ? `${sale} ${f}` : f;
    if (!seLee(conPunto(mas), largo, fuente)) break;
    sale = mas;
  }
  return sale && conPunto(sale);
}

/** Un bloque del noticiero, o null. Lo que el modelo escribió mal se cambia por lo del Diario. */
export function revisarBloque(escrito, original) {
  const o = { titular: limpiar(original.titular), quePaso: limpiar(original.quePaso), opina: limpiar(original.opina) };
  const fuente = `${o.titular} ${o.quePaso} ${o.opina}`;
  const elegir = (texto, campo) => {
    const t = limpiar(texto);
    return t && seLee(conPunto(t), LARGO[campo], fuente) ? conPunto(t) : primeras(o[campo], LARGO[campo], fuente);
  };
  const bloque = { titular: elegir(escrito?.titular, "titular"), quePaso: elegir(escrito?.que_paso, "quePaso"), opina: elegir(escrito?.opina, "opina") };
  if (!bloque.titular || !bloque.quePaso || !bloque.opina) return null;
  return { seccion: SECCION[original.seccion] || "Chile", ...bloque, medio: original.medio, enlace: original.enlace };
}

/** Las noticias del Diario de los últimos 7 días, de la más nueva a la más vieja, sin repetir. */
export async function noticiasDeLaSemana(env, dia) {
  const desde = new Date(Date.parse(`${dia}T12:00:00Z`) - (DIAS - 1) * 864e5).toISOString().slice(0, 10);
  const claves = (await leerIndice(env)).filter((e) => e.fecha >= desde && e.fecha <= dia).map((e) => e.clave);
  const ediciones = await Promise.all(claves.map((c) => leerEdicion(env, c).catch(() => null)));
  const lista = [];
  for (const ed of ediciones) {
    for (const n of ed?.noticias || []) {
      // Lo de Reddit es conversación, no una noticia confirmada.
      if (!n.medio || /reddit|r\/chile/i.test(`${n.medio} ${n.enlace}`) || lista.some((x) => x.enlace === n.enlace)) continue;
      lista.push({ ...n, dia: ed.fecha });
    }
  }
  return lista;
}

async function pedir(env, lista) {
  let t;
  const plazo = new Promise((r) => (t = setTimeout(() => r(null), PLAZO_MS)));
  try {
    const pedido = env.AI.run(env.MODELO || "@cf/deepseek-ai/deepseek-v4.1-flash-1017", {
      messages: [
        { role: "system", content: SISTEMA_NOTICIERO },
        { role: "user", content: lista.map((n, i) => `[${i + 1}] ${n.dia} (${n.seccion}) ${n.titular} | ${n.quePaso} | Tu comentario: ${n.opina}`).join("\n") },
      ],
      temperature: 0.5,
      reasoning_effort: "none",
      max_completion_tokens: 1800,
    }).then((c) => {
      const texto = c?.choices?.[0]?.message?.content ?? c?.response;
      return typeof texto === "string" ? leerJson(texto.split("<|")[0]) : null;
    });
    return await Promise.race([pedido, plazo]);
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Escribe el guion de la semana y lo guarda. Devuelve null si no hay con qué o si ya se pidió mucho. */
export async function armarNoticiero(env, dia, deps = {}) {
  if (!(await reservarCupo(env, "noticiero", dia, VECES_AL_DIA))) return null;
  const lista = await noticiasDeLaSemana(env, dia);
  const datos = await (deps.pedir || pedir)(env, lista);
  const bloques = [];
  const usadas = [];
  const sumar = (escrito, original) => {
    if (!original || bloques.length === NOTICIAS || usadas.includes(original)) return;
    if (usadas.filter((u) => u.seccion === original.seccion).length >= POR_SECCION) return;
    if (usadas.some((u) => mismaNoticia(u.titular, original.titular))) return;
    const b = revisarBloque(escrito, original);
    if (b) { bloques.push(b); usadas.push(original); }
  };
  const elegidas = Array.isArray(datos?.noticias) ? datos.noticias : [];
  for (const e of elegidas) sumar(e, lista[Number(e?.id) - 1]);
  const delModelo = bloques.length;
  if (bloques.length < MINIMO) for (const n of lista) sumar(null, n);
  if (bloques.length < MINIMO) return null;
  const guion = { fecha: dia, saludo: SALUDO, noticias: bloques, cierre: CIERRE, delModelo, creado: new Date().toISOString() };
  await env.CONTADORES.put(CLAVE, JSON.stringify(guion), { expirationTtl: GUARDAR_S });
  return guion;
}

export async function leerNoticiero(env) {
  const t = await env.CONTADORES.get(CLAVE);
  return t ? JSON.parse(t) : null;
}
