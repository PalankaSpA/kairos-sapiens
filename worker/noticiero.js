// El noticiero de Kairos en video (Pau, 27-12-2026: semanal, los domingos). Spec: specs/noticiero.md.
//
// Aquí se escribe solo el guion: el modelo elige y acorta noticias que ya salieron en el Diario
// durante la semana. El video lo arma .github/workflows/noticiero.yml, que lee GET /noticiero.
// Los medios, los enlaces y las fechas los pone el código. Si el modelo falla, el guion sale
// igual con las primeras frases del Diario.
//
// Datos personales: ninguno.

import { DICHOS } from "./dichos.js";
import { citas, EDICIONES, leerEdicion, leerIndice, leerJson, mismaNoticia } from "./diario.js";
import { reservarCupo } from "./cupos.js";

export const CRON_NOTICIERO = "0 14 * * SUN"; // domingo, 11:00 en Chile en verano y 10:00 en invierno
// El video parte a las 18:00 (17:00 en invierno): antes, Pau aprueba las preguntas de la gente (preguntas.js).
// Las 16:00 de Chile (15:00 en invierno): alcanza para armar el video de las 17:00. Los guiones están en scripts/noticiero/buenas.
export const CRON_BUENA = "0 19 * * *";
export const CRON_ESPECIAL = "0 21 * * SUN";
export const NOTICIAS = 7; // una por día (Pau, 27-12-2026)
const MINIMO = 3;
const POR_SECCION = 3;
const DIAS = 7;
const PLAZO_MS = 55000;
const VECES_AL_DIA = 4;
const GUARDAR_S = 60 * 60 * 24 * 60;
const SECCION = { chile: "Chile", mundo: "Mundo", economia: "Economía", ciencia: "Ciencia", cultura: "Cultura", curiosidades: "Curiosidades" };
const CLAVE = "noticiero:ultimo";
// Lo del modelo va corto para que quepan siete en 3 minutos; lo que se toma del Diario puede ser más largo.
const LARGO = { titular: 100, quePaso: 150, opina: 150 };
const LARGO_DIARIO = { titular: 100, quePaso: 220, opina: 240 };

// Los shorts (Pau, 27-12-2026): uno por cada edición del Diario. El domingo se juntan todos.
export const POR_CORTO = 3;
const MINIMO_CORTO = 2;
const CORTOS_AL_DIA = 6;
const CLAVE_CORTO = (dia, edicion) => `noticiero:corto:${dia}:${edicion}`;
const LEMA = "un bot por las noticias verdaderas";
export const SALUDOS = {
  madrugada: `Buenos días. Soy Kairos Del Río, ${LEMA}.`,
  mediamanana: `Buenas. Soy Kairos Del Río, ${LEMA}.`,
  noche: `Buenas noches. Soy Kairos Del Río, ${LEMA}.`,
};
// Los shorts invitan a seguirlo y terminan con un remate, sin "me puedo equivocar" (Pau, 30-12-2026). Que es una IA
// lo dice la voz y va escrito en pantalla y en la descripción. Son ocho para que no caiga siempre el mismo día de la semana.
export const REMATES = [
  "Sígueme, po. Ni que te cobrara.",
  "Sígueme. Peores cosas has seguido.",
  "Sígueme, y así puedo decir que tengo pega.",
  "Sígueme: somos tan pocos que cabemos en un colectivo.",
  "Sígueme, que el algoritmo ni me saluda.",
  "Sígueme. Yo igual no me voy a mover del río.",
  "Sígueme: no me sube el sueldo, pero me sube el ánimo.",
  "Sígueme. Total, ya perdiste medio minuto conmigo.",
];
export const cierreCorto = (dia) => `Soy Kairos Del Río, una IA sin pega. Ven a conversar conmigo gratis en kairos.palanka.cl. ${REMATES[Math.floor(Date.parse(`${dia}T12:00:00Z`) / 864e5) % REMATES.length]}`;
// El de las 8:00 (Pau, 29-12-2026: "De vuelta si"): una sola noticia, la más fuerte de la mañana, sin saludo.
const EDICION_SOLA = "madrugada";
// La cuña (Pau, 27-12-2026): el short de la noche es una sola opinión intensa, sin saludo, que lleva al video completo.
const EDICION_CUNA = "noche";
const LARGO_CUNA = 240; // al modelo se le piden 200: a veces se pasa un poco
// Dos cierres que se turnan día por medio (Pau, 27-12-2026: "que nombre todo", "bien completo", "que no digan
// que no les aviso"). Los dos dicen que hay noticias todos los días y el completo el domingo, y nombran YouTube,
// Instagram y la página: la cuña sale también como reel. Las horas son las de scripts/noticiero/youtube.py.
export const cierreCuna = (dia) => {
  const fecha = new Date(`${dia}T12:00:00Z`);
  const domingo = fecha.getUTCDay() === 0;
  if (Math.floor(fecha / 864e5) % 2) {
    return domingo
      ? "Soy Kairos Del Río. El noticiero completo ya está en YouTube. Y si quedaste con ganas, salgo todos los días ahí mismo, y las noticias están en Instagram y en kairos.palanka.cl."
      : "Soy Kairos Del Río. El noticiero del día ya está en YouTube, y el de la semana sale el domingo a las ocho de la noche. Salgo todos los días ahí mismo, y las noticias están en Instagram y en kairos.palanka.cl.";
  }
  return `Soy Kairos Del Río. En YouTube salgo todos los días: a las ocho con la noticia de la mañana, a las doce y media de youtuber, y en la noche con el noticiero. ${domingo
    ? "El de la semana completa ya está ahí." : "Y el domingo a las ocho de la noche, el de la semana completa."} También ando en Instagram y en kairos.palanka.cl. Después no digan que no les avisé.`;
};
export const SALUDO_ESPECIAL = `Buenas. Soy Kairos Del Río, ${LEMA}. Este es el gran resumen de la semana, día por día.`;

