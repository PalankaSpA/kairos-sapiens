// Escribe una página por edición del Diario, el índice y el sitemap: node scripts/paginas.mjs
//
// El Diario vive en el Worker y la portada lo pinta con JavaScript, así que quien comparte una
// noticia solo podía mandar la portada, y Google no tenía nada fijo que guardar. Estas páginas
// son HTML puro. Las corre .github/workflows/paginas.yml después de cada edición.
// Solo baja lo que ya es público. Con "todo" rehace también las ediciones antiguas.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const { paginaDeEdicion, anclaDeNoticia } = createRequire(import.meta.url)("../js/paginas.js");
const PROXY = "https://kairos-proxy.rojasgpaulina.workers.dev/";
const SITIO = "https://kairos.palanka.cl/";
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
// Las de estos días se rehacen siempre, por si Pau las corrigió en diario-admin.html.
const DIAS_QUE_SE_REHACEN = 10;
const SECCION = { chile: "Chile", mundo: "Mundo", economia: "Economía", ciencia: "Ciencia", cultura: "Cultura", curiosidades: "Curiosidades" };
const FIJAS = ["", "diario/", "reflexiones/", "mapocho.html", "linea.html", "temas.html", "ayuda.html", "privacidad.html"];

const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const recortar = (t, n) => (t.length <= n ? t : t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const fechaLarga = (dia) => new Date(`${dia}T12:00:00Z`).toLocaleDateString("es-CL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const nombreCorto = (pagina) => (pagina.endsWith("-noche.html") ? "Edición de la noche" : "Edición de la mañana");

function cabeza({ titulo, descripcion, ruta, tipo }) {
  const imagen = `${SITIO}img/kairos-compartir.png`;
  return `<!DOCTYPE html>
<html lang="es-CL">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descripcion)}">
<meta name="theme-color" content="#12101a">
<link rel="canonical" href="${SITIO}${ruta}">
<link rel="icon" type="image/png" sizes="32x32" href="../icons/favicon-32.png">
<link rel="stylesheet" href="../css/edicion.css">
<meta property="og:type" content="${tipo}">
<meta property="og:site_name" content="Kairos Del Río">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descripcion)}">
<meta property="og:url" content="${SITIO}${ruta}">
<meta property="og:image" content="${imagen}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="es_CL">
<meta name="twitter:card" content="summary_large_image">
</head>
<body>
<main>
`;
}
const PIE = `  <footer><a href="../">Kairos Del Río</a> · <a href="../diario/">Todas las ediciones</a> · <a href="../reflexiones/">Reflexiones</a> · <a href="../ayuda.html">Líneas de ayuda</a> · <a href="../privacidad.html">Privacidad y términos</a> · Hecho por <a href="https://palanka.cl">Palanka Estudio</a></footer>
<script src="../js/redes.js" defer></script>
</main>
</body>
</html>
`;

function noticia(n) {
  const enlace = /^https?:\/\//.test(n.enlace || "") ? `<a href="${esc(n.enlace)}" rel="noopener nofollow">${esc(n.medio)}</a>` : esc(n.medio);
  return `  <article id="${anclaDeNoticia(n.titular)}">
    <p class="antetitulo">${esc(SECCION[n.seccion] || n.seccion)}</p>
    <h2>${esc(n.titular)}</h2>
    <p>${esc(n.quePaso)}</p>
    <div class="opina"><strong>Kairos opina</strong> ${esc(n.opina)}</div>
    <p class="fuente">Fuente: ${enlace}</p>
  </article>
`;
}

export function paginaEdicion(diario, { anterior, siguiente } = {}) {
  const ruta = paginaDeEdicion(diario.fecha, diario.edicion);
  const primera = diario.noticias[0].titular;
  const otras = diario.noticias.slice(1, 3).map((n) => n.titular).join(". ");
  const enlace = (p, texto) => (p ? `<a href="${p.replace("diario/", "")}">${texto}</a>` : "<span></span>");
  return cabeza({
    titulo: `${primera} · Diario de Kairos`,
    descripcion: recortar(`${fechaLarga(diario.fecha)}. ${otras ? otras + ". " : ""}Las noticias comentadas por Kairos, con cada fuente a la vista.`, 200),
    ruta,
    tipo: "article",
  }) + `  <a class="volver" href="../">← Ir a la última edición</a>
  <p class="antetitulo">${nombreCorto(ruta)}</p>
  <h1>El Diario de Kairos</h1>
  <p><time datetime="${diario.fecha}">${esc(fechaLarga(diario.fecha))}</time></p>
  <p class="nota">Kairos es una inteligencia artificial: resume lo que publicó cada medio y da su opinión. Puede equivocarse. La nota completa está en la fuente.</p>
${diario.noticias.map(noticia).join("")}  <p><a class="boton" href="../">Conversar con Kairos →</a></p>
  <nav class="otras" aria-label="Otras ediciones">${enlace(anterior, "← Edición anterior")}${enlace(siguiente, "Edición siguiente →")}</nav>
${PIE}`;
}

export function paginaIndice(lista) {
  return cabeza({
    titulo: "Todas las ediciones del Diario de Kairos",
    descripcion: "El archivo del Diario de Kairos: las noticias de Chile y el mundo, comentadas por un filósofo caído al Mapocho, con cada fuente a la vista.",
    ruta: "diario/",
    tipo: "website",
  }) + `  <a class="volver" href="../">← Ir a la última edición</a>
  <h1>Todas las ediciones</h1>
  <ul class="lista">
${lista.map((e) => `    <li><span class="cuando">${esc(fechaLarga(e.fecha))} · ${nombreCorto(e.pagina)}</span><a href="${e.pagina.replace("diario/", "")}">${esc(e.titular || "Sin titular")}</a></li>`).join("\n")}
  </ul>
${PIE}`;
}

// ---------- Las reflexiones (specs/reflexiones.md) ----------

const VOLVER = `  <a class="volver" href="../">← Ir al Diario de Kairos</a>\n`;
const parrafos = (lista) => lista.map((p) => `    <p>${esc(p)}</p>`).join("\n");

function deDonde({ origen, fuentes = [] }) {
  if (origen?.tipo === "frase") return `  <blockquote class="frase"><p>${esc(origen.frase)}</p><p class="quien">${esc(origen.quien || "Algo que alguien dijo")}</p></blockquote>\n`;
  return fuentes.length ? `  <p class="nota">Nace de las noticias que Kairos comentó esta semana.</p>\n` : "";
}

export function paginaReflexion(r, { anterior, siguiente } = {}) {
  const ruta = `reflexiones/${r.id}.html`;
  const enlace = (x, texto) => (x ? `<a href="${x.id}.html">${texto}</a>` : "<span></span>");
  const fuentes = (r.fuentes || []).filter((f) => /^https?:\/\//.test(f.enlace || ""));
  return cabeza({ titulo: `${r.titulo} · Reflexiones de Kairos`, descripcion: recortar(r.bajada, 200), ruta, tipo: "article" }) + VOLVER + `  <p class="antetitulo">Reflexión</p>
  <h1>${esc(r.titulo)}</h1>
  <p class="bajada">${esc(r.bajada)}</p>
  <p class="nota"><time datetime="${r.fecha}">${esc(fechaLarga(r.fecha))}</time></p>
${deDonde(r)}  <div id="texto" class="reflexion">
${parrafos(r.parrafos)}
    <h2>La otra mirada</h2>
    <p>${esc(r.otraMirada)}</p>
    <h2>Ahora tú</h2>
    <ul class="preguntas">
${r.preguntas.map((p) => `      <li>${esc(p)}</li>`).join("\n")}
    </ul>
  </div>
  <p class="acciones"><a class="boton" href="../#conversar-reflexion=${r.id}">Conversarla con Kairos →</a> <a href="../visitas.html">Dejar tu opinión en el libro de visitas</a> <a href="https://wa.me/?text=${encodeURIComponent(`${r.titulo} ${SITIO}${ruta}`)}" target="_blank" rel="noopener">Mandarla por WhatsApp</a></p>
${fuentes.length ? `  <p class="fuente">Las noticias: ${fuentes.map((f) => `<a href="${esc(f.enlace)}" rel="noopener nofollow">${esc(f.titular.replace(/\.$/, ""))} (${esc(f.medio)})</a>`).join(" · ")}</p>\n` : ""}  <p class="nota">Kairos es una inteligencia artificial y se puede equivocar. No tiene la última palabra: solo pone el tema en la mesa.</p>
  <nav class="otras" aria-label="Otras reflexiones">${enlace(anterior, "← La anterior")}${enlace(siguiente, "La siguiente →")}</nav>
${PIE}`;
}

export function indiceReflexiones(lista) {
  return cabeza({
    titulo: "Reflexiones de Kairos",
    descripcion: "Ideas para pensar con calma, desde las noticias o desde algo que alguien dijo. Kairos pone el tema; la opinión es tuya.",
    ruta: "reflexiones/",
    tipo: "website",
  }) + VOLVER + `  <h1>Reflexiones</h1>
  <p class="bajada">Para pensar con más calma que un titular. A veces nacen de las noticias y a veces de algo que alguien dijo. Yo pongo el tema; la opinión es tuya.</p>
  <ul class="lista">
${lista.map((r) => `    <li><span class="cuando">${esc(fechaLarga(r.fecha))}</span><a href="${r.id}.html">${esc(r.titulo)}</a><br>${esc(r.bajada)}</li>`).join("\n")}
  </ul>
${PIE}`;
}

/** Las del Worker y las escritas a mano (reflexiones/escritas.json), sin las que tienen fecha futura. */
export function juntarReflexiones(escritas, delWorker, hoy) {
  const porId = new Map([...delWorker, ...escritas].map((r) => [r.id, r]));
  return [...porId.values()]
    .filter((r) => /^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,60}$/.test(r.id) && r.fecha <= hoy)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id));
}

