// Los especiales del Diario de Kairos (Pau, 24-12-2026): un tema en curso que se actualiza
// solo en cada una de las tres ediciones del día. "Esto será válido para todos los
// especiales que hagamos." Para sumar uno: agregarlo a ESPECIALES y hacer su página
// (como mapocho.html), que lee GET /especial/<slug>.
//
// Igual que el diario: Kairos solo escribe con lo que traen las notas de los medios. Cada
// entrada lleva el medio y el enlace que pone el código, no el modelo. Nada de la gente se
// guarda: solo el texto del especial en KV.
import { FUENTES, bajarFeed, enTandas, leerJson, citas, edicionPorHora } from "./diario.js";

export const ESPECIALES = [
  {
    slug: "mapocho",
    titulo: "El Mapocho verde ya no es metáfora",
    tema: "Los vertidos de la mina Los Bronces, de Anglo American, al estero San Francisco y al río Mapocho desde el 25 de noviembre de 2026, y lo que pasa después: investigaciones, sanciones, salud, agua, fauna, la empresa y el Gobierno.",
    claves: /mapocho|los bronces|anglo american|estero san francisco|wanblad|planta de c[áa]todos/i,
    pagina: "mapocho.html",
    base: "La base escrita a mano cubre hasta el 23-12-2026.",
    activo: true,
  },
  // Mini especiales (Pau, 24-12-2026): cortos, livianos, y se van solos de la portada al
  // pasar su fecha ("hasta", día de Chile, inclusive).
  {
    slug: "navidad",
    titulo: "Navidad en el sucucho",
    bajada: "Las noticias de la Navidad: lo que se compra, lo que se viaja, lo que se celebra y quién la pasa trabajando.",
    tema: "Noticias de Navidad 2026, sobre todo en Chile: compras y precios, comercio y horarios, viajes y carreteras, celebraciones, solidaridad, clima, seguridad y quienes trabajan esos días.",
    claves: /navidad|navide[ñn]|nochebuena|viejito pascuero|pap[áa] noel|pesebre|cena de pascua|24 de diciembre|25 de diciembre/i,
    breve: true,
    desde: "2026-12-24",
    hasta: "2026-12-25",
    activo: true,
  },
  {
    slug: "ano-nuevo",
    titulo: "Año Nuevo en el sucucho",
    bajada: "Las noticias del cambio de año: fuegos artificiales, viajes, celebraciones y lo que trae 2027.",
    tema: "Noticias de Año Nuevo 2027, sobre todo en Chile: celebraciones y fuegos artificiales, viajes y carreteras, comercio y horarios, seguridad, y lo que se viene en 2027.",
    claves: /a[ñn]o nuevo|fin de a[ñn]o|nochevieja|fuegos artificiales|31 de diciembre|cotill[óo]n|2027/i,
    breve: true,
    desde: "2026-12-26",
    hasta: "2027-01-01",
    activo: true,
  },
];

// ¿Está vigente hoy? Sin fechas, siempre (mientras esté activo).
export function vigente(especial, fecha) {
  return especial.activo && (!especial.desde || fecha >= especial.desde) && (!especial.hasta || fecha <= especial.hasta);
}
export const paginaDe = (e) => e.pagina || `especial.html?e=${e.slug}`;

const VENTANA_HORAS = 36;
const MAXIMO_NOTAS = 25;
const MAXIMO_ENTRADAS = 60;
const PLAZO_MODELO_MS = 90000;
const CLAVE = (slug) => `especial:${slug}`;
const CANDADO = (slug) => `especial:candado:${slug}`;