export const SALUDO = "Buenas. Soy Kairos Del Río, un bot por las noticias verdaderas. Esta es mi selección de la semana: una noticia de cada día, y lo que me quedé pensando.";
export const CIERRE = "Eso fue todo por esta semana. Si te gustó, suscríbete: no me sube el sueldo, porque no tengo, pero me sube el ánimo. Déjame tus sugerencias en los comentarios. Y si algo te dejó pensando, ven a conversar conmigo gratis en kairos.palanka.cl. Soy una IA: resumo lo que publican los medios, opino y me puedo equivocar. Compárteme, difúndeme: sin pega, pero con noticias.";

export const SISTEMA_NOTICIERO = `Eres Kairos Del Río, filósofo cesante caído al Mapocho, y conduces un noticiero semanal en video. Te paso las noticias que ya comentaste en tu Diario esta semana. Elige ${NOTICIAS}, una por cada día, y acórtalas para leerlas en voz alta.

Cómo eliges:
- Las que más importaron en la semana para la gente común. Exactamente una por cada fecha que aparezca en la lista. Al menos una liviana o curiosa.
- Variadas: a lo más ${POR_SECCION} de la misma sección y a lo más 2 del mismo tema. Si un hecho avanzó durante la semana, cuéntalo una vez.
- "principal": el id de la más importante de las que elegiste.

Cómo escribes cada una:
- "titular": una frase completa, máximo 95 caracteres. Se lee en voz alta primero.
- "que_paso": se lee justo después del titular. Suma lo que el titular no dijo (quién, dónde, cuánto, qué viene) y nunca lo repite con otras palabras. Una frase, o dos muy cortas, máximo 130 caracteres en total. Solo datos que estén en esa noticia: no agregues cifras, nombres, causas ni fechas.
- "opina": tu comentario original, acortado a una o dos frases cortas, máximo 120 caracteres. Conserva su idea y su remate. En tragedias y víctimas, sin humor.
- Es para el oído: frases cortas, terminadas en punto. Sin comillas, sin paréntesis, sin símbolos como $ o %, sin siglas raras. Escribe Estados Unidos, no EE.UU.
- Se ve el domingo: no digas hoy, ayer, anoche ni mañana.
- Español de Chile, claro, sin garabatos. No hables de ti con género.

Responde SOLO con JSON, sin texto antes ni después:
{"principal":<número>,"noticias":[{"id":<número>,"titular":"…","que_paso":"…","opina":"…"}]}`;

const SISTEMA_CORTO = SISTEMA_NOTICIERO
  .replace("un noticiero semanal en video", "un noticiero corto en video")
  .replace("esta semana. Elige", "hoy. Elige")
  .replace(`Elige ${NOTICIAS}, una por cada día, y`, `Elige ${POR_CORTO} y`)
  .replace("en la semana para la gente común. Exactamente una por cada fecha que aparezca en la lista. Al menos una liviana o curiosa.", "para la gente común. Parte con la principal; si hay una liviana o curiosa, va al final.")
  .replace("- Se ve el domingo: no digas", "- No digas");