async function escribirReflexiones(hoy) {
  const carpeta = join(RAIZ, "reflexiones");
  const escritas = JSON.parse(readFileSync(join(carpeta, "escritas.json"), "utf8"));
  const respuesta = await traer("reflexiones").catch(() => null);
  // Si el Worker no contesta, lo publicado queda como está: no se borra nada por una caída.
  if (!respuesta && existsSync(join(carpeta, "index.html"))) return null;
  const lista = juntarReflexiones(escritas, respuesta?.reflexiones || [], hoy);
  const van = new Set(["index.html"]);
  for (const [i, r] of lista.entries()) {
    van.add(`${r.id}.html`);
    writeFileSync(join(carpeta, `${r.id}.html`), paginaReflexion(r, { anterior: lista[i + 1], siguiente: lista[i - 1] }));
  }
  for (const f of readdirSync(carpeta)) if (f.endsWith(".html") && !van.has(f)) rmSync(join(carpeta, f));
  writeFileSync(join(carpeta, "index.html"), indiceReflexiones(lista));
  const u = lista[0];
  writeFileSync(join(carpeta, "ultima.json"), JSON.stringify(u ? { id: u.id, titulo: u.titulo, bajada: u.bajada, fecha: u.fecha } : {}) + "\n");
  return lista;
}

