// Las reflexiones, con el modelo simulado: node worker/test-reflexiones.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "./index.js";
import { borradorDeFrase, darForma, idDe, leerReflexiones, leerVideo, publicarReflexion, reflexionDeLaSemana, revisar, revisarVideo, tocaEstaSemana, validarFrase, videoDeLaSemana } from "./reflexiones.js";
import { d1 } from "./d1-de-prueba.mjs";

const DIA = "2026-12-30"; // miércoles
const parrafo = "Una idea que se explica con calma y sin apuro, para que alcance el largo mínimo. ".repeat(4).trim();
const buena = (extra = {}) => ({ fuentes: [1, 2, 99], titulo: "¿Quién decide?", bajada: "Sobre decidir.", parrafos: [parrafo, parrafo], otra_mirada: "Alguien tiene que decidir.", preguntas: ["¿Qué decides tú?"], ...extra });
const crear = () => {
  const noticias = [1, 2, 3, 4, 5].map((i) => ({ seccion: "chile", titular: `Titular ${i}`, quePaso: `Pasó en ${i}0 comunas y dijo "nadie avisó".`, opina: "Mmm.", medio: `Medio ${i}`, enlace: `https://x.cl/${i}` }));
  const kv = new Map([
    ["diario:archivo:indice", JSON.stringify([{ clave: "2026-12-29:noche", fecha: "2026-12-29" }])],
    ["diario:archivo:2026-12-29:noche", JSON.stringify({ fecha: "2026-12-29", noticias })],
  ]);
  return { kv, MURO: d1(), ORIGENES_PERMITIDOS: "https://kairos.palanka.cl", DIARIO_CLAVE: "clave-larga-123",
    CONTADORES: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) },
    AI: { run: async () => { throw new Error("no hay modelo"); } } };
};

// Revisor: cifras y citas solo si estaban
assert.ok(revisar(buena({ bajada: 'En 10 comunas dijeron "nadie avisó".' }), 'Pasó en 10 comunas y dijo "nadie avisó".'));
for (const bajada of ["En 11 comunas.", 'Dijo "ustedes sabrán".', "Mira https://x.cl"]) assert.equal(revisar(buena({ bajada }), "10"), null, bajada);
for (const mala of [{ preguntas: [] }, { preguntas: ["Piensa."] }, { parrafos: ["Corto.", "Corto."] }, { otra_mirada: "" }, { titulo: "x".repeat(91) }]) assert.equal(darForma(buena(mala)), null);
assert.equal(darForma(null), null);
assert.equal(idDe(DIA, "¿Ñandú o ego?"), "2026-12-30-nandu-o-ego");

// La semana: miércoles, una sola, con sus fuentes
let e = crear();
let pedidos = 0;
let r = await reflexionDeLaSemana(e, DIA, { pedir: async () => (pedidos++ ? buena() : buena({ bajada: "Son 777." })) });
assert.equal(pedidos, 2); // la primera traía una cifra inventada
assert.deepEqual(r.fuentes.map((f) => f.enlace), ["https://x.cl/1", "https://x.cl/2"]);
assert.equal((await leerReflexiones(e)).length, 1);
assert.equal(await reflexionDeLaSemana(e, "2026-12-31", { pedir: async () => assert.fail() }), null);
assert.ok(tocaEstaSemana([], "2027-01-01") && !tocaEstaSemana([], "2027-01-02") && tocaEstaSemana([r], "2027-01-06"));
e = crear();
assert.equal(await reflexionDeLaSemana(e, DIA), null); // sin modelo no sale nada, y mañana se intenta
assert.equal(await reflexionDeLaSemana(e, DIA, { pedir: async () => buena({ fuentes: [] }) }), null);
assert.ok(await reflexionDeLaSemana(e, "2026-12-31", { pedir: async () => buena() }));

