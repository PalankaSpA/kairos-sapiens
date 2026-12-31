// Pruebas del guion del noticiero, con el modelo simulado: node worker/test-noticiero.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "./index.js";
import { armarCorto, armarDiario, armarInvitacion, armarNoticiero, CIERRE, cierreCorto, cierreCuna, CRON_BUENA, CRON_ESPECIAL, CRON_NOTICIERO, leerCorto, leerNoticiero, NOTICIAS, noticiasDeLaSemana, POR_DIARIO, REMATES, repite, revisarBloque, seLee, toqueChileno } from "./noticiero.js";
import { DICHOS } from "./dichos.js";
import { lanzarVideo } from "./github.js";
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

// Después del titular, algo nuevo: si el modelo lo repite, va lo del Diario
assert.ok(repite("Suben los pasajes del metro.", "Los pasajes del metro suben."));
assert.ok(!repite("Suben los pasajes del metro.", "Serán 30 pesos más desde marzo, dijo el panel de expertos."));
assert.equal(revisarBloque({ titular: "Suben los pasajes del metro", que_paso: "Los pasajes del metro suben.", opina: "Uf." }, nota(0)).quePaso, "Pasó en 10 comunas. Nadie avisó antes.");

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

// La invitación para Instagram: la opinión más larga que no sea de una tragedia ni haya salido como cuña
{
  const n = (titular, opina, mas = {}) => ({ titular, quePaso: "Pasó.", opina, medio: "CIPER", enlace: titular, ...mas });
  const semana = [n("Corta.", "Uf."), n("Larga.", "Una opinión larga."), n("Mueren tres.", "Una opinión mucho más larga que las otras.")];
  assert.deepEqual(armarInvitacion(DIA, semana).noticias.map((x) => [x.titular, x.quePaso]), [["Larga.", ""]]);
  assert.equal(armarInvitacion(DIA, semana, [{ cuna: true, noticias: [n("Larga.", "a")] }, { noticias: [n("Corta.", "c")] }]).principal, "Corta.");
  assert.equal(armarInvitacion(DIA, semana.slice(1), [{ cuna: true, noticias: [n("Larga.", "a")] }]).principal, "Larga.");
  const triste = armarInvitacion(DIA, semana.slice(2));
  assert.ok(triste.noticias.length === 0 && triste.saludo);
  assert.equal(g.invita.noticias.length, 1);
}

// Tope de veces al día
const t = crearSemana();
for (let i = 0; i < 4; i++) assert.ok(await armarNoticiero(t, DIA));
assert.equal(await armarNoticiero(t, DIA), null);

// Los shorts: uno por edición, sin repetir lo que ya salió en otro
const k = crearSemana({}, ["2027-01-02"]);
const ed = (f, x, ids) => k.kv.set(`diario:archivo:${f}:${x}`, JSON.stringify({ fecha: f, noticias: ids.map((i) => nota(i)) }));
ed("2027-01-02", "madrugada", [0, 1, 2, 3]);
ed("2027-01-02", "mediamanana", [4, 5, 0, 1]);
ed("2027-01-02", "noche", [6, 0, 4]);
let visto = "";
const m = await armarCorto(k, "2027-01-02", "madrugada", { pedir: async (_, l, sis) => ((visto = sis), { noticias: [{ id: 3, titular: "Cierra una biblioteca", que_paso: "Pasó algo.", opina: "Lo pienso." }, { id: 77 }] }) });
// El de la mañana va con una sola noticia, la principal; las demás quedan para el domingo (Pau, 29-12-2026)
assert.deepEqual([m.noticias, m.todas].map((l) => l.map((n) => n.enlace.slice(-1))), [["2"], ["2", "0", "1"]]);
assert.ok(m.noticias[0].quePaso && m.cierre === cierreCorto("2027-01-02"));
assert.equal(m.principal, "Cierra una biblioteca.");
assert.equal(m.delModelo, 1);
assert.equal(m.saludo, "");
assert.ok(/noticiero corto/.test(visto) && /Elige 3 y/.test(visto) && !/semana|domingo|cada fecha/.test(visto.replace("durante la semana", "")), visto);
assert.deepEqual((await armarCorto(k, "2027-01-02", "mediamanana")).noticias.map((n) => n.enlace.slice(-1)), ["4", "5"]);
assert.equal(await armarCorto(k, "2027-01-02", "noche"), null); // queda una sola nueva
assert.equal(await armarCorto(k, "2027-01-02", "otra"), null);
assert.deepEqual(await leerCorto(k, "2027-01-02:madrugada"), m);
for (const malo of ["2027-01-02", "2027-01-02:x", "ultimo", "2027-01-02:constructor", ""]) assert.equal(await leerCorto(k, malo), null);

