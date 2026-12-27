// node scripts/test-paginas.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { paginaEdicion, paginaIndice, sitemap, unaPorPagina } from "./paginas.mjs";
const { paginaDeEdicion, anclaDeNoticia } = createRequire(import.meta.url)("../js/paginas.js");

assert.equal(paginaDeEdicion("2026-12-26", "madrugada"), "diario/2026-12-26-manana.html");
assert.equal(paginaDeEdicion("2026-12-26", "mediamanana"), "diario/2026-12-26-manana.html");
assert.equal(paginaDeEdicion("2026-12-26", "noche"), "diario/2026-12-26-noche.html");
assert.equal(paginaDeEdicion("../x", "noche"), null);
assert.equal(paginaDeEdicion("2026-12-26", "../x"), null);
assert.equal(anclaDeNoticia("¿Ñandú? La SMA pide 30 días más"), "nandu-la-sma-pide-30-dias-mas");

const lista = unaPorPagina([
  { clave: "2026-12-26:madrugada", fecha: "2026-12-26", edicion: "madrugada" },
  { clave: "2026-12-26:mediamanana", fecha: "2026-12-26", edicion: "mediamanana" },
  { clave: "2026-12-25:mediamanana", fecha: "2026-12-25", edicion: "mediamanana" },
  { clave: "2026-12-25:noche", fecha: "2026-12-25", edicion: "noche" },
]);
assert.deepEqual(lista.map((e) => e.clave), ["2026-12-26:mediamanana", "2026-12-25:noche", "2026-12-25:mediamanana"]);

const html = paginaEdicion({ fecha: "2026-12-26", edicion: "noche", noticias: [
  { seccion: "chile", titular: 'Un "titular" <script>', quePaso: "Pasó & pasó", opina: "Mmm", medio: "X", enlace: "javascript:alert(1)" },
] }, { anterior: "diario/2026-12-25-noche.html" });
assert.ok(!html.includes("<script>") && !html.includes("javascript:"));
assert.ok(html.includes('rel="canonical" href="https://kairos.palanka.cl/diario/2026-12-26-noche.html"'));
assert.ok(html.includes('href="2026-12-25-noche.html"'));
assert.ok(html.includes("inteligencia artificial"));
assert.ok(paginaIndice(lista).includes("2026-12-26-manana.html"));
assert.equal([...sitemap(lista).matchAll(/<loc>/g)].length, 7 + 3);
console.log("Páginas del Diario: todo bien");