/** Las páginas de reflexiones que ya están escritas, para el sitemap. */
const reflexionesEnDisco = () => readdirSync(join(RAIZ, "reflexiones")).filter((f) => /^\d{4}-.*\.html$/.test(f)).sort().reverse()
  .map((f) => ({ pagina: `reflexiones/${f}`, fecha: f.slice(0, 10) }));

export function sitemap(paginas) {
  const urls = [...FIJAS.map((r) => `  <url><loc>${SITIO}${r}</loc></url>`), ...paginas.map((p) => `  <url><loc>${SITIO}${p.pagina}</loc><lastmod>${p.fecha}</lastmod></url>`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

/** Una por página, de la más nueva a la más vieja. Si están la madrugada y la media mañana, vale la segunda, que la incluye. */
export function unaPorPagina(ediciones) {
  const porPagina = new Map();
  for (const e of ediciones) {
    const pagina = paginaDeEdicion(e.fecha, e.edicion);
    if (!pagina) continue;
    if (!porPagina.has(pagina) || e.edicion === "mediamanana") porPagina.set(pagina, { ...e, pagina });
  }
  return [...porPagina.values()].sort((a, b) => b.fecha.localeCompare(a.fecha) || Number(b.edicion === "noche") - Number(a.edicion === "noche"));
}

async function traer(ruta) {
  const r = await fetch(PROXY + ruta, { headers: { Origin: "https://kairos.palanka.cl" } });
  if (!r.ok) throw new Error(`${ruta}: ${r.status}`);
  return r.json();
}

async function principal(todo) {
  const ediciones = [];
  for (let antes = ""; ;) {
    const parte = await traer("diario/archivo" + (antes ? `?antes=${encodeURIComponent(antes)}` : ""));
    ediciones.push(...parte.ediciones);
    if (!parte.hayMas || !parte.ediciones.length) break;
    antes = parte.ediciones.at(-1).clave;
  }
  const lista = unaPorPagina(ediciones);
  if (!lista.length) throw new Error("El archivo llegó vacío: no se toca nada");
  mkdirSync(join(RAIZ, "diario"), { recursive: true });
  const hoy = Date.parse(new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" }));
  let escritas = 0;
  for (const [i, e] of lista.entries()) {
    const archivo = join(RAIZ, e.pagina);
    if (!todo && existsSync(archivo) && hoy - Date.parse(e.fecha) > DIAS_QUE_SE_REHACEN * 864e5) continue;
    const diario = await traer(`diario?ed=${encodeURIComponent(e.clave)}`);
    if (diario.fecha !== e.fecha || !diario.noticias?.length) throw new Error(`${e.clave} llegó mal`);
    const html = paginaEdicion(diario, { anterior: lista[i + 1]?.pagina, siguiente: lista[i - 1]?.pagina });
    if (existsSync(archivo) && readFileSync(archivo, "utf8") === html) continue;
    writeFileSync(archivo, html);
    escritas++;
  }
  writeFileSync(join(RAIZ, "diario/index.html"), paginaIndice(lista));
  await escribirReflexiones(new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" }));
  writeFileSync(join(RAIZ, "sitemap.xml"), sitemap([...reflexionesEnDisco(), ...lista]));
  process.stdout.write(`${escritas} páginas escritas, ${readdirSync(join(RAIZ, "diario")).length - 1} en total\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await principal(process.argv[2] === "todo");