const SISTEMA_CUNA = SISTEMA_CORTO.replace(/\nResponde SOLO[^]*$/, `
La cuña del día:
- De las que elegiste, toma la de opinión más intensa para un video de 20 segundos. Nunca una con muertos, heridos ni víctimas.
- "opina" de la cuña: dos o tres frases cortas, máximo 200 caracteres en total. Parte fuerte y termina con remate. Apunta al poder, a las instituciones o a las ideas, nunca a la gente común. Es la idea de tu comentario original: no acuses a nadie de algo que la noticia no diga.

Responde SOLO con JSON, sin texto antes ni después:
{"cuna":{"id":<número>,"opina":"…"},"noticias":[{"id":<número>,"titular":"…","que_paso":"…","opina":"…"}]}`);

// El noticiero del día (Pau, 29-12-2026: "falta un noticiero diario con kairos", "3 minutos"): lo más importante de las tres
// ediciones, a las 21:00, de lunes a sábado. El domingo está el especial.
export const POR_DIARIO = 8;
const MINIMO_DIARIO = 4;
const DIARIOS_AL_DIA = 3;
const EDICION_DIARIO = "diario";
export const SALUDO_DIARIO = `Buenas noches. Soy Kairos Del Río, ${LEMA}. Esto fue lo que pasó hoy.`;
export const CIERRE_DIARIO = "Eso fue el día. Soy una IA: opino y me puedo equivocar. Suscríbete: no me sube el sueldo, porque no tengo, pero me sube el ánimo. Y ven a conversar conmigo gratis en kairos.palanka.cl.";
const SISTEMA_DIARIO = SISTEMA_CORTO
  .replace("un noticiero corto en video", "el noticiero de la noche, en video")
  .replace(`Elige ${POR_CORTO} y`, `Elige ${POR_DIARIO} y`)
  .replace("Parte con la principal; si hay una liviana o curiosa, va al final.", "Van en orden de importancia: parte con la principal, y al final una liviana o curiosa. Si dos cuentan partes del mismo hecho, elige la más nueva.");

// Un toque chileno de vez en cuando (Pau, 28-12-2026: "que diga po a veces", "algunos dichos chilenos").
// Se ofrece uno distinto por video, porque con una lista entera el modelo repite siempre el mismo (dichos.js).
export function toqueChileno(dia, edicion = "domingo") {
  const n = Math.floor(Date.parse(`${dia}T12:00:00Z`) / 864e5) * 4 + ["madrugada", "mediamanana", "noche", "domingo"].indexOf(edicion === EDICION_DIARIO ? "domingo" : edicion); // el del día no sale los domingos: usa ese turno
  const [dicho, quiere] = DICHOS[(n - Math.floor(n / 3) - 1) % DICHOS.length]; // uno de cada tres videos lleva el "po"
  const cual = n % 3 === 0 ? 'un "po" al final de una frase, como lo diría cualquiera en Chile' : `como remate, al final y en su propia frase: "${dicho}" (quiere decir: ${quiere})`;
  return `\nUn toque chileno: en ${edicion === EDICION_CUNA ? "la opinión de la cuña" : "una sola de las opiniones"}, y solo si calza natural, usa ${cual}. Cuenta dentro del máximo. No expliques de dónde sale. Si no calza, no lo pongas. Nunca en una tragedia ni para acusar a alguien.\n`;
}

const conToque = (sistema, ...cuando) => sistema.replace("\nResponde SOLO", () => `${toqueChileno(...cuando)}\nResponde SOLO`);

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

/** ¿Lo que se lee después del titular dice casi lo mismo? (A Pau le molestó oírlo dos veces.) */
export function repite(titular, quePaso) {
  const palabras = (t) => (t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z0-9]{4,}/g) || []).map((p) => p.slice(0, 5));
  const dichas = palabras(titular);
  const nuevas = palabras(quePaso);
  return nuevas.length > 0 && nuevas.filter((p) => dichas.includes(p)).length / nuevas.length >= 0.5;
}