// El de la noche es una cuña: una sola opinión, y guarda todas para el domingo
const q = crearSemana({}, ["2027-01-02"]);
q.kv.set("diario:archivo:2027-01-02:noche", JSON.stringify({ fecha: "2027-01-02", noticias: [nota(0), nota(1), nota(2)] }));
const noticiasQ = [1, 2, 3].map((id) => ({ id, titular: `Titular ${"abc"[id - 1]}`, que_paso: "Pasó algo.", opina: "Lo pienso." }));
const cu = await armarCorto(q, "2027-01-02", "noche", { pedir: async (_, l, sis) => ((visto = sis), { cuna: { id: 2, opina: "Nadie avisó. Nadie renunció." }, noticias: noticiasQ }) });
assert.ok(visto.includes('"cuna"') && visto.match(/Responde SOLO/g).length === 1);
assert.deepEqual([cu.cuna, cu.saludo, cu.noticias.length, cu.noticias[0].opina, cu.noticias[0].quePaso, cu.principal, cu.todas.length], [true, "", 1, "Nadie avisó. Nadie renunció.", "", "Titular b.", 3]);
// El noticiero del día: las tres ediciones, en el orden del modelo, sin repetir y nunca el domingo
{
  const d = crearSemana({}, ["2027-01-02"]);
  const claves = ["noche", "mediamanana", "madrugada"];
  d.kv.set("diario:archivo:indice", JSON.stringify([...claves.map((x) => ({ clave: `2027-01-02:${x}`, fecha: "2027-01-02" })), { clave: "2027-01-01:noche", fecha: "2027-01-01" }]));
  const poner = (c, f, is) => d.kv.set(`diario:archivo:${c}`, JSON.stringify({ fecha: f, noticias: is.map((i) => nota(i)) }));
  poner("2027-01-02:noche", "2027-01-02", [0, 1]); poner("2027-01-02:mediamanana", "2027-01-02", [2, 3, 0]); poner("2027-01-02:madrugada", "2027-01-02", [4]); poner("2027-01-01:noche", "2027-01-01", [5]);
  let sis = "";
  const g = await armarDiario(d, "2027-01-02", { pedir: async (_, l, s) => ((sis = s), { noticias: [{ id: 5, titular: "Titular e", que_paso: "Pasó algo.", opina: "Lo pienso." }, { id: 5 }, { id: 1 }, { id: 99 }] }) });
  assert.deepEqual(g.noticias.map((n) => n.enlace.slice(-1)), ["4", "0", "1", "2", "3"]);
  assert.deepEqual([g.tipo, g.edicion, g.principal, g.delModelo], ["diario", "diario", "Titular e.", 2]);
  assert.ok(sis.includes(`Elige ${POR_DIARIO} y`) && /noticiero de la noche/.test(sis) && /mismo hecho, elige la más nueva/.test(sis) && !/esta semana/.test(sis), sis);
  assert.deepEqual(await leerCorto(d, "2027-01-02:diario"), g);
  assert.equal(await armarDiario(d, "2027-01-03"), null);
  assert.equal(await armarDiario(d, "2027-01-01"), null); // una sola noticia no es un noticiero
}
const cierres = ["2026-12-28", "2026-12-29", "2026-12-30", "2027-01-03", "2027-01-10"].map(cierreCuna);
assert.deepEqual(cierres.map((c) => c.includes("no les avisé")), [false, true, false, false, true]); // se turnan
assert.equal(new Set(cierres).size, 4);
for (const c of cierres) assert.ok(["kairos.palanka.cl", "YouTube", "Instagram", "todos los días"].every((n) => c.includes(n)) && c.length < 330, c);
const mala = await armarCorto(q, "2027-01-02", "noche", { pedir: async () => ({ cuna: { id: 2, opina: "Fueron 900 millones." }, noticias: noticiasQ }) });
assert.deepEqual([mala.noticias[0].opina, mala.principal, mala.cunaPropia], ["Lo pienso.", "Titular b.", false]);
// Si la primera cuña no sirve, se pide otra vez antes de usar el comentario del Diario
let veces = 0;
const segunda = await armarCorto(q, "2027-01-02", "noche", { pedir: async () => ({ cuna: { id: 3, opina: veces++ ? "Nadie responde. Eso sí es noticia." : "Fueron 900 millones." }, noticias: noticiasQ }) });
assert.deepEqual([veces, segunda.noticias[0].opina, segunda.principal, segunda.cunaPropia], [2, "Nadie responde. Eso sí es noticia.", "Titular c.", true]);
assert.match(toqueChileno("2027-01-02", "noche"), /en la opinión de la cuña/);
assert.equal((await armarCorto(q, "2027-01-02", "noche")).cuna, undefined); // sin modelo, el short de siempre