const normalizar = (s) => String(s || "").toLowerCase().replace(/[“”«»"]/g, "").replace(/\s+/g, " ").trim();

// Las notas de las últimas horas que hablan del tema, de todos los medios del diario.
export async function notasDelTema(especial, ahora = new Date(), bajar) {
  const resultados = await enTandas(FUENTES, 5, (f) => bajar(f).catch(() => []).then((notas) => [f, notas]));
  const vistas = new Set();
  const out = [];
  for (const [fuente, notas] of resultados) {
    if (fuente.formato === "conversacion") continue; // Reddit no es fuente de hechos
    for (const n of notas) {
      if (n.fecha && ahora - new Date(n.fecha) > VENTANA_HORAS * 3600 * 1000) continue;
      if (!especial.claves.test(`${n.titulo} ${n.resumen || ""}`)) continue;
      if (vistas.has(n.enlace)) continue;
      vistas.add(n.enlace);
      const medio = (n.medio || fuente.medio).replace(/[\s|·–-]+$/, "").trim() || fuente.medio;
      const titulo = n.titulo.endsWith(` - ${medio}`) ? n.titulo.slice(0, -(medio.length + 3)) : n.titulo;
      out.push({ ...n, titulo, medio, formato: fuente.formato || "nota" });
    }
  }
  out.sort((a, b) => new Date(b.fecha || 0) - new Date(a.fecha || 0));
  return out.slice(0, MAXIMO_NOTAS).map((n, i) => ({ id: i + 1, ...n }));
}

export function sistemaEspecial(especial) {
  return `Eres Kairos Del Río, filósofo decadente de internet y crítico de la actualidad chilena. Llevas el especial "${especial.titulo}" de tu diario. El tema: ${especial.tema}

Te paso lo que ya tiene el especial y las notas nuevas de los medios. Tu trabajo es sumar lo nuevo a la cronología.${especial.breve ? "\n\nEs un mini especial liviano: suma las noticias del tema que valgan la pena (a lo más 6 por vez), con tono festivo pero sin olvidar a quien lo pasa mal o trabajando. Nada de crónica roja morbosa." : ""}

Reglas:
- "entradas": una por hecho nuevo de verdad, que no esté ya en el especial. Cada una sale de UNA nota (su "id") y cuenta en 1 o 2 frases sobrias qué pasó, con SOLO lo que dicen el título y el resumen de esa nota. No agregues datos, cifras, nombres ni fechas que no estén ahí.
- Lo que no está confirmado va atribuido ("según <medio>…", "la SMA dice que…"). No des por probada una causa ni un culpable si la nota no lo hace. Un imputado no es culpable.
- Si dos notas cuentan lo mismo, una sola entrada. Si no hay nada nuevo, "entradas": [].
- Si es un video o un podcast, solo conoces su título y descripción: no digas qué se dijo adentro.
- "kairos_opina": tu opinión de cómo va el tema hoy, 2 a 4 frases, ácida pero piola, de abajo. Las bromas apuntan a los responsables, nunca a los afectados ni a los animales muertos. Sin acusar delitos que las notas no informan.
- No pongas citas entre comillas salvo que estén tal cual en la nota. Sin enlaces. Español de Chile, sin garabatos.

Responde SOLO con JSON:
{"entradas":[{"id":<número>,"texto":"…"}],"kairos_opina":"…"}`;
}

function listaNotas(notas) {
  return notas.map((n) => `[${n.id}] ${n.medio}${n.formato !== "nota" ? `, ${n.formato}` : ""}${n.fecha ? ` (${n.fecha.slice(0, 10)})` : ""} | ${n.titulo}${n.resumen ? ` | ${n.resumen}` : ""}`).join("\n");
}

async function pedirEspecial(env, especial, estado, notas) {
  let t;
  const plazo = new Promise((r) => (t = setTimeout(() => r(null), PLAZO_MODELO_MS)));
  const yaEsta = (estado?.entradas || []).slice(0, 25).map((e) => `- ${e.fecha?.slice(0, 10) || ""} ${e.texto} (${e.medio})`).join("\n") || `(todavía nada automático. ${especial.base || ""})`;
  try {
    const pedido = env.AI.run(env.MODELO || "@cf/deepseek-ai/deepseek-v4.1-flash-1017", {
      messages: [
        { role: "system", content: sistemaEspecial(especial) },
        { role: "user", content: `Lo que ya tiene el especial:\n${yaEsta}\n\nNotas nuevas:\n${listaNotas(notas)}` },
      ],
      temperature: 0.4,
      reasoning_effort: "none",
      max_completion_tokens: 2000,
    }).then((c) => {
      const x = c?.choices?.[0]?.message?.content ?? c?.response ?? null;
      return typeof x === "string" ? x.split("<|")[0] : null;
    });
    return await Promise.race([pedido, plazo]);
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

// El revisor: solo pasa lo que calza con su nota. El medio, el enlace y la fecha los pone el código.
export function revisarEspecial(datos, notas) {
  const porId = new Map(notas.map((n) => [n.id, n]));
  const sinTrampa = (texto, fuentes, largo) => {
    if (typeof texto !== "string") return null;
    const limpio = texto.replace(/\s+/g, " ").trim();
    if (!limpio || limpio.length > largo || /https?:|www\./i.test(limpio)) return null;
    const original = normalizar(fuentes.map((f) => `${f.titulo} ${f.resumen || ""}`).join(" "));
    return citas(limpio).every((c) => original.includes(normalizar(c))) ? limpio : null;
  };
  const entradas = [];
  const usadas = new Set();
  for (const e of Array.isArray(datos?.entradas) ? datos.entradas : []) {
    const nota = porId.get(Number(e?.id));
    if (!nota || usadas.has(nota.enlace)) continue;
    const texto = sinTrampa(e.texto, [nota], 420);
    if (!texto) continue;
    // Las cifras también tienen que estar en la nota.
    const numeros = normalizar(`${nota.titulo} ${nota.resumen || ""}`).match(/\d+(?:[.,]\d+)*/g) || [];
    if (!(texto.match(/\d+(?:[.,]\d+)*/g) || []).every((x) => numeros.includes(x))) continue;
    usadas.add(nota.enlace);
    entradas.push({ texto, medio: nota.medio, enlace: nota.enlace, fecha: nota.fecha || null });
  }
  const opina = sinTrampa(datos?.kairos_opina, notas, 900);
  return { entradas, opina };
}

export function unirEspecial(anterior, nuevo, ahora, edicion, fecha) {
  const enlaces = new Set((anterior?.entradas || []).map((e) => e.enlace));
  const frescas = nuevo.entradas.filter((e) => !enlaces.has(e.enlace)).map((e) => ({ ...e, fecha: e.fecha || ahora.toISOString(), edicion }));
  return {
    actualizado: ahora.toISOString(),
    edicion: `${fecha}:${edicion}`,
    entradas: [...frescas, ...(anterior?.entradas || [])].slice(0, MAXIMO_ENTRADAS),
    opina: nuevo.opina || anterior?.opina || null,
    opinaFecha: nuevo.opina ? ahora.toISOString() : anterior?.opinaFecha || null,
  };
}

export async function leerEspecial(env, slug) {
  const texto = await env.CONTADORES.get(CLAVE(slug)).catch(() => null);
  try { return texto ? JSON.parse(texto) : null; } catch { return null; }
}

// Actualiza un especial para la edición de ahora. Si ya se hizo en esta edición, o si otro
// lo está haciendo (candado de 10 minutos), no hace nada.
export async function actualizarEspecial(env, especial, fecha, ahora = new Date(), deps = {}) {
  const edicion = deps.edicion || edicionPorHora(ahora);
  const anterior = await leerEspecial(env, especial.slug);
  if (anterior?.edicion === `${fecha}:${edicion}`) return anterior;
  if (await env.CONTADORES.get(CANDADO(especial.slug))) return anterior;
  await env.CONTADORES.put(CANDADO(especial.slug), "1", { expirationTtl: 600 });
  const notas = await notasDelTema(especial, ahora, deps.bajar || ((f) => bajarFeed(f, env)));
  let nuevo = { entradas: [], opina: null };
  if (notas.length) nuevo = revisarEspecial(leerJson(await (deps.pedir || pedirEspecial)(env, especial, anterior, notas)), notas);
  const final = { slug: especial.slug, titulo: especial.titulo, ...unirEspecial(anterior, nuevo, ahora, edicion, fecha), notasRevisadas: notas.length };
  await env.CONTADORES.put(CLAVE(especial.slug), JSON.stringify(final));
  return final;
}

export async function actualizarEspeciales(env, fecha, ahora = new Date(), deps = {}) {
  for (const e of ESPECIALES.filter((x) => vigente(x, fecha))) {
    await actualizarEspecial(env, e, fecha, ahora, deps).catch(() => null);
  }
}

// ¿Le falta la actualización de la edición de ahora? (para ponerse al día si el cron falló)
export function leFalta(estado, fecha, ahora = new Date()) {
  return !estado || estado.edicion !== `${fecha}:${edicionPorHora(ahora)}`;
}

// Para la portada: los especiales vigentes, con su última novedad.
export async function listaEspeciales(env, fecha) {
  const out = [];
  for (const e of ESPECIALES.filter((x) => vigente(x, fecha))) {
    const estado = await leerEspecial(env, e.slug);
    out.push({ slug: e.slug, titulo: e.titulo, bajada: e.bajada || null, pagina: paginaDe(e), breve: Boolean(e.breve), actualizado: estado?.actualizado || null, edicion: estado?.edicion || null, ultima: estado?.entradas?.[0] || null, entradas: estado?.entradas?.length || 0 });
  }
  return out;
}