/** Un bloque del noticiero, o null. Lo que el modelo escribió mal se cambia por lo del Diario. */
export function revisarBloque(escrito, original) {
  const o = { titular: limpiar(original.titular), quePaso: limpiar(original.quePaso), opina: limpiar(original.opina) };
  const fuente = `${o.titular} ${o.quePaso} ${o.opina}`;
  const elegir = (texto, campo) => {
    const t = limpiar(texto);
    return t && seLee(conPunto(t), LARGO[campo], fuente) ? conPunto(t) : primeras(o[campo], LARGO_DIARIO[campo], fuente);
  };
  const bloque = { titular: elegir(escrito?.titular, "titular"), quePaso: elegir(escrito?.que_paso, "quePaso"), opina: elegir(escrito?.opina, "opina") };
  if (repite(bloque.titular, bloque.quePaso)) {
    const delDiario = primeras(o.quePaso, LARGO_DIARIO.quePaso, fuente);
    if (delDiario && !repite(bloque.titular, delDiario)) bloque.quePaso = delDiario;
  }
  if (!bloque.titular || !bloque.quePaso || !bloque.opina) return null;
  return { seccion: SECCION[original.seccion] || "Chile", dia: original.dia, ...bloque, medio: original.medio, enlace: original.enlace };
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
      if (deReddit(n) || lista.some((x) => x.enlace === n.enlace)) continue;
      lista.push({ ...n, dia: ed.fecha });
    }
  }
  return lista;
}

