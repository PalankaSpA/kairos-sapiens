// Pruebas del diario por correo sin Brevo: node worker/test-correo.mjs (Node 22.5 o posterior)
import assert from "node:assert/strict";
import { armarCorreo, correoListo, correoValido, inscribir, mandarCorreo } from "./correo.js";
import { d1 } from "./d1-de-prueba.mjs";

const DIA = "2026-12-24";
const n = (id, extra = {}) => ({ id, titular: `Titular ${id}`, quePaso: "Pasó algo.", opina: "Opino.", medio: "CIPER", enlace: `https://a.cl/${id}?a=1&b=2`, ...extra });
const diario = { fecha: DIA, noticias: [n(1), n(2), n(3)], aviso: { id: 2, enlace: n(2).enlace, sobrio: false, datoId: 3, dato: "Entrada gratis", datoMedio: "Turno" } };
const entorno = (extra = {}) => ({
  BREVO_API_KEY: "clave", BREVO_LISTA: "4", BREVO_PLANTILLA: "7", CORREO_DE: "kairos@palanka.cl", TOPE_CORREO: "200", TOPE_CONFIRMACIONES: "2",
  MURO: d1(), CONTADORES: { get: async () => JSON.stringify(diario) }, ...extra,
});
function falso({ inscritos = 5, falla = "" } = {}) {
  const pedidos = [];
  const buscar = async (url, o) => {
    const ruta = url.replace("https://api.brevo.com/v3", "");
    pedidos.push([o.method, ruta, o.body && JSON.parse(o.body)]);
    assert.equal(o.headers["api-key"], "clave");
    if (falla && ruta.includes(falla)) return new Response("{}", { status: 500 });
    if (ruta === "/contacts/lists/4") return Response.json({ uniqueSubscribers: inscritos });
    if (ruta === "/emailCampaigns") return Response.json({ id: 9 }, { status: 201 });
    if (ruta.endsWith("/sendNow")) return new Response(null, { status: 204 });
    return Response.json({}, { status: 201 });
  };
  return { pedidos, buscar };
}

for (const c of ["cata@correo.cl", "a.b+kairos@sub.dominio.com"]) assert.ok(correoValido(c), c);
for (const c of ["cata", "cata@correo", "a b@c.cl", "a@b.cl, c@d.cl", "a@-b.cl", "<a@b.cl>", "", null, `${"a".repeat(65)}@b.cl`]) assert.ok(!correoValido(c), String(c));

// Apagado si falta cualquier cosa (CA-11)
assert.ok(correoListo(entorno()));
for (const falta of ["BREVO_API_KEY", "BREVO_LISTA", "BREVO_PLANTILLA", "CORREO_DE"]) {
  const env = entorno({ [falta]: "" });
  const f = falso();
  assert.equal((await inscribir(env, { correo: "a@b.cl", acepta: true }, { dia: DIA, buscar: f.buscar })).estado, 404);
  assert.equal(await mandarCorreo(env, DIA, f.buscar), "apagado");
  assert.equal(f.pedidos.length, 0);
}

// Inscribirse: con confirmación (CA-08), sin guardar el correo aquí
{
  const env = entorno();
  const f = falso();
  const pedir = (d) => inscribir(env, d, { ip: "203.0.113.7", dia: DIA, buscar: f.buscar });
  assert.equal((await pedir({ correo: "malo", acepta: true })).cuerpo.error, "correo-invalido");
  assert.equal((await pedir({ correo: "cata@correo.cl" })).cuerpo.error, "falta-aceptar");
  assert.equal(f.pedidos.length, 0);
  assert.deepEqual((await pedir({ correo: " cata@correo.cl ", acepta: true })).cuerpo, { enviado: true });
  assert.deepEqual(f.pedidos.at(-1), ["POST", "/contacts/doubleOptinConfirmation", { email: "cata@correo.cl", includeListIds: [4], templateId: 7, redirectionUrl: "https://kairos.palanka.cl/cacerola.html?correo=confirmado" }]);
  const tablas = env.MURO.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
  for (const t of tablas) assert.ok(!/cata|203\.0/.test(JSON.stringify(env.MURO.db.prepare(`SELECT * FROM ${t}`).all())));
  await pedir({ correo: "b@correo.cl", acepta: true });
  assert.equal((await pedir({ correo: "c@correo.cl", acepta: true })).cuerpo.error, "sin-cupo"); // confirmaciones del día
  // Lista llena (CA-09), Brevo caído
  assert.equal((await inscribir(entorno(), { correo: "a@b.cl", acepta: true }, { dia: DIA, buscar: falso({ inscritos: 200 }).buscar })).cuerpo.error, "sin-cupo");
  assert.equal((await inscribir(entorno(), { correo: "a@b.cl", acepta: true }, { dia: DIA, buscar: falso({ falla: "/lists" }).buscar })).estado, 503);
  assert.equal((await inscribir(entorno(), { correo: "a@b.cl", acepta: true }, { dia: DIA, buscar: falso({ falla: "/double" }).buscar })).estado, 503);
}

// El texto: la noticia del aviso primero, todo escapado, con baja
{
  const c = armarCorreo(diario, DIA);
  assert.equal(c.asunto, "¡Que se entere la gente! Titular 2");
  assert.ok(c.html.indexOf("Titular 2") < c.html.indexOf("Titular 1"));
  assert.ok(c.html.includes('href="{{ unsubscribe }}"') && c.html.includes("Entrada gratis (Turno)") && c.html.includes("Jueves"));
  assert.ok(c.html.includes("https://a.cl/1?a=1&amp;b=2"));
  const malo = armarCorreo({ fecha: DIA, noticias: [n(1, { titular: "<script>x</script> {{ contact.EMAIL }} {% if %}", enlace: "javascript:alert(1)" })] }, DIA);
  assert.ok(!malo.html.includes("<script") && !malo.html.includes("javascript:"));
  assert.equal(malo.html.match(/\{\{|\{%/g).length, 1); // solo la baja
  assert.ok(!/\{\{|\{%/.test(malo.asunto));
  assert.equal(armarCorreo(diario, "2026-12-25"), null);
}

// Mandar: uno al día aunque se repita (CA-10)
{
  const env = entorno();
  const f = falso();
  const r = await Promise.all([mandarCorreo(env, DIA, f.buscar), mandarCorreo(env, DIA, f.buscar)]);
  assert.deepEqual(r.sort(), ["enviado", "ya-salio"]);
  assert.equal(f.pedidos.filter((p) => p[1] === "/emailCampaigns/9/sendNow").length, 1);
  assert.deepEqual(f.pedidos.find((p) => p[1] === "/emailCampaigns")[2].recipients, { listIds: [4] });
  assert.equal(await mandarCorreo(entorno(), "2026-12-25", f.buscar), "sin-diario");
  assert.equal(await mandarCorreo(entorno(), DIA, falso({ inscritos: 0 }).buscar), "sin-inscritos");
  assert.equal(await mandarCorreo(entorno(), DIA, falso({ falla: "/emailCampaigns" }).buscar), "falla");
}
console.log("ok: todas las pruebas del correo pasan");
