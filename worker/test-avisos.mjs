// Pruebas de la cacerola sin Cloudflare: node worker/test-avisos.mjs (Node 22.5 o posterior)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "./index.js";
import { armarAviso, CRONS_AVISO, direccionValida, mandarAvisos } from "./avisos.js";
import { aB64, cifrar, clavePublica, crearClaves, deB64, firmar } from "./push.js";
import { EDICIONES, armarBorrador, prepararPublicacion, revisarAviso, unirEdicion } from "./diario.js";
import { d1 } from "./d1-de-prueba.mjs";

const ORIGEN = "https://kairos.palanka.cl";
const DIA = "2026-12-23";
const OCHO = new Date("2026-12-23T11:00:00Z"); // 8:00 en Chile, horario de verano

// Cifrado: el ejemplo del apéndice A de la RFC 8291, byte por byte
const NAVEGADOR = { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" };
{
  const pub = deB64("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
  const jwk = { kty: "EC", crv: "P-256", x: aB64(pub.slice(1, 33)), y: aB64(pub.slice(33)) };
  const curva = { name: "ECDH", namedCurve: "P-256" };
  const par = {
    publicKey: await crypto.subtle.importKey("jwk", jwk, curva, true, []),
    privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" }, curva, true, ["deriveBits"]),
  };
  const r = await cifrar("When I grow up, I want to be a watermelon", NAVEGADOR, { par, salt: deB64("DGv6ra1nlYgDCS1FRnbzlw") });
  assert.equal(aB64(r), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
}
// Firma: se verifica con la clave pública
{
  const jwk = await crearClaves();
  const [, t, k] = /^vapid t=([^,]+), k=(.+)$/.exec(await firmar("https://fcm.googleapis.com", jwk, ORIGEN));
  assert.equal(k, clavePublica(jwk));
  const [c, p, f] = t.split(".");
  const clave = await crypto.subtle.importKey("raw", deB64(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, clave, deB64(f), new TextEncoder().encode(`${c}.${p}`)));
  assert.equal(JSON.parse(new TextDecoder().decode(deB64(p))).aud, "https://fcm.googleapis.com");
}

// Direcciones: solo servicios de notificaciones de verdad
for (const d of ["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-by3p.notify.windows.com/w/?token=x"])
  assert.ok(direccionValida(d), d);
for (const d of ["http://fcm.googleapis.com/x", "https://malo.cl/x", "https://fcm.googleapis.com.malo.cl/x", "https://fcm.googleapis.com@malo.cl/x", "https://fcm.googleapis.com:8443/x", "https://malopush.apple.com/x", null, "x"])
  assert.ok(!direccionValida(d), String(d));

const noticias = [
  { id: 1, titular: "Anglo no avisó la falla", quePaso: "x", opina: "y", medio: "CIPER", enlace: "https://a/1" },
  { id: 2, titular: "Función gratis", quePaso: "x", opina: "y", medio: "Turno", enlace: "https://a/2" },
];
const publicado = { fecha: DIA, edicion: "madrugada", noticias, aviso: { id: 1, enlace: "https://a/1", sobrio: false, frase: "Tampoco avisaron", datoId: 2, dato: "Rebelión Interior se exhibe gratis", datoMedio: "Turno" } };
const kv = (diario) => ({ get: async (k) => (k === "diario:publicado" && diario ? JSON.stringify(diario) : null), put: async () => {} });
const entorno = (extra = {}) => ({ ORIGENES_PERMITIDOS: ORIGEN, TOPE_AVISOS: "100", MURO: d1(), CONTADORES: kv(publicado), ...extra });
const pedir = async (env, ruta, cuerpo) => {
  const r = await worker.fetch(new Request(`https://w.example${ruta}`, { method: cuerpo ? "POST" : "GET", headers: { Origin: ORIGEN, "CF-Connecting-IP": "203.0.113.7" }, body: cuerpo && JSON.stringify(cuerpo) }), env);
  return { s: r.status, ...(await r.json()) };
};
const tel = (n) => ({ direccion: `https://fcm.googleapis.com/fcm/send/${n}`, ...NAVEGADOR });
const filas = (env) => env.MURO.db.prepare("SELECT * FROM avisos").all();

// El texto
{
  const a = armarAviso(publicado, DIA);
  assert.equal(a.titulo, "¡Que se entere la gente!");
  assert.equal(a.cuerpo, "Anglo no avisó la falla (CIPER). Tampoco avisaron.\nDato útil: Rebelión Interior se exhibe gratis (Turno).");
  // Sin aviso del modelo: la primera noticia, sin dato (CA-06)
  assert.equal(armarAviso({ fecha: DIA, noticias }, DIA).cuerpo, "Anglo no avisó la falla (CIPER).");
  assert.equal(armarAviso({ ...publicado, aviso: { ...publicado.aviso, sobrio: true } }, DIA).titulo, "Para que lo sepas");
  assert.equal(armarAviso(publicado, "2026-12-24"), null);
}

// Activar y apagar (CA-05)
{
  const env = entorno();
  const e = await pedir(env, "/avisos");
  assert.deepEqual([e.s, e.abierto, deB64(e.clave).length], [200, false, 65]);
  assert.equal((await pedir(env, "/avisos")).clave, e.clave); // la clave no cambia
  assert.equal((await pedir({ ...env, AVISOS_ABIERTOS: "1" }, "/avisos")).abierto, true);
  assert.equal((await pedir(env, "/avisos", tel(1))).activada, true);
  assert.equal((await pedir(env, "/avisos", tel(1))).activada, true);
  assert.equal(filas(env).length, 1);
  assert.deepEqual(Object.keys(filas(env)[0]).sort(), ["activado", "auth", "direccion", "id", "p256dh", "ultimo"]);
  assert.ok(!JSON.stringify(filas(env)).includes("203.0.113.7"));
  assert.equal((await pedir(env, "/avisos", { ...tel(2), direccion: "https://malo.cl/x" })).s, 400);
  assert.equal((await pedir(env, "/avisos", { ...tel(2), auth: "corta" })).s, 400);
  assert.equal((await pedir(env, "/avisos/borrar", tel(1))).activada, false);
  assert.equal(filas(env).length, 0);
  const lleno = entorno({ TOPE_AVISOS: "1" });
  await pedir(lleno, "/avisos", tel(1));
  assert.equal((await pedir(lleno, "/avisos", tel(2))).error, "sin-cupo");
  assert.equal((await pedir(lleno, "/avisos", tel(1))).activada, true);
  assert.equal((await pedir(entorno({ MURO_LIMITE: { limit: async () => ({ success: false }) } }), "/avisos", tel(1))).s, 429);
}

// Mandar
{
  const env = entorno();
  for (let i = 0; i < 95; i++) await pedir(env, "/avisos", tel(i));
  const enviados = [];
  const buscar = async (url, o) => {
    enviados.push(url);
    assert.ok(o.body.length < 4096 && o.headers.TTL && o.headers.Authorization.startsWith("vapid "));
    return new Response(null, { status: url.endsWith("/3") ? 410 : url.endsWith("/4") ? 500 : 201 });
  };
  // Otra hora, o sin diario de hoy: nada (CA-02, CA-03)
  assert.equal((await mandarAvisos(env, DIA, new Date("2026-12-23T12:00:00Z"), buscar)).ok, 0);
  assert.equal((await mandarAvisos({ ...env, CONTADORES: kv(null) }, DIA, OCHO, buscar)).ok, 0);
  assert.equal((await mandarAvisos({ ...env, CONTADORES: kv({ ...publicado, fecha: "2026-12-22" }) }, DIA, OCHO, buscar)).ok, 0);
  assert.equal(enviados.length, 0);
  // Dos ejecuciones a la vez: uno por teléfono (CA-04). La que ya no existe se borra (CA-05)
  const [a, b] = await Promise.all([mandarAvisos(env, DIA, OCHO, buscar), mandarAvisos(env, DIA, OCHO, buscar)]);
  assert.deepEqual([a.ok + b.ok, a.borradas + b.borradas, a.fallas + b.fallas], [93, 1, 1]);
  assert.equal(new Set(enviados).size, 95);
  assert.equal(enviados.length, 95);
  assert.equal(filas(env).length, 94);
  // Invierno: las 8:00 son las 12:00 UTC, y solo uno de los dos crons manda
  const invierno = { ...env, CONTADORES: kv({ ...publicado, fecha: "2027-07-01" }) };
  assert.equal((await mandarAvisos(invierno, "2027-07-01", new Date("2027-07-01T11:00:00Z"), buscar)).ok, 0);
  assert.equal((await mandarAvisos(invierno, "2027-07-01", new Date("2027-07-01T12:00:00Z"), buscar)).ok, 93);
}

// Los crons de la cacerola están en wrangler y no arman ningún diario
{
  const wrangler = readFileSync(new URL("./wrangler.jsonc", import.meta.url), "utf8");
  for (const c of CRONS_AVISO) {
    assert.ok(wrangler.includes(`"${c}"`));
    assert.ok(!Object.values(EDICIONES).some((e) => e.cron === c));
    let modelo = 0;
    const tareas = [];
    await worker.scheduled({ cron: c, scheduledTime: Date.parse("2026-12-23T11:00:00Z") }, entorno({ AI: { run: async () => void modelo++ } }), { waitUntil: (p) => tareas.push(p) });
    await Promise.all(tareas);
    assert.deepEqual([tareas.length, modelo], [2, 0]);
  }
}

// Lo que escribe el modelo se revisa contra la fuente (CA-06)
{
  const fuentes = [1, 2, 3].map((i) => ({ id: i, titulo: `T${i}`, resumen: i === 2 ? "Entrada gratis hasta el 30 de enero" : "R", enlace: `https://a/${i}`, medio: `M${i}`, seccion: "chile", formato: i === 3 ? "conversacion" : "nota" }));
  const porId = new Map(fuentes.map((f) => [f.id, f]));
  const lista = fuentes.map((f) => ({ id: f.id, titular: f.titulo, quePaso: "q", opina: "o", medio: f.medio, enlace: f.enlace }));
  const base = { id: 1, frase: "Qué cosa", dato_id: 2, dato: "Entrada gratis hasta el 30 de enero" };
  assert.deepEqual(revisarAviso(base, lista, porId), { id: 1, enlace: "https://a/1", sobrio: false, frase: "Qué cosa", datoId: 2, dato: base.dato, datoMedio: "M2" });
  assert.equal(revisarAviso({ ...base, dato: "Entrada gratis hasta el 31 de enero" }, lista, porId).dato, undefined);
  assert.equal(revisarAviso({ ...base, frase: "Son 40 personas" }, lista, porId).frase, undefined);
  assert.equal(revisarAviso({ ...base, frase: "Dijo «nunca más»" }, lista, porId).frase, undefined);
  assert.equal(revisarAviso({ ...base, id: 3 }, lista, porId), null); // Reddit no es noticia
  assert.equal(revisarAviso({ ...base, id: 9 }, lista, porId), null);
  assert.equal(revisarAviso(undefined, lista, porId), null);

  let pedido = "";
  const deps = { recolectar: async () => fuentes, pedir: async (_e, _c, nota) => ((pedido = nota), JSON.stringify({ noticias: [1, 2, 3].map((id) => ({ id, titular: `Tit ${id}`, que_paso: "R", kairos_opina: "O." })), aviso: base })) };
  const b = await armarBorrador({}, DIA, OCHO, deps);
  assert.ok(pedido.includes("aviso de la mañana"));
  assert.equal(b.aviso.dato, base.dato);
  assert.equal((await armarBorrador({}, DIA, OCHO, deps, "noche")).aviso, undefined);
  assert.ok(!pedido.includes("aviso de la mañana"));
  // Si Pau saca o corrige una noticia, el aviso la sigue
  assert.equal(prepararPublicacion(b, [{ id: 1 }, { id: 2 }]).aviso.dato, base.dato);
  assert.equal(prepararPublicacion(b, [{ id: 1 }]).aviso.dato, undefined);
  assert.equal(prepararPublicacion(b, [{ id: 2 }]).aviso, undefined);
  assert.equal(prepararPublicacion(b, [{ id: 1, opina: "Corregido" }, { id: 2 }]).aviso.frase, undefined);
  assert.ok(unirEdicion({ noticias: [] }, prepararPublicacion(b, [{ id: 1 }])).aviso === undefined);
}

// Probar: solo a quien lo pide y ya la activó
{
  const env = entorno();
  assert.equal((await pedir(env, "/avisos/probar", tel(1))).s, 404);
  assert.equal((await pedir(env, "/avisos/otra", tel(1))).s, 404);
}
console.log("ok: todas las pruebas de la cacerola pasan");