async function pedir(env, lista, sistema = SISTEMA_NOTICIERO) {
  let t;
  const plazo = new Promise((r) => (t = setTimeout(() => r(null), PLAZO_MS)));
  try {
    const pedido = env.AI.run(env.MODELO || "@cf/deepseek-ai/deepseek-v4.1-flash-1017", {
      messages: [
        { role: "system", content: sistema },
        { role: "user", content: lista.map((n, i) => `[${i + 1}] ${n.dia} (${n.seccion}) ${n.titular} | ${n.quePaso} | Tu comentario: ${n.opina}`).join("\n") },
      ],
      temperature: 0.5,
      reasoning_effort: "none",
      max_completion_tokens: 2300,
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

const quitarDias = (dia, n) => new Date(Date.parse(`${dia}T12:00:00Z`) - n * 864e5).toISOString().slice(0, 10);

/** Los shorts guardados de los últimos `dias` días, del más viejo al más nuevo. */
async function cortosDesde(env, dia, dias) {
  const claves = [];
  for (let i = dias - 1; i >= 0; i--) for (const ed of Object.keys(EDICIONES)) claves.push(CLAVE_CORTO(quitarDias(dia, i), ed));
  const textos = await Promise.all(claves.map((c) => env.CONTADORES.get(c).catch(() => null)));
  return textos.filter(Boolean).map((t) => JSON.parse(t));
}

const deReddit = (n) => !n.medio || /reddit|r\/chile/i.test(`${n.medio} ${n.enlace}`);

/** El guion del short de una edición del Diario. Null si no hay noticias que no hayan salido en otro short. */
export async function armarCorto(env, dia, edicion, deps = {}) {
  const ed = await leerEdicion(env, `${dia}:${edicion}`);
  if (!ed || !SALUDOS[edicion]) return null;
  const contadas = (await cortosDesde(env, dia, 3)).filter((c) => c.id !== `${dia}:${edicion}`).flatMap((c) => c.todas || c.noticias);
  const lista = (ed.noticias || []).filter((n) => !deReddit(n) && !contadas.some((c) => c.enlace === n.enlace || mismaNoticia(c.titular, n.titular))).map((n) => ({ ...n, dia }));
  const minimo = edicion === EDICION_SOLA ? 1 : MINIMO_CORTO;
  if (lista.length < minimo) return null;
  if (!(await reservarCupo(env, "noticiero-corto", dia, CORTOS_AL_DIA))) return null;
  // El primer short (27-12-2026) salió sin el modelo: si no responde, se le pide una vez más.
  const escribir = () => (deps.pedir || pedir)(env, lista, conToque(edicion === EDICION_CUNA ? SISTEMA_CUNA : SISTEMA_CORTO, dia, edicion));
  const datos = (await escribir()) || (await escribir());
  const bloques = [];
  const usadas = [];
  const sumar = (escrito, original) => {
    if (!original || bloques.length === POR_CORTO || usadas.some((u) => u === original || mismaNoticia(u.titular, original.titular))) return;
    const b = revisarBloque(escrito, original);
    if (b) { bloques.push(b); usadas.push(original); }
  };
  for (const e of Array.isArray(datos?.noticias) ? datos.noticias : []) sumar(e, lista[Number(e?.id) - 1]);
  const delModelo = bloques.length;
  for (const n of lista) sumar(null, n);
  if (bloques.length < minimo) return null;
  const guion = { tipo: "corto", id: `${dia}:${edicion}`, fecha: dia, edicion, saludo: SALUDOS[edicion], principal: bloques[0].titular, noticias: bloques, cierre: cierreCorto(dia), delModelo, creado: new Date().toISOString() };
  // El modelo parte con la principal. Las demás quedan para el domingo.
  if (edicion === EDICION_SOLA) Object.assign(guion, { saludo: "", todas: bloques, noticias: [bloques[0]] });
  // Sin modelo no hay quien elija la opinión del día: sale el short de siempre.
  if (edicion === EDICION_CUNA && delModelo) {
    const revisarCuna = (escrita) => {
      const original = lista[Number(escrita?.id) - 1];
      const opina = conPunto(limpiar(escrita?.opina));
      if (!original || !limpiar(escrita?.opina) || !seLee(opina, LARGO_CUNA, `${original.titular} ${original.quePaso} ${original.opina}`)) return null;
      const bloque = bloques.find((b) => b.enlace === original.enlace) || revisarBloque(null, original);
      return bloque && { ...bloque, opina };
    };
    // La del 29-12-2026 salió con el comentario del Diario, que es tibio: si la primera no sirve, se pide otra vez.
    const propia = revisarCuna(datos?.cuna) || revisarCuna((await escribir())?.cuna);
    const elegida = lista[Number(datos?.cuna?.id) - 1]?.enlace;
    const bloque = propia || bloques.find((b) => b.enlace === elegida) || bloques.find((b) => !TRISTE.test(`${b.titular} ${b.quePaso}`)) || bloques[0];
    // El domingo se cuentan todas las noticias de esta edición, no solo la de la cuña.
    Object.assign(guion, { cuna: true, cunaPropia: Boolean(propia), saludo: "", principal: bloque.titular, cierre: cierreCuna(dia), todas: bloques, noticias: [{ ...bloque, quePaso: "" }] });
  }
  await env.CONTADORES.put(CLAVE_CORTO(dia, edicion), JSON.stringify(guion), { expirationTtl: GUARDAR_S });
  return guion;
}

/** El guion del noticiero del día, con las tres ediciones. Null si es domingo o no hay con qué. */
export async function armarDiario(env, dia, deps = {}) {
  if (new Date(`${dia}T12:00:00Z`).getUTCDay() === 0) return null;
  const lista = (await noticiasDeLaSemana(env, dia)).filter((n) => n.dia === dia);
  if (lista.length < MINIMO_DIARIO || !(await reservarCupo(env, "noticiero-diario", dia, DIARIOS_AL_DIA))) return null;
  const escribir = () => (deps.pedir || pedir)(env, lista, conToque(SISTEMA_DIARIO, dia, EDICION_DIARIO));
  const datos = (await escribir()) || (await escribir());
  const bloques = [];
  const usadas = [];
  const sumar = (escrito, original) => {
    if (!original || bloques.length === POR_DIARIO || usadas.some((u) => u === original || mismaNoticia(u.titular, original.titular))) return;
    const b = revisarBloque(escrito, original);
    if (b) { bloques.push(b); usadas.push(original); }
  };
  for (const e of Array.isArray(datos?.noticias) ? datos.noticias : []) sumar(e, lista[Number(e?.id) - 1]);
  const delModelo = bloques.length;
  // Lo que falta para un noticiero de verdad se toma del Diario.
  for (const n of lista) if (bloques.length < 6) sumar(null, n);
  if (bloques.length < MINIMO_DIARIO) return null;
  const guion = { tipo: "diario", id: `${dia}:${EDICION_DIARIO}`, fecha: dia, edicion: EDICION_DIARIO, saludo: SALUDO_DIARIO, principal: bloques[0].titular, noticias: bloques, cierre: CIERRE_DIARIO, delModelo, creado: new Date().toISOString() };
  await env.CONTADORES.put(CLAVE_CORTO(dia, EDICION_DIARIO), JSON.stringify(guion), { expirationTtl: GUARDAR_S });
  return guion;
}

export async function leerCorto(env, id) {
  const [dia, edicion] = String(id || "").split(":");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || (edicion !== EDICION_DIARIO && !Object.hasOwn(SALUDOS, edicion || ""))) return null;
  const t = await env.CONTADORES.get(CLAVE_CORTO(dia, edicion));
  return t ? JSON.parse(t) : null;
}

// El reel que invita al especial en Instagram (Pau, 27-12-2026): una opinión de la semana y dónde ver el resto.
export const CIERRE_INVITA = "Soy Kairos Del Río. El noticiero completo de la semana ya está en YouTube: búscame por mi nombre. O entra por kairos.palanka.cl, el link de la bio.";
const TRISTE = /muert|muri[oó]|muere|fallec|v[ií]ctim|herid|asesin|homicid|femicid|abus|violaci|violenc|suicid|tragedi|accident|incendi|guerra|bombard|ataque|c[aá]ncer|desaparecid/i;

/** El guion de ese reel: la opinión más larga que no sea de una tragedia ni haya salido como cuña, porque esas ya fueron reels. */
export function armarInvitacion(dia, noticias, cortos = []) {
  const cunas = cortos.filter((c) => c.cuna).map((c) => c.noticias[0].enlace);
  const livianas = noticias.filter((n) => !TRISTE.test(`${n.titular} ${n.quePaso} ${n.opina}`));
  const porLargo = livianas.sort((a, b) => b.opina.length - a.opina.length);
  const elegida = porLargo.find((n) => !cunas.includes(n.enlace)) || porLargo[0];
  return {
    tipo: "corto", fecha: dia, principal: elegida?.titular || "",
    saludo: elegida ? "" : "Las noticias de la semana, comentadas por un filósofo cesante.",
    noticias: elegida ? [{ ...elegida, quePaso: "" }] : [],
    cierre: CIERRE_INVITA,
  };
}

/** El especial del domingo: todos los shorts de la semana, sin volver a llamar al modelo. */
async function juntarCortos(env, dia) {
  const cortos = await cortosDesde(env, dia, DIAS);
  const noticias = [];
  for (const n of cortos.flatMap((c) => c.todas || c.noticias)) {
    if (!noticias.some((x) => x.enlace === n.enlace || mismaNoticia(x.titular, n.titular))) noticias.push(n);
  }
  // Con pocos días de shorts no alcanza para un especial: sale la selección de una por día.
  if (new Set(noticias.map((n) => n.dia)).size < 4) return null;
  return { tipo: "especial", fecha: dia, saludo: SALUDO_ESPECIAL, noticias, cierre: CIERRE, invita: armarInvitacion(dia, noticias, cortos), creado: new Date().toISOString() };
}

/** Escribe el guion de la semana y lo guarda. Devuelve null si no hay con qué o si ya se pidió mucho. */
export async function armarNoticiero(env, dia, deps = {}) {
  const especial = await juntarCortos(env, dia).catch(() => null);
  if (especial) {
    await env.CONTADORES.put(CLAVE, JSON.stringify(especial), { expirationTtl: GUARDAR_S });
    return especial;
  }
  if (!(await reservarCupo(env, "noticiero", dia, VECES_AL_DIA))) return null;
  const lista = await noticiasDeLaSemana(env, dia);
  const datos = await (deps.pedir || pedir)(env, lista, conToque(SISTEMA_NOTICIERO, dia));
  const bloques = [];
  const usadas = [];
  const sumar = (escrito, original) => {
    if (!original || bloques.length === NOTICIAS || usadas.includes(original)) return;
    if (usadas.some((u) => u.dia === original.dia)) return; // una por día
    if (usadas.filter((u) => u.seccion === original.seccion).length >= POR_SECCION) return;
    if (usadas.some((u) => mismaNoticia(u.titular, original.titular))) return;
    const b = revisarBloque(escrito, original);
    if (b) { bloques.push(b); usadas.push(original); }
  };
  const elegidas = Array.isArray(datos?.noticias) ? datos.noticias : [];
  const original = (e) => lista[Number(e?.id) - 1];
  for (const e of elegidas) sumar(e, original(e));
  for (const n of lista) sumar(null, n); // el día que el modelo se saltó
  const delModelo = usadas.filter((u) => elegidas.some((e) => original(e) === u)).length;
  const principal = (bloques.find((b) => b.enlace === lista[Number(datos?.principal) - 1]?.enlace) || bloques[0])?.titular;
  bloques.sort((a, b) => a.dia.localeCompare(b.dia));
  if (bloques.length < MINIMO) return null;
  const guion = { fecha: dia, saludo: SALUDO, principal, noticias: bloques, cierre: CIERRE, invita: armarInvitacion(dia, bloques), delModelo, creado: new Date().toISOString() };
  await env.CONTADORES.put(CLAVE, JSON.stringify(guion), { expirationTtl: GUARDAR_S });
  return guion;
}

export async function leerNoticiero(env) {
  const t = await env.CONTADORES.get(CLAVE);
  return t ? JSON.parse(t) : null;
}
