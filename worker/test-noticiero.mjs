// Pruebas del guion del noticiero, con el modelo simulado: node worker/test-noticiero.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "./index.js";
import { armarNoticiero, CIERRE, CRON_NOTICIERO, leerNoticiero, NOTICIAS, noticiasDeLaSemana, revisarBloque, seLee } from "./noticiero.js";
import { d1 } from "./d1-de-prueba.mjs";

const DIA = "2027-01-03";
const TEMAS = ["Suben pasajes metro santiaguino", "Descubren volcán submarino antártico", "Cierran biblioteca comunal valdiviana", "Gaviotas invaden terminal pesquero", "Exportadores cerezas pierden contenedores", "Festival teatro callejero vuelve", "Sequía amenaza viñedos maulinos", "Científicas clasifican abejas nativas"];
const SECCIONES = ["chile", "ciencia", "chile", "curiosidades", "economia", "cultura", "chile", "ciencia"];
const nota = (i, extra = {}) => ({ id: i, seccion: SECCIONES[i], medio: `Medio ${i}`, titular: TEMAS[i], quePaso: `Pasó en ${10 + i} comunas. Nadie avisó antes.`, opina: `Mi opinión larga ${i}. El remate va acá.`, enlace: `https://x.cl/${i}`, ...extra });
const crearEnv = (extra = {}, notas = TEMAS.map((_, i) => nota(i))) => {
  const kv = new Map([
    ["diario:archivo:indice", JSON.stringify([{ clave: "2027-01-02:noche", fecha: "2027-01-02" }, { clave: "2026-12-29:noche", fecha: "2026-12-29" }, { clave: "2026-12-27:noche", fecha: "2026-12-27" }])],
    ["diario:archivo:2027-01-02:noche", JSON.stringify({ fecha: "2027-01-02", noticias: notas.slice(0, 4) })],
    ["diario:archivo:2026-12-29:noche", JSON.stringify({ fecha: "2026-12-29", noticias: [...notas.slice(4), nota(0), nota(1, { enlace: "https://reddit.com/x", medio: "r/chile" })] })],
    ["diario:archivo:2026-12-27:noche", JSON.stringify({ fecha: "2026-12-27", noticias: [nota(0, { enlace: "https://x.cl/vieja" })] })],
  ]);
  return { kv, MURO: d1(), ORIGENES_PERMITIDOS: "https://kairos.palanka.cl", DIARIO_CLAVE: "clave-larga-123",
    CONTADORES: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) },
    AI: { run: async () => { throw new Error("no hay modelo"); } }, ...extra };
};

// La semana: 7 días contando el domingo, sin repetidas ni Reddit
const lista = await noticiasDeLaSemana(crearEnv(), DIA);
assert.deepEqual(lista.map((n) => n.id), [0, 1, 2, 3, 4, 5, 6, 7]);

// Qué se puede leer en voz alta
assert.ok(seLee("Van 6.600 personas sin agua.", 240, "6.600 personas"));
for (const malo of ["Van 7.000 personas.", "Pasó hoy en Chile.", "Subió un 5%.", 'Dijo "basta".', "Ver https://x.cl", "Es de anoche."]) assert.ok(!seLee(malo, 240, "6.600 y 5"), malo);
assert.ok(seLee("El anhoyo sigue.", 240, "")); // "hoy" solo como palabra entera

// Lo que el modelo inventa se cambia por el Diario
const b = revisarBloque({ titular: "Suben los pasajes", que_paso: "Subieron 900 pesos.", opina: "Suena corto. Suena bien." }, nota(0));
assert.deepEqual([b.titular, b.quePaso, b.opina, b.medio, b.enlace], ["Suben los pasajes.", "Pasó en 10 comunas. Nadie avisó antes.", "Suena corto. Suena bien.", "Medio 0", "https://x.cl/0"]);
assert.equal(revisarBloque({}, nota(0, { quePaso: "Hoy pasó." })), null);
assert.match(revisarBloque({}, nota(0, { titular: "Un buque de EE.UU. frente a Cuba" })).titular, /^Un buque de Estados Unidos frente a Cuba\.$/);

const siete = ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"];
const crearSemana = (extra = {}, dias = siete) => {
  const e = crearEnv(extra);
  e.kv.set("diario:archivo:indice", JSON.stringify(dias.map((f) => ({ clave: `${f}:noche`, fecha: f }))));
  dias.forEach((f, i) => e.kv.set(`diario:archivo:${f}:noche`, JSON.stringify({ fecha: f, noticias: [nota(i), nota(i, { titular: `Otra ${i}`, enlace: `https://x.cl/otra${i}` })] })));
  return e;
};

// Con el modelo: la primera que elige de cada día, sin inventar ids, en orden de fecha.
// El día que se salta (el 1 de enero) entra con lo del Diario.
const e = crearSemana();
const ids = [13, 11, 12, 7, 5, 3, 99, 1]; // el 11 y el 12 son del mismo día
const g = await armarNoticiero(e, DIA, { pedir: async () => ({ principal: 7, noticias: ids.map((id) => ({ id, titular: `Titular corto ${"abcdefghijklmn"[id % 14]}`, que_paso: "Pasó algo.", opina: "Lo pienso." })) }) });
assert.deepEqual(g.noticias.map((n) => n.dia), siete);
assert.equal(g.noticias.length, NOTICIAS);
assert.deepEqual(g.noticias.map((n) => n.enlace.slice(-1)), ["0", "1", "2", "3", "4", "5", "6"]);
assert.equal(g.noticias[4].titular, "Exportadores cerezas pierden contenedores.");
assert.equal(g.delModelo, 6);
assert.equal(g.principal, "Titular corto h.");
assert.equal(g.cierre, CIERRE);
assert.deepEqual(await leerNoticiero(e), g);

// Sin modelo, sale igual con el Diario. Sin noticias, no sale.
const caido = await armarNoticiero(crearSemana(), DIA);
assert.equal(caido.noticias.length, NOTICIAS);
assert.equal(caido.delModelo, 0);
assert.equal(await armarNoticiero(crearEnv({}, []), DIA), null);
assert.equal(await armarNoticiero(crearSemana({}, siete.slice(5)), DIA), null); // dos días no alcanzan

// Tope de veces al día
const t = crearSemana();
for (let i = 0; i < 4; i++) assert.ok(await armarNoticiero(t, DIA));
assert.equal(await armarNoticiero(t, DIA), null);

// El cron, la lectura pública y la clave
const c = crearSemana();
const esperas = [];
await worker.scheduled({ cron: CRON_NOTICIERO, scheduledTime: Date.parse("2027-01-03T14:00:00Z") }, c, { waitUntil: (p) => esperas.push(p) });
assert.equal(esperas.length, 1);
await Promise.all(esperas);
const pedir = (ruta, op = {}) => worker.fetch(new Request(`https://k.example${ruta}`, { headers: { Origin: "https://kairos.palanka.cl" }, ...op }), c);
assert.equal((await (await pedir("/noticiero")).json()).fecha, DIA);
assert.equal((await worker.fetch(new Request("https://k.example/noticiero"), c)).status, 403);
const admin = (clave) => pedir("/diario/admin", { method: "POST", headers: { Origin: "https://kairos.palanka.cl", "Content-Type": "application/json" }, body: JSON.stringify({ clave, accion: "noticiero" }) });
assert.equal((await admin("mala")).status, 401);
assert.ok(readFileSync(new URL("./wrangler.jsonc", import.meta.url), "utf8").includes(`"${CRON_NOTICIERO}"`));

process.stdout.write("noticiero: ok\n");
