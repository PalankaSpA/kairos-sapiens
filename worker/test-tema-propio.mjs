// Pruebas del tema propio sin Cloudflare: node worker/test-tema-propio.mjs (Node 22.5 o posterior)
import assert from "node:assert/strict";
import worker from "./index.js";
import { leerCupo } from "./cupos.js";
import { confirmarPago, contarPago, crearPago, totalDelMes } from "./donar.js";
import { actualizarTemasPropios, atenderTemaPropio, buscador, codigoNuevo, entenderTema, limpiarTemas, sinRepetir, temaDeCodigo } from "./tema-propio.js";
import { d1 } from "./d1-de-prueba.mjs";

const DIA = 864e5;
const T0 = Date.parse("2027-01-02T18:00:00Z"); // 15:00 en Chile
const kv = () => { const m = new Map(); return { m, get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, v), delete: async (k) => void m.delete(k) }; };
const modelo = (o) => ({ n: 0, async run() { this.n++; return { choices: [{ message: { content: JSON.stringify(o) } }] }; } });
// Entiende el tema con `o` y da por buenas las notas, salvo las que diga `fuera`.
const lector = (o, fuera = /$^/) => ({ n: 0, async run(_, p) {
  this.n++;
  const u = JSON.parse(p.messages[1].content);
  return { response: JSON.stringify(u.notas ? { ids: u.notas.filter((n) => !fuera.test(n.titulo)).map((n) => n.id) } : o) };
} });
const VINA = { veredicto: "ok", titulo: "Festival de Viña", palabras: ["Festival de Viña", "Quinta Vergara"] };
const entorno = (extra = {}) => ({
  ORIGENES_PERMITIDOS: "https://k", TEMA_PROPIO: "prueba", TEMA_PROPIO_PAGO: "0", TOPE_PRUEBAS_DIARIO: "5", TOPE_PREVIAS_DIARIO: "50", TOPE_TEMAS_PROPIOS: "100",
  MURO: d1(), CONTADORES: kv(), AI: lector(VINA), ...extra,
});
const nota = (titulo, k, ahora = T0) => ({ titulo, resumen: "", enlace: `https://ciper/${k}`, fecha: new Date(ahora - 3600e3).toISOString() });
const NOTAS = [nota("Anuncian artistas para el festival de vina", 1), nota("Sube el IVA", 2), nota("La Quinta Vergara se prepara", 3)];
const deps = (notas = NOTAS, extra = {}) => ({
  bajar: async (f) => (f.medio === "CIPER" ? notas : []),
  pedir: async (e, esp, ant, ns) => JSON.stringify({ entradas: ns.map((n) => ({ id: n.id, texto: "Novedad del tema." })), kairos_opina: "Que empiece el show." }),
  ...extra,
});
const llamar = async (env, ruta, datos, ahora = T0, d = deps()) => {
  const r = await atenderTemaPropio(ruta, env, datos, { ip: "x", dia: new Date(ahora).toISOString().slice(0, 10), ahora }, d);
  return { s: r.estado, ...r.cuerpo };
};
const conPrueba = async (extra, ahora = T0) => {
  const env = entorno(extra);
  await llamar(env, "/tema/previa", { tema: "Festival de Viña" }, ahora);
  const p = await llamar(env, "/tema/prueba", { tema: "Festival de Viña" }, ahora);
  assert.equal(p.s, 200);
  return { env, p };
};

// Palabras enteras, sin tildes
assert.ok(!buscador(["IVA"]).test("El festival cultiva") && buscador(["IVA"]).test("Sube el IVA."));
assert.ok(buscador(["Festival de Viña"]).test("FESTIVAL DE VINA 2027") && !buscador(["C++"]).test("c"));
assert.match(codigoNuevo(), /^TEMA(-[2-9A-Z]{4}){3}$/);

assert.equal(sinRepetir([nota("El arte, como terapia", 1), nota("El arte como terapia", 2), nota("Otra", 3)]).length, 2);