// El cierre de los shorts: dice que es una IA, dónde conversar y termina con un remate distinto cada día (Pau, 30-12-2026)
{
  const ocho = Array.from({ length: 8 }, (_, i) => cierreCorto(`2027-01-0${i + 1}`));
  assert.ok(new Set(ocho).size === 8 && ocho.every((c) => /una IA.*kairos\.palanka\.cl\. Sígueme/.test(c) && !/equivoc|undefined/.test(c)));
  assert.ok(REMATES.every((r) => r.length <= 60 && seLee(r, 60, "")));
}
// En la mañana basta una noticia nueva
const u = crearSemana({}, ["2027-01-02"]);
u.kv.set("diario:archivo:2027-01-02:madrugada", JSON.stringify({ fecha: "2027-01-02", noticias: [nota(0)] }));
assert.equal((await armarCorto(u, "2027-01-02", "madrugada")).noticias.length, 1);

// El especial del domingo junta los shorts, sin modelo. Con menos de cuatro días, sale la selección.
const z = crearSemana();
for (const [i, f] of siete.entries()) z.kv.set(`noticiero:corto:${f}:noche`, JSON.stringify({ id: `${f}:noche`, noticias: [{ titular: TEMAS[i], quePaso: "Pasó.", opina: "Uf.", dia: f, enlace: `https://x.cl/${i}` }] }));
z.kv.set(`noticiero:corto:${DIA}:madrugada`, JSON.stringify({ id: "x", noticias: [{ titular: "Repetida", dia: DIA, enlace: "https://x.cl/0" }] }));
const esp = await armarNoticiero(z, DIA, { pedir: async () => assert.fail("no debe llamar al modelo") });
assert.equal(esp.tipo, "especial");
assert.deepEqual(esp.noticias.map((n) => n.dia), siete);