// El video: una vez por reflexión, con lo que dice la reflexión, y si el miércoles falla se intenta después
const frase = "Una frase que se puede decir en voz alta sin apuro y se entiende.";
const video = (extra = {}) => ({ idea: [[frase, frase], [frase], [frase]], otra: [[frase], [frase]], pregunta: 1, ...extra });
const [ref] = await leerReflexiones(e);
assert.ok(revisarVideo(video(), ref));
for (const mala of [{ pregunta: 9 }, { idea: [["Corta."]] }, { otra: [] }, { idea: [[frase, frase, frase, "Son 777."]] }, { idea: [[frase, frase, frase, "Sin punto"]] }, { idea: [[frase, frase, "x".repeat(131) + "."]] }, { otra: [[frase, 'Dijo "nunca dicho".']] }, { idea: Array(15).fill([frase]) }]) assert.equal(revisarVideo(video(mala), ref), null, JSON.stringify(mala).slice(0, 80));
assert.equal(ref.fecha, "2026-12-31");
assert.equal(await videoDeLaSemana(e, "2026-12-31", { pedir: async () => null }), null);
const mensajes = [];
const g = await videoDeLaSemana(e, "2027-01-01", { pedir: async (_e, _s, m) => (mensajes.push(m), mensajes.length === 1 ? video({ idea: Array(15).fill([frase]) }) : video()) });
assert.ok(!mensajes[0].includes("primer intento") && mensajes[1].includes("más corto")); // si quedó largo, se le pide acortar
assert.deepEqual([g.fecha, g.id, g.edicion, g.pregunta, g.noticias.length], ["2027-01-01", ref.id, "reflexion", "¿Qué decides tú?", 2]);
assert.deepEqual(await leerVideo(e), g);
assert.equal(await videoDeLaSemana(e, "2027-01-01", { pedir: async () => assert.fail() }), null);
assert.equal(await videoDeLaSemana(e, "2027-01-02", { pedir: async () => assert.fail() }), null); // sábado
assert.equal(await videoDeLaSemana(e, "2027-01-06", { pedir: async () => assert.fail() }), null); // la de esa semana todavía no existe

// Algo que alguien dijo
assert.deepEqual(validarFrase({ frase: "«Nadie nos avisó»", quien: "Una vecina" }), { frase: "Nadie nos avisó", quien: "Una vecina" });
for (const [frase, error] of [["Hola", "frase-invalida"], ["x".repeat(301), "frase-invalida"], ["Escríbeme a hola@x.cl", "dato-personal"], ["Me quiero matar", "frase-delicada"]]) assert.equal(validarFrase({ frase }).error, error);
e = crear();
const b = await borradorDeFrase(e, DIA, { frase: "Nadie nos avisó" }, { pedir: async () => buena() });
assert.equal((await leerReflexiones(e)).length, 0); // es solo un borrador
assert.equal((await publicarReflexion(e, DIA, { ...b.reflexion, titulo: "" })).error, "texto-invalido");
assert.equal((await publicarReflexion(e, DIA, b.reflexion)).reflexion.id, "2026-12-30-quien-decide");

// Por la web: leer es público; quitar pide la clave
const pedir = (ruta, cuerpo) => worker.fetch(new Request("https://k.example" + ruta, { method: cuerpo ? "POST" : "GET", headers: { Origin: "https://kairos.palanka.cl" }, body: cuerpo && JSON.stringify(cuerpo) }), e);
assert.equal((await (await pedir("/reflexiones")).json()).reflexiones.length, 1);
assert.equal((await pedir("/reflexiones/video")).status, 404);
e.kv.set("reflexiones:video", JSON.stringify(g));
assert.equal((await (await pedir("/reflexiones/video")).json()).id, ref.id);
const quitar = { accion: "reflexion-quitar", id: "2026-12-30-quien-decide" };
assert.equal((await pedir("/diario/admin", { ...quitar, clave: "otra" })).status, 401);
assert.equal((await pedir("/diario/admin", { ...quitar, clave: "clave-larga-123" })).status, 200);
assert.equal((await pedir("/diario/admin", { ...quitar, clave: "clave-larga-123" })).status, 400);
assert.equal((await leerReflexiones(e)).length, 0);

// Las escritas a mano cumplen lo mismo
for (const x of JSON.parse(readFileSync(new URL("../reflexiones/escritas.json", import.meta.url), "utf8"))) {
  assert.ok(darForma(x), x.id);
  assert.ok(x.id.startsWith(`${x.fecha}-`));
}
console.log("reflexiones: ok");
