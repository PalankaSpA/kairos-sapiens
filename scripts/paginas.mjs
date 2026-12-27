// Escribe una página por edición del Diario, el índice y el sitemap: node scripts/paginas.mjs
//
// El Diario vive en el Worker y la portada lo pinta con JavaScript, así que quien comparte una
// noticia solo podía mandar la portada, y Google no tenía nada fijo que guardar. Estas páginas
// son HTML puro. Las corre .github/workflows/paginas.yml después de cada edición.
// Solo baja lo que ya es público. Con "todo" rehace también las ediciones antiguas.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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
const FIJAS = ["", "diario/", "mapocho.html", "linea.html", "temas.html", "ayuda.html", "privacidad.html"];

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
const PIE = `  <footer><a href="../">Kairos Del Río</a> · <a href="./">Todas las ediciones</a> · <a href="../ayuda.html">Líneas de ayuda</a> · <a href="../privacidad.html">Privacidad y términos</a> · Hecho por <a href="https://palanka.cl">Palanka Estudio</a></footer>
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
  writeFileSync(join(RAIZ, "sitemap.xml"), sitemap(lista));
  process.stdout.write(`${escritas} páginas escritas, ${readdirSync(join(RAIZ, "diario")).length - 1} en total\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await principal(process.argv[2] === "todo");
