// node scripts/test-paginas.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { indiceReflexiones, juntarReflexiones, paginaEdicion, paginaReflexion, paginaIndice, sitemap, unaPorPagina } from "./paginas.mjs";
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
assert.equal([...sitemap(lista).matchAll(/<loc>/g)].length, 8 + 3);

// Reflexiones
const ref = (id, extra) => ({ id, fecha: id.slice(0, 10), titulo: "<b>Uno</b>", bajada: "Dos", parrafos: ["Tres & tres"], otraMirada: "Cuatro", preguntas: ["¿Cinco?"], origen: { tipo: "frase", frase: "<script>", quien: "" }, fuentes: [], ...extra });
const juntas = juntarReflexiones([ref("2026-12-29-a"), ref("2027-02-01-futura")], [ref("2026-12-30-b"), ref("../../x", { fecha: "2026-12-01" })], "2026-12-30");
assert.deepEqual(juntas.map((r) => r.id), ["2026-12-30-b", "2026-12-29-a"]);
const pr = paginaReflexion(juntas[0], { anterior: juntas[1] });
assert.ok(!pr.includes("<b>") && !pr.includes("<script>") && pr.includes('href="2026-12-29-a.html"') && pr.includes("../#conversar-reflexion=2026-12-30-b"));
assert.ok(pr.includes("Algo que alguien dijo") && pr.includes("La otra mirada") && pr.includes("inteligencia artificial"));
assert.ok(!paginaReflexion(ref("2026-12-29-a", { fuentes: [{ titular: "x", medio: "y", enlace: "javascript:1" }] })).includes("javascript:"));
assert.ok(indiceReflexiones(juntas).includes("2026-12-29-a.html"));
console.log("Páginas del Diario: todo bien");