// El cron, la lectura pública y la clave
const c = crearSemana();
const esperas = [];
await worker.scheduled({ cron: CRON_NOTICIERO, scheduledTime: Date.parse("2027-01-03T14:00:00Z") }, c, { waitUntil: (p) => esperas.push(p) });
assert.equal(esperas.length, 2); // el guion y las preguntas de la gente
await Promise.all(esperas);
const pedir = (ruta, op = {}) => worker.fetch(new Request(`https://k.example${ruta}`, { headers: { Origin: "https://kairos.palanka.cl" }, ...op }), c);
assert.equal((await (await pedir("/noticiero")).json()).fecha, DIA);
c.kv.set(`noticiero:corto:${DIA}:noche`, JSON.stringify({ id: "si" }));
assert.equal((await (await pedir(`/noticiero?corto=${DIA}:noche`)).json()).id, "si");
assert.equal((await pedir(`/noticiero?corto=${DIA}:madrugada`)).status, 404);
assert.equal((await worker.fetch(new Request("https://k.example/noticiero"), c)).status, 403);
const admin = (clave) => pedir("/diario/admin", { method: "POST", headers: { Origin: "https://kairos.palanka.cl", "Content-Type": "application/json" }, body: JSON.stringify({ clave, accion: "noticiero" }) });
assert.equal((await admin("mala")).status, 401);
// Un toque chileno distinto por video: el "po" o un dicho, siempre antes de la forma de responder
{
  assert.match(visto, /Un toque chileno: [^]+\nResponde SOLO con JSON/);
  const ediciones = ["madrugada", "mediamanana", "noche", "domingo"];
  const toques = Array.from({ length: DICHOS.length * 3 }, (_, i) => new Date(Date.parse("2027-01-01T12:00:00Z") + i * 864e5).toISOString().slice(0, 10)).flatMap((d) => ediciones.map((e) => toqueChileno(d, e).replace("la opinión de la cuña", "una sola de las opiniones")));
  assert.ok(toques.every((t) => !t.includes("undefined")) && toques.some((t) => t.includes('un "po"')) && new Set(toques).size === DICHOS.length + 1); // salen todos, y el po
  assert.ok(new Set(DICHOS.map(([d]) => d)).size === DICHOS.length && DICHOS.every(([d, q]) => d.length <= 70 && q && seLee(`Una opinión. ${d}.`, 200, "")));
  assert.notEqual(toqueChileno("2027-01-01", "madrugada"), toqueChileno("2027-01-01", "noche"));
}
// Con el permiso de GitHub, el Worker lanza el video apenas escribe el guion; sin él, no llama a nadie
const llamadas = [];
const fetchReal = globalThis.fetch;
globalThis.fetch = async (url, op) => (llamadas.push([url, op]), new Response(null, { status: 204 }));
assert.equal(await lanzarVideo({}, "noche"), false);
for (const [GITHUB_LANZADOR, veces] of [[undefined, 0], ["permiso", 1]]) {
  const en = crearSemana({ GITHUB_LANZADOR });
  const cola = [];
  await worker.scheduled({ cron: CRON_NOTICIERO, scheduledTime: Date.parse("2027-01-03T14:00:00Z") }, en, { waitUntil: (p) => cola.push(p) });
  await Promise.all(cola);
  assert.equal(llamadas.length, 0); // a las 11:00 solo se escribe: el video espera el ok a las preguntas
  await worker.scheduled({ cron: CRON_ESPECIAL, scheduledTime: Date.parse("2027-01-10T21:00:00Z") }, en, { waitUntil: (p) => cola.push(p) });
  await Promise.all(cola);
  assert.equal(llamadas.length, 0); // un guion de otro domingo no se lanza
  await worker.scheduled({ cron: CRON_ESPECIAL, scheduledTime: Date.parse("2027-01-03T21:00:00Z") }, en, { waitUntil: (p) => cola.push(p) });
  await Promise.all(cola);
  assert.equal(llamadas.length, veces);
}
assert.match(llamadas[0][0], /noticiero\.yml\/dispatches$/);
assert.deepEqual(JSON.parse(llamadas[0][1].body), { ref: "main", inputs: { cual: "domingo", voz: "automatica", subir: "true", publicar: "true" } });
// La buena noticia se lanza todos los días a su hora
{
  const cola = [];
  await worker.scheduled({ cron: CRON_BUENA, scheduledTime: Date.parse("2026-12-29T19:00:00Z") }, crearSemana({ GITHUB_LANZADOR: "permiso" }), { waitUntil: (p) => cola.push(p) });
  await Promise.all(cola);
  assert.equal(JSON.parse(llamadas.at(-1)[1].body).inputs.cual, "buena");
}
globalThis.fetch = fetchReal;
for (const cron of [CRON_NOTICIERO, CRON_ESPECIAL, CRON_BUENA]) assert.ok(readFileSync(new URL("./wrangler.jsonc", import.meta.url), "utf8").includes(`"${cron}"`));

process.stdout.write("noticiero: ok\n");