// CA-01: cuántas notas hay y hasta 3 titulares
{
  const env = entorno();
  const p = await llamar(env, "/tema/previa", { tema: "Festival de Viña" });
  assert.deepEqual([p.s, p.notas, p.titulares.length, p.titulares[0].medio], [200, 2, 2, "CIPER"]);
}
// Las que calzan por palabras pero son de otra cosa no se cuentan
{
  const env = entorno({ AI: lector(VINA, /Quinta/) });
  assert.equal((await llamar(env, "/tema/previa", { tema: "Festival de Viña" })).notas, 1);
  const nada = entorno({ AI: lector(VINA, /./) });
  assert.equal((await llamar(nada, "/tema/previa", { tema: "Festival de Viña" })).notas, 0);
  assert.equal((await llamar(nada, "/tema/prueba", { tema: "Festival de Viña" })).error, "sin-noticias");
  const roto = entorno({ AI: modelo(VINA) }); // no devuelve ids
  assert.equal((await llamar(roto, "/tema/previa", { tema: "Festival de Viña" })).error, "kairos-dormido");
}
// CA-02: sin noticias no hay prueba, aunque se pida directo. Sin vista previa, tampoco.
{
  const env = entorno();
  assert.equal((await llamar(env, "/tema/prueba", { tema: "Festival de Viña" })).error, "previa-vencida");
  const vacio = deps([nota("Otra cosa", 9)]);
  assert.equal((await llamar(env, "/tema/previa", { tema: "Festival de Viña" }, T0, vacio)).notas, 0);
  assert.equal((await llamar(env, "/tema/prueba", { tema: "Festival de Viña" }, T0, vacio)).error, "sin-noticias");
}
// CA-03: 7 días justos; después se pausa, se lee 30 días más y se borra
{
  const { env, p } = await conPrueba();
  assert.equal(p.entradas.length, 2);
  assert.equal(p.vence, Date.parse("2027-01-09T18:00:00Z"));
  let pedidos = 0;
  const contar = (notas, ahora) => deps(notas, { edicion: "noche", pedir: async (e, x, a, ns) => { pedidos++; return deps().pedir(e, x, a, ns); } });
  const ed = (dia, ahora, notas) => actualizarTemasPropios(env, dia, new Date(ahora), contar(notas));
  await ed("2027-01-02", T0 + 5 * 3600e3, NOTAS);
  assert.equal(pedidos, 0); // nada nuevo: no gasta modelo
  const t1 = T0 + DIA;
  await ed("2027-01-03", t1, [nota("Festival de Viña suma jurado", 4, t1)]);
  await ed("2027-01-03", t1, [nota("Festival de Viña suma otro", 5, t1)]); // misma edición: no repite
  assert.equal(pedidos, 1);
  assert.equal((await llamar(env, "/tema/ver", { codigo: p.codigo.toLowerCase() }, t1)).entradas.length, 3);
  const fin = T0 + 7 * DIA;
  await ed("2027-01-09", fin, [nota("Festival de Viña al cierre", 6, fin)]);
  assert.equal(pedidos, 1);
  const v = await llamar(env, "/tema/ver", { codigo: p.codigo }, fin);
  assert.deepEqual([v.activo, v.entradas.length, v.pagado], [false, 3, false]);
  await limpiarTemas(env, fin + 29 * DIA);
  assert.equal((await llamar(env, "/tema/ver", { codigo: p.codigo }, fin)).s, 200);
  await limpiarTemas(env, fin + 31 * DIA);
  assert.equal((await llamar(env, "/tema/ver", { codigo: p.codigo }, fin)).s, 404);
}
// En las ediciones, lo que no es del tema no llega a Kairos ni gasta su lectura
{
  const { env, p } = await conPrueba();
  env.AI = lector(VINA, /ajena/);
  const t1 = T0 + DIA;
  let pedidos = 0;
  await actualizarTemasPropios(env, "2027-01-03", new Date(t1), deps([nota("Quinta Vergara ajena", 8, t1)], { edicion: "noche", pedir: async () => { pedidos++; return null; } }));
  assert.deepEqual([pedidos, (await temaDeCodigo(env, p.codigo)).edicion], [0, "2027-01-03:noche"]);
}
// Si el modelo falla, la edición no queda marcada
{
  const { env, p } = await conPrueba();
  const t1 = T0 + DIA;
  await actualizarTemasPropios(env, "2027-01-03", new Date(t1), deps([nota("Festival de Viña X", 7, t1)], { edicion: "noche", pedir: async () => null }));
  assert.equal((await temaDeCodigo(env, p.codigo)).edicion, "2027-01-02:inicio");
}
// CA-04 y CA-05: el pago suma 30 días una sola vez, sobre lo que quede
{
  const { env, p } = await conPrueba({ TEMA_PROPIO_PAGO: "1", MP_ACCESS_TOKEN: "tok" }, Date.now() - 2 * DIA); // le quedan 5 días
  let enviado;
  const crear = async (u, i) => { enviado = JSON.parse(i.body); return new Response(JSON.stringify({ id: "ORD1", checkout_url: "https://mp/x" }), { status: 201 }); };
  const pedido = { tipo: "tema", monto: 1000, codigo: p.codigo };
  assert.equal((await crearPago(env, { ...pedido, codigo: codigoNuevo() }, "https://k", "a", crear)).estado, 404);
  assert.equal((await crearPago(env, { ...pedido, monto: 500 }, "https://k", "a", crear)).estado, 400);
  assert.equal((await crearPago(env, pedido, "https://k", "a", crear)).cuerpo.url, "https://mp/x");
  assert.ok(enviado.config.online.success_url.startsWith("https://k/tema-propio.html?pago=volvio&ref="));
  assert.ok(!JSON.stringify(enviado).includes(p.codigo)); // el código no llega a Mercado Pago
  const ref = enviado.external_reference;
  const orden = (o) => async () => new Response(JSON.stringify({ status: "processed", currency: "CLP", total_amount: "1000", total_paid_amount: "1000", external_reference: ref, ...o }));
  assert.equal((await confirmarPago(env, ref, "2027-01-04", orden({ status: "processing" }))).estado, 409);
  assert.equal((await temaDeCodigo(env, p.codigo)).vence, p.vence);
  for (let i = 0; i < 3; i++) assert.equal((await confirmarPago(env, ref, "2027-01-04", orden())).estado, 200);
  await contarPago(env, "ORD1", undefined, "2027-01-04", orden()); // y el aviso de Mercado Pago
  const fila = await temaDeCodigo(env, p.codigo);
  assert.equal(fila.vence, p.vence + 30 * DIA);
  assert.equal(Math.round((fila.vence - Date.now()) / DIA), 35);
  assert.equal(await totalDelMes(env, "2027-01-04"), 1000);
  assert.equal(await leerCupo(env, "extra", "2027-01-04"), 0); // no libera conversaciones
}
// Con un pago en camino, el tema vencido no se borra
{
  const { env, p } = await conPrueba({ TEMA_PROPIO_PAGO: "1", MP_ACCESS_TOKEN: "tok" }, Date.now() - 36 * DIA);
  await crearPago(env, { tipo: "tema", monto: 1000, codigo: p.codigo }, "https://k", "a", async () => new Response(JSON.stringify({ id: "O", checkout_url: "https://mp/x" })));
  await limpiarTemas(env, Date.now() + 2 * DIA);
  assert.ok(await temaDeCodigo(env, p.codigo));
}
// CA-06: personas privadas, riesgo y datos personales se rechazan sin crear nada
{
  for (const [veredicto, error] of [["persona", "persona"], ["no", "no-se-puede"], ["dudoso", "dudoso"], ["riesgo", "riesgo"]]) {
    const env = entorno({ AI: modelo({ veredicto }) });
    assert.equal((await llamar(env, "/tema/previa", { tema: "mi ex Juan Pérez" })).error, error);
    assert.equal((await llamar(env, "/tema/prueba", { tema: "mi ex Juan Pérez" })).error, "previa-vencida");
  }
  const env = entorno();
  assert.equal((await llamar(env, "/tema/previa", { tema: "me quiero matar" })).error, "riesgo");
  assert.equal((await llamar(env, "/tema/previa", { tema: "juan@correo.cl" })).error, "persona");
  assert.equal(env.AI.n, 0);
  assert.equal((await entenderTema({ AI: { run: async () => ({ response: "hola" }) } }, "x")).veredicto, "falla");
}
// CA-07 y CA-08, por las rutas de verdad
{
  const pedir = async (env, ruta, cuerpo) => {
    const r = await worker.fetch(new Request(`https://w${ruta}`, { method: cuerpo ? "POST" : "GET", headers: { Origin: "https://k", "Content-Type": "application/json" }, body: cuerpo && JSON.stringify(cuerpo) }), env);
    return { s: r.status, texto: await r.text() };
  };
  const { env, p } = await conPrueba();
  assert.ok(!(await pedir(env, "/especiales?todos=1")).texto.includes("Viña"));
  assert.equal(JSON.parse((await pedir(env, "/tema")).texto).pago, false);
  assert.equal((await pedir(env, "/donar", { tipo: "tema", monto: 1000, codigo: p.codigo })).s, 503);
  env.MP_ACCESS_TOKEN = "tok";
  assert.equal((await pedir(env, "/donar", { tipo: "tema", monto: 1000, codigo: p.codigo })).s, 503);
  assert.equal((await pedir(env, "/tema/ver", { codigo: p.codigo })).s, 200);
  env.TEMA_PROPIO = "0";
  assert.equal(JSON.parse((await pedir(env, "/tema")).texto).modo, "0");
  assert.equal((await pedir(env, "/tema/previa", { tema: "Festival de Viña" })).s, 503);
  assert.equal((await pedir(env, "/tema/borrar", { codigo: p.codigo })).s, 200);
  assert.equal((await pedir(env, "/tema/ver", { codigo: p.codigo })).s, 404);
}
// Topes
{
  const env = entorno({ TOPE_PRUEBAS_DIARIO: "1" });
  await llamar(env, "/tema/previa", { tema: "Festival de Viña" });
  assert.equal((await llamar(env, "/tema/prueba", { tema: "Festival de Viña" })).s, 200);
  assert.equal((await llamar(env, "/tema/prueba", { tema: "Festival de Viña" })).error, "sin-cupo");
}
console.log("ok: todas las pruebas del tema propio pasan");
