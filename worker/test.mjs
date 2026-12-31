// Pruebas del Worker sin Cloudflare: node worker/test.mjs
import assert from "node:assert/strict";
import worker, { validarPedido, reservarLlamada, hoyEnChile, validarEncuesta, crearRegalo } from "./index.js";
import { d1 } from "./d1-de-prueba.mjs";
import { FUENTES, listaParaElModelo, feedDePodcast, leerFeed, recolectar, revisarNoticia, citas, leerJson, armarBorrador, yaPublicadas, mismaNoticia, arreglarEnlace, prepararPublicacion, publicacionAutomatica, claveCorrecta, EDICIONES, edicionPorCron, edicionPorHora, unirEdicion, archivar, conservarArchivo, paginaDelIndice } from "./diario.js";

const kv = () => {
  const m = new Map();
  return { get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, v), m };
};
const env = (extra = {}) => ({
  ORIGENES_PERMITIDOS: "https://palankaspa.github.io",
  TOPE_DIARIO: "2",
  CONTADORES: kv(),
  MURO: d1(),
  AI: { run: async () => ({ choices: [{ message: { content: " hola humano " } }] }) },
  ...extra,
});
const pedir = (e, { origen = "https://palankaspa.github.io", cuerpo, metodo = "POST" } = {}) =>
  worker.fetch(
    new Request("https://kairos-proxy.example/", {
      method: metodo,
      headers: { Origin: origen, "Content-Type": "application/json" },
      body: metodo === "POST" ? JSON.stringify(cuerpo ?? { system: "s", messages: [{ role: "user", content: "hola" }] }) : undefined,
    }),
    e,
  );

// Validación
assert.equal(validarPedido({ system: "s", messages: [{ role: "assistant", content: "x" }] }), null);
assert.equal(validarPedido({ system: "", messages: [{ role: "user", content: "x" }] }), null);
assert.equal(validarPedido({ system: "s", messages: [{ role: "system", content: "x" }] }), null);
assert.equal(validarPedido({ system: "x".repeat(32001), messages: [{ role: "user", content: "x" }] }), null);
assert.equal(validarPedido({ system: "s", messages: Array(17).fill({ role: "user", content: "x" }) }), null);
assert.ok(validarPedido({ system: "s", messages: [{ role: "user", content: "x" }] }));

// Capturas: una por pedido, de la persona, JPEG adentro del pedido y de tamaño razonable
const foto = "data:image/jpeg;base64,/9j/4AAQ";
const conFoto = (imagen, role = "user") => ({ system: "s", messages: [{ role: "user", content: "hola" }, { role, content: "mira", imagen }] });
assert.deepEqual(validarPedido(conFoto(foto)).messages[1].content, [
  { type: "text", text: "mira" },
  { type: "image_url", image_url: { url: foto } },
]);
for (const mala of ["https://malo.example/a.jpg", "data:image/svg+xml;base64,AAAA", "data:image/jpeg;base64,<x>", "", null, 3, foto + "A".repeat(2_000_000)])
  assert.equal(validarPedido(conFoto(mala)), null);
assert.equal(validarPedido(conFoto(foto, "assistant")), null);
assert.equal(validarPedido({ system: "s", messages: [{ role: "user", content: "a", imagen: foto }, { role: "user", content: "b", imagen: foto }] }), null);

// Fecha de Chile
assert.equal(hoyEnChile(new Date("2026-12-20T02:00:00Z")), "2026-12-19");

// Origen
let r = await pedir(env(), { origen: "https://malo.example" });
assert.equal(r.status, 403);
r = await pedir(env(), { origen: "" });
assert.equal(r.status, 403);

// Preflight
r = await pedir(env(), { metodo: "OPTIONS" });
assert.equal(r.status, 204);
assert.equal(r.headers.get("Access-Control-Allow-Origin"), "https://palankaspa.github.io");

// Token especial colado: se corta
r = await pedir(env({ AI: { run: async () => ({ response: "Hola, humano.<|endoftext|>basura" }) } }));
assert.deepEqual(await r.json(), { text: "Hola, humano." });

// Respuesta normal
const e = env();
r = await pedir(e);
assert.equal(r.status, 200);
assert.deepEqual(await r.json(), { text: "hola humano" });

// Tope: 2 al día, la tercera se rechaza sin llamar al modelo
let llamadas = 0;
e.AI = { run: async () => (llamadas++, { response: "ok" }) };
r = await pedir(e);
assert.equal(r.status, 200);
r = await pedir(e);
assert.equal(r.status, 429);
assert.deepEqual(await r.json(), { error: "sin-cupo" });
assert.equal(llamadas, 1);

// Tope en 0 o sin definir: no deja pasar
assert.equal(await reservarLlamada({ TOPE_DIARIO: "0", MURO: d1() }), false);

// Si el modelo falla: 503 y nada más
r = await pedir(env({ AI: { run: async () => { throw new Error("x"); } } }));
assert.equal(r.status, 503);

// Pedido roto
r = await pedir(env(), { cuerpo: { system: "s", messages: "no" } });
assert.equal(r.status, 400);

// Encuesta
assert.equal(validarEncuesta({ gusta: "  ", noGusta: "", quisiera: null }), null);
assert.equal(validarEncuesta({ gusta: "x".repeat(900) }).gusta.length, 500);
{
  const puntos = [];
  const michi = kv();
  const e2 = env({ TOPE_REGALOS_DIARIO: "1", MICHI_CODIGOS: michi, ENCUESTA: { writeDataPoint: (d) => puntos.push(d) } });
  const enc = (cuerpo) => worker.fetch(new Request("https://kairos-proxy.example/encuesta", {
    method: "POST", headers: { Origin: "https://palankaspa.github.io", "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo) }), e2);
  r = await enc({ gusta: "que opina", estado: "cafe" });
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.match(j.codigo, /^MICHI-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/);
  assert.equal(michi.m.get(`codigo:${j.codigo}`), JSON.stringify({ creditos: 1 }));
  assert.deepEqual(puntos[0].blobs, ["que opina", "", "", "cafe", "", ""]);
  assert.ok(validarEncuesta({ volver: "si" }));
  assert.equal(validarEncuesta({ volver: "quizas" }), null);
  assert.equal(validarEncuesta({ futuro: ["presidente", "socializar", "otra"] }).futuro, "socializar,presidente");
  assert.equal(validarEncuesta({ futuro: "presidente" }), null);
  assert.equal(validarEncuesta({ futuro: ["nada"] }), null);
  // Tope de regalos: la segunda no trae código, pero se guarda igual
  r = await enc({ quisiera: "más modos" });
  assert.deepEqual(await r.json(), { ok: true, codigo: null });
  assert.equal(puntos.length, 2);
  // Vacía: 400 y sin regalo
  r = await enc({});
  assert.equal(r.status, 400);
  // La encuesta no gasta llamadas al modelo
  assert.equal(e2.CONTADORES.m.get(`llamadas:${hoyEnChile()}`), undefined);
}
assert.equal(await crearRegalo({ TOPE_REGALOS_DIARIO: "5", CONTADORES: kv() }), null);

// ---------- Diario ----------
{
  const rss = `<?xml version="1.0"?><rss><channel>
    <item><title><![CDATA[Aprueban ley de 40 horas &amp; más]]></title><link>https://medio.cl/a</link>
      <description><![CDATA[<p>El Senado aprobó la rebaja. “Es un avance”, dijo la ministra.</p>]]></description>
      <pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate></item>
    <item><title>Nota vieja</title><link>https://medio.cl/b</link><pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate></item>
    <item><title>Sin enlace seguro</title><link>http://medio.cl/c</link></item>
  </channel></rss>`;
  const notas = leerFeed(rss);
  assert.equal(notas.length, 2);
  assert.equal(notas[0].titulo, "Aprueban ley de 40 horas & más");
  assert.equal(notas[0].resumen, "El Senado aprobó la rebaja. “Es un avance”, dijo la ministra.");
  const atom = `<feed><entry><title>Video de hoy</title><link rel="alternate" href="https://www.youtube.com/watch?v=x&amp;t=1"/><published>2026-12-22T09:00:00Z</published></entry></feed>`;
  assert.equal(leerFeed(atom)[0].enlace, "https://www.youtube.com/watch?v=x&t=1");

  const ahora = new Date("2026-12-22T12:00:00Z");
  const fuentes = [{ medio: "Medio", url: "x", seccion: "chile" }, { medio: "Otro", url: "y", seccion: "mundo" }];
  const cand = await recolectar(ahora, fuentes, async (f) => f.url === "x" ? notas :
    [{ titulo: "Algo en el mundo - Diario Z", enlace: "https://z.cl/1", resumen: "", fecha: null, medio: "Diario Z" },
     { titulo: "Aprueban ley de 40 horas & más", enlace: "https://otro.cl/rep", resumen: "", fecha: null, medio: null }]);
  assert.deepEqual(cand.map((c) => [c.id, c.medio, c.titulo]), [[1, "Medio", "Aprueban ley de 40 horas & más"], [2, "Diario Z", "Algo en el mundo"]]);

  // Una de cada medio por vuelta y a lo más 4 por medio
  const muchas = (pre) => Array.from({ length: 6 }, (_, i) => ({ titulo: `${pre} nota ${i}`, enlace: `https://${pre}.cl/${i}`, resumen: "", fecha: null, medio: null }));
  const rr = await recolectar(ahora, [{ medio: "A", url: "a", seccion: "chile", independiente: true }, { medio: "B", url: "b", seccion: "mundo" }], async (f) => muchas(f.url));
  assert.deepEqual(rr.slice(0, 4).map((c) => c.medio), ["A", "B", "A", "B"]);
  assert.equal(rr.length, 8);
  const pipe = await recolectar(ahora, [{ medio: "Interferencia", url: "i", seccion: "chile" }], async () => [{ titulo: "Algo", enlace: "https://i.cl/1", resumen: "", fecha: null, medio: "Interferencia |" }]);
  assert.equal(pipe[0].medio, "Interferencia");
  const filtro = await recolectar(ahora, [{ medio: "32 Minutos", url: "y", seccion: "chile", soloTitulos: /^32 minutos/i }], async () => [
    { titulo: "El Panel Clandestino #4", enlace: "https://y/1", resumen: "", fecha: null },
    { titulo: "32 MINUTOS 2026 / Con alguien", enlace: "https://y/2", resumen: "", fecha: null },
  ]);
  assert.deepEqual(filtro.map((c) => c.enlace), ["https://y/2"]);
  assert.match(listaParaElModelo(rr.slice(0, 1)), /^\[1\] A, independiente \(chile\)/);
  assert.ok(FUENTES.filter((f) => f.independiente).length >= 15);
  assert.ok(FUENTES.every((f) => f.podcast || f.canal || /^https:\/\//.test(f.url)));

  // Ventana más larga para programas semanales
  const vieja = [{ titulo: "Capítulo semanal", enlace: "https://www.youtube.com/watch?v=1", resumen: "", fecha: "2026-12-18T12:00:00Z", medio: null }];
  assert.equal((await recolectar(ahora, [{ medio: "S", url: "s", seccion: "cultura", ventanaHoras: 192 }], async () => vieja)).length, 1);
  assert.equal((await recolectar(ahora, [{ medio: "S", url: "s", seccion: "cultura" }], async () => vieja)).length, 0);

  // Podcasts: feed por nombre exacto, guardado en KV
  {
    const kvp = kv();
    let busquedas = 0;
    const apple = async (url) => (busquedas++, { ok: true, json: async () => ({ results: [
      { collectionName: "32 Minutos Fans", feedUrl: "https://falso.cl/rss" },
      { collectionName: "32 MINUTOS", feedUrl: "https://anchor.fm/s/32/podcast/rss" } ] }) });
    assert.equal(await feedDePodcast("32 Minutos", { CONTADORES: kvp }, apple), "https://anchor.fm/s/32/podcast/rss");
    assert.equal(await feedDePodcast("32 Minutos", { CONTADORES: kvp }, apple), "https://anchor.fm/s/32/podcast/rss");
    assert.equal(busquedas, 1);
    assert.equal(await feedDePodcast("Expediente Mónica", { CONTADORES: kv() }, apple), null);
  }
  assert.match(listaParaElModelo([{ id: 1, medio: "P", independiente: true, formato: "podcast", seccion: "chile", titulo: "T", resumen: "" }]), /P, independiente, podcast/);

  const porId = new Map(cand.map((c) => [c.id, c]));
  const buena = { id: 1, seccion: "chile", titular: "Menos horas", que_paso: "El Senado aprobó la rebaja.", kairos_opina: "Dijo “Es un avance”. ¿Para quién?" };
  const ok = revisarNoticia(buena, porId);
  assert.equal(ok.enlace, "https://medio.cl/a");
  assert.equal(ok.medio, "Medio");
  // Cita inventada, id que no existe, enlace metido por el modelo: fuera
  assert.equal(revisarNoticia({ ...buena, kairos_opina: "Dijo \"vamos a ganar siempre\"." }, porId), null);
  assert.equal(revisarNoticia({ ...buena, id: 99 }, porId), null);
  assert.equal(revisarNoticia({ ...buena, que_paso: "Ver https://falso.cl" }, porId), null);
  assert.deepEqual(citas("a «hola mundo» y \"otra cosa\""), ["hola mundo", "otra cosa"]);
  assert.deepEqual(leerJson('```json\n{"noticias":[]}\n```'), { noticias: [] });

  // Borrador con 3 candidatas y respuesta del modelo
  const tres = [1, 2, 3].map((i) => ({ id: i, titulo: `T${i}`, resumen: `R${i}`, enlace: `https://m.cl/${i}`, medio: "M", seccion: "chile", fecha: null }));
  const b = await armarBorrador({}, "2026-12-22", ahora, {
    recolectar: async () => tres,
    pedir: async () => JSON.stringify({ noticias: [1, 2, 3, 3].map((id) => ({ id, seccion: "chile", titular: `Tit ${id}`, que_paso: `R${id}`, kairos_opina: "Opino." })) }),
  });
  assert.equal(b.estado, "listo");
  assert.equal(b.noticias.length, 3);
  const b2 = await armarBorrador({}, "2026-12-22", ahora, { recolectar: async () => tres, pedir: async () => null });
  assert.equal(b2.estado, "fallo-modelo");
  // A lo más una "conversacion" (r/chile) por diario
  const conReddit = [1, 2, 3, 4].map((i) => ({ ...tres[0], id: i, titulo: `T${i}`, resumen: `R${i}`, enlace: `https://m.cl/${i}`, formato: i > 2 ? "conversacion" : "nota" }));
  const b3 = await armarBorrador({}, "2026-12-22", ahora, {
    recolectar: async () => conReddit,
    pedir: async () => JSON.stringify({ noticias: [1, 2, 3, 4].map((id) => ({ id, seccion: "chile", titular: `Tit ${id}`, que_paso: `R${id}`, kairos_opina: "Opino." })) }),
  });
  assert.deepEqual(b3.noticias.map((n) => n.id), [1, 2, 3]);

  // La misma noticia por otro medio no se repite (24-12-2026: las bencinas salieron dos veces)
  const clinic = "ENAP anuncia fuerte alza en el precio de los combustibles: bencina de 97 subirá $33,5 por litro y la de 93 $7,1";
  const uchile = "ENAP: bencinas aumentarán hasta $33,5 por litro en vísperas de Navidad";
  const periodista = "Sin regalo navideño: ENAP anuncia nuevas alzas en precio de combustibles";
  const clausura = "Gobierno ordena clausurar Los Bronces tras nuevos incumplimientos de Anglo American";
  const paralizada = "Anglo American confirma que Los Bronces permanecerá paralizada por 15 días hábiles y CEO global deja Chile";
  assert.equal(mismaNoticia(clinic, uchile), true);
  assert.equal(mismaNoticia(clinic, periodista), true);
  assert.equal(mismaNoticia("Tribunal Ambiental decreta nuevas cautelares en Los Bronces y reconoce “inminencia de un perjuicio irreparable” en el río Mapocho", "Emergencia ambiental del Mapocho: Tribunal Ambiental refuerza medidas cautelares tras derrames de Anglo American"), true);
  assert.equal(mismaNoticia(clausura, paralizada), false); // mismo tema, hecho nuevo
  assert.equal(mismaNoticia("", ""), false);
  const titulos = [uchile, periodista, paralizada, "Alain Johannes lanza su disco debut en vinilo", "Júpiter y Venus se ven sin telescopio", "Ya salió anoche"];
  const deTitulos = titulos.map((titulo, i) => ({ id: i + 1, titulo, resumen: "", enlace: `https://m.cl/t${i + 1}`, medio: "M", seccion: "chile", fecha: null }));
  const elegirTodas = (vistas = {}) => async (_env, lista, nota) => {
    Object.assign(vistas, { ids: lista.map((c) => c.id), nota });
    return JSON.stringify({ noticias: lista.map((c) => ({ id: c.id, seccion: "chile", titular: `Tit ${c.id}`, que_paso: "Pasó.", kairos_opina: "Opino." })) });
  };
  const visto = {};
  const anteriores = [{ enlace: "https://otro.cl/1", tituloOriginal: clinic }, { enlace: "https://otro.cl/2", tituloOriginal: clausura }, { enlace: "https://m.cl/t6", tituloOriginal: "Otro título" }];
  const b4 = await armarBorrador({}, "2026-12-24", ahora, { recolectar: async () => deTitulos, pedir: elegirTodas(visto) }, "mediamanana", anteriores);
  assert.deepEqual(b4.noticias.map((n) => n.id), [3, 4, 5]);
  assert.ok(visto.nota.includes(clinic) && visto.nota.includes(clausura));
  // Mira las ediciones anteriores de hoy y las de ayer; no la propia ni las de más tarde
  const archivo = { CONTADORES: kv() };
  for (const clave of ["2026-12-22:noche", "2026-12-23:noche", "2026-12-24:madrugada", "2026-12-24:mediamanana", "2026-12-24:noche"]) {
    await archivo.CONTADORES.put(`diario:archivo:${clave}`, JSON.stringify({ noticias: [{ enlace: clave }] }));
  }
  assert.deepEqual((await yaPublicadas(archivo, "2026-12-24", "mediamanana")).map((n) => n.enlace), ["2026-12-23:noche", "2026-12-24:madrugada"]);
  // Anglo American cuenta como una palabra: dos hechos distintos de la mina no se juntan
  assert.equal(mismaNoticia("SMA solicita autorización judicial para renovar la paralización del proyecto Los Bronces de Anglo American", paralizada), false);
  // Titulares de medios muy distintos, pero Kairos las cuenta igual (26-12-2026: las bocatomas)
  const bocatomas = [["Gobierno reabre bocatomas del Mapocho pero mantiene restricción de venta de lechugas", "Reabren bocatomas del Mapocho pero las lechugas siguen prohibidas"], ["Algo de cultura", "Un disco"], ["Algo de ciencia", "Un eclipse"]];
  const bRepe = await armarBorrador({}, "2026-12-26", ahora, {
    recolectar: async () => bocatomas.map(([titulo], i) => ({ ...deTitulos[0], id: i + 1, titulo, enlace: `https://m.cl/b${i}` })),
    pedir: async () => JSON.stringify({ noticias: bocatomas.map(([, titular], i) => ({ id: i + 1, seccion: "chile", titular, que_paso: "Pasó.", kairos_opina: "Opino." })) }),
  }, "mediamanana", [{ enlace: "https://otro.cl/9", tituloOriginal: "Emergencia en Los Bronces: Gobierno confirma apertura de las bocatomas del río Mapocho", titular: "Abren las bocatomas del Mapocho, pero las lechugas siguen prohibidas" }], 1);
  assert.deepEqual(bRepe.noticias.map((n) => n.id), [2, 3]);
  // Segunda pasada del modelo (27-12-2026: las lechugas salieron en la noche y en la mañana)
  const lechugaMostrador = { enlace: "https://otro.cl/l", titular: "Levantan la veda de las lechugas, pero Los Bronces está lejos de reabrir", tituloOriginal: "Mapocho: Gobierno levanta restricción a lechugas y advierte que Los Bronces está lejos de reabrir" };
  const lechugaBio = "🔴 Gobierno levanta prohibición de venta de lechugas tras emergencia en Los Bronces";
  assert.equal(mismaNoticia(lechugaMostrador.tituloOriginal, lechugaBio), false); // por eso hace falta
  const conLechuga = [lechugaBio, "Un disco en vinilo", "Un eclipse", "Una feria", "Un puente"].map((titulo, i) => ({ ...deTitulos[0], id: i + 1, titulo, enlace: `https://m.cl/r${i}` }));
  const pasada = async (respuesta, { cupo = true, lista = conLechuga, minimo } = {}) => {
    const llamadas = [];
    const borr = await armarBorrador({}, "2026-12-27", ahora, {
      recolectar: async () => lista,
      pedir: elegirTodas(),
      reservar: async () => cupo,
      pedirRepetidas: async (_env, mensaje) => (llamadas.push(mensaje), typeof respuesta === "function" ? respuesta() : JSON.stringify({ repetidas: respuesta })),
    }, "madrugada", [lechugaMostrador], minimo);
    return { ids: borr.noticias.map((n) => n.id), sacadas: borr.sacadas, estado: borr.estado, llamadas };
  };
  const p1 = await pasada([{ nueva: "N1", igual_a: "P1" }]);
  assert.deepEqual(p1.ids, [2, 3, 4, 5]);
  assert.equal(p1.sacadas[0].igualA, lechugaMostrador.titular);
  assert.match(p1.llamadas[0], /P1 \| Levantan la veda[^]*N1 \| Tit 1 \| 🔴 Gobierno levanta/);
  // Entre dos nuevas queda la de más arriba, y no se sacan las dos
  assert.deepEqual((await pasada([{ nueva: "N3", igual_a: "N2" }, { nueva: "N2", igual_a: "N3" }])).ids, [1, 2, 4, 5]);
  // Marcas que no calzan, respuesta rota, modelo caído o sin cupo: no se saca nada
  const todasQuedan = [1, 2, 3, 4, 5];
  assert.deepEqual((await pasada([{ nueva: "N9", igual_a: "P1" }, { nueva: "N1", igual_a: "P7" }, { nueva: "N1", igual_a: "N1" }, null, {}])).ids, todasQuedan);
  assert.deepEqual((await pasada(() => "no sé")).ids, todasQuedan);
  assert.deepEqual((await pasada(() => { throw new Error("caído"); })).ids, todasQuedan);
  const sinCupo = await pasada([{ nueva: "N1", igual_a: "P1" }], { cupo: false });
  assert.deepEqual([sinCupo.ids, sinCupo.llamadas.length], [todasQuedan, 0]);
  // Aunque marque todas, la edición no baja del mínimo
  const todasMarcadas = await pasada([1, 2, 3, 4, 5].map((n) => ({ nueva: `N${n}`, igual_a: "P1" })));
  assert.deepEqual([todasMarcadas.ids, todasMarcadas.estado], [[3, 4, 5], "listo"]);
  // Dentro de una misma edición tampoco, aunque el modelo elija las dos
  const b5 = await armarBorrador({}, "2026-12-24", ahora, { recolectar: async () => [{ ...deTitulos[0], id: 9, titulo: clinic, enlace: "https://m.cl/t9" }, ...deTitulos.slice(0, 5)], pedir: elegirTodas() });
  assert.deepEqual(b5.noticias.map((n) => n.id), [9, 3, 4, 5]);

  // Un tema en curso ocupa a lo más 2 noticias por edición (24-12-2026: 4 de 8 del Mapocho)
  const delRio = ["Tribunal Ambiental ordena medidas por el Mapocho", "La SMA tardó 16 días en Los Bronces", "Eliminan lechugas regadas con el Mapocho", "Tregua navideña en Ucrania", "Trump firmará ley de chips"]
    .map((titulo, i) => ({ id: i + 1, titulo, resumen: "", enlace: `https://m.cl/r${i + 1}`, medio: "M", seccion: "chile", fecha: null }));
  const b6 = await armarBorrador({}, "2026-12-24", ahora, { recolectar: async () => delRio, pedir: elegirTodas() }, "noche", [], undefined, [/mapocho|los bronces/i]);
  assert.deepEqual(b6.noticias.map((n) => n.id), [1, 2, 4, 5]);

  // El enlace de Interferencia venía con la etiqueta <a> adentro
  const roto = "https://interferencia.cl/%3Ca%20href%3D%22/articulos/cortes-de-luz%22%3ECortes%20de%20luz%3C/a%3E";
  assert.equal(arreglarEnlace(roto), "https://interferencia.cl/articulos/cortes-de-luz");
  assert.equal(arreglarEnlace("https://www.latercera.com/a/b?x=%22c%22"), "https://www.latercera.com/a/b?x=%22c%22");
  assert.equal(leerFeed(`<rss><item><title>Hola</title><link>${roto}</link></item></rss>`)[0].enlace, "https://interferencia.cl/articulos/cortes-de-luz");

  // Publicar: solo ids del borrador; el enlace no se puede cambiar
  const pub = prepararPublicacion(b, [{ id: 2, opina: "Editado por Pau", enlace: "https://malo.cl" }, { id: 1 }]);
  assert.deepEqual(pub.noticias.map((n) => [n.id, n.opina, n.enlace]), [[2, "Editado por Pau", "https://m.cl/2"], [1, "Opino.", "https://m.cl/1"]]);
  assert.equal(prepararPublicacion(b, [{ id: 7 }]), null);
  const auto = publicacionAutomatica({ ...b, estado: "listo" });
  assert.equal(auto.noticias.length, b.noticias.length);
  assert.equal(auto.automatico, true);
  assert.equal(publicacionAutomatica({ ...b, estado: "fallo-modelo" }), null);
  assert.equal(publicacionAutomatica({ ...b, estado: "sin-noticias", noticias: [] }), null);
  assert.equal(prepararPublicacion(b, []), null);
  assert.equal(claveCorrecta("clave-larga-123", "clave-larga-123"), true);
  assert.equal(claveCorrecta("clave-larga-12", "clave-larga-123"), false);
  assert.equal(claveCorrecta("corta", "corta"), false);

  // Endpoints
  const ed = env({ DIARIO_CLAVE: "clave-larga-123" });
  ed.CONTADORES.delete = async (k) => void ed.CONTADORES.m.delete(k);
  const ir = (ruta, cuerpo, metodo = "POST") => worker.fetch(new Request(`https://kairos-proxy.example${ruta}`, {
    method: metodo, headers: { Origin: "https://palankaspa.github.io", "Content-Type": "application/json" },
    body: metodo === "POST" ? JSON.stringify(cuerpo) : undefined }), ed);
  assert.equal((await ir("/diario", null, "GET")).status, 404);
  assert.equal((await ir("/diario/admin", { clave: "mala", accion: "ver" })).status, 401);
  ed.CONTADORES.m.set(`diario:borrador:${hoyEnChile()}:madrugada`, JSON.stringify({ ...b, fecha: hoyEnChile() }));
  r = await ir("/diario/admin", { clave: "clave-larga-123", accion: "publicar", edicion: "madrugada", elegidas: [{ id: 3 }, { id: 1 }] });
  assert.equal(r.status, 200);
  r = await ir("/diario", null, "GET");
  const publicado = await r.json();
  assert.deepEqual(publicado.noticias.map((n) => n.id), [3, 1]);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), "https://palankaspa.github.io");
  assert.equal((await ir("/diario", null, "GET").then((x) => x)).status, 200);
  await ir("/diario/admin", { clave: "clave-larga-123", accion: "despublicar" });
  assert.equal((await ir("/diario", null, "GET")).status, 404);
  // Ediciones: cron → edición, la de media mañana crece, archivo
  assert.equal(edicionPorCron("0 13 * * *"), "mediamanana");
  assert.equal(edicionPorCron("0 23 * * *"), "noche");
  assert.equal(edicionPorCron("raro"), "madrugada");
  assert.equal(edicionPorHora(new Date("2026-12-23T10:00:00Z")), "madrugada");
  assert.equal(edicionPorHora(new Date("2026-12-23T14:00:00Z")), "mediamanana");
  assert.equal(edicionPorHora(new Date("2026-12-23T23:30:00Z")), "noche");
  for (const id of Object.keys(EDICIONES)) assert.ok(EDICIONES[id].nombre && EDICIONES[id].cron);
  const unida = unirEdicion({ fecha: "x", noticias: [{ enlace: "n1" }, { enlace: "a1" }] }, { noticias: [{ enlace: "a1" }, { enlace: "a2" }] });
  assert.deepEqual(unida.noticias.map((n) => [n.enlace, n.nueva]), [["n1", true], ["a1", true], ["a2", false]]);
  r = await ir("/diario/admin", { clave: "clave-larga-123", accion: "publicar", edicion: "madrugada", elegidas: [{ id: 3 }, { id: 1 }] });
  const indice = await (await ir("/diario/archivo", null, "GET")).json();
  assert.equal(indice.ediciones[0].clave, `${hoyEnChile()}:madrugada`);
  ed.CONTADORES.m.set(`diario:borrador:${hoyEnChile()}:mediamanana`, JSON.stringify({ ...b, fecha: hoyEnChile(), edicion: "mediamanana" }));
  r = await ir("/diario/admin", { clave: "clave-larga-123", accion: "publicar", edicion: "mediamanana", elegidas: [{ id: 2 }] });
  const crecida = (await r.json()).publicado;
  assert.equal(crecida.edicion, "mediamanana");
  assert.deepEqual(crecida.noticias.map((n) => [n.id, n.nueva]), [[2, true], [3, false], [1, false]]);
  const indice2 = await (await ir("/diario/archivo", null, "GET")).json();
  assert.deepEqual(indice2.ediciones.map((x) => x.edicion), ["mediamanana"]);
  assert.equal((await ir(`/diario?ed=${hoyEnChile()}:mediamanana`, null, "GET")).status, 200);
  assert.equal((await ir("/diario?ed=../malo", null, "GET")).status, 404);
  // El archivo no vence: lo nuevo se guarda sin plazo, lo viejo se renueva una vez
  {
    const m = new Map([["diario:archivo:2026-12-23:noche", "{}"], ["diario:archivo:indice", "[]"]]);
    const puestos = [];
    const viejo = { CONTADORES: {
      get: async (k) => m.get(k) ?? null,
      put: async (k, v, o) => { m.set(k, v); puestos.push([k, o]); },
      list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
    } };
    assert.equal(await conservarArchivo(viejo), 1);
    assert.deepEqual(puestos[0], ["diario:archivo:2026-12-23:noche", undefined]);
    assert.equal(await conservarArchivo(viejo), 0);
    puestos.length = 0;
    for (let i = 0; i < 400; i++) {
      const fecha = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
      await archivar(viejo, { fecha, edicion: "noche", noticias: [{ titular: "T" }] });
    }
    assert.ok(puestos.every(([, o]) => o === undefined));
    const p1 = await paginaDelIndice(viejo);
    const p2 = await paginaDelIndice(viejo, p1.ediciones.at(-1).clave);
    const p3 = await paginaDelIndice(viejo, p2.ediciones.at(-1).clave);
    assert.deepEqual([p1, p2, p3].map((p) => [p.ediciones.length, p.hayMas]), [[180, true], [180, true], [40, false]]);
    assert.equal(p3.ediciones.at(-1).clave, "2027-01-01:noche");
  }
  // El diario no gasta del tope de conversaciones
  assert.equal(ed.CONTADORES.m.get(`llamadas:${hoyEnChile()}`), undefined);
}

// ---------- Contadores ----------
{
  const puntos = [];
  const ec = env({ ENCUESTA: { writeDataPoint: (d) => puntos.push(d) } });
  const ir = (ruta, cuerpo) => worker.fetch(new Request(`https://kairos-proxy.example${ruta}`, {
    method: "POST", headers: { Origin: "https://palankaspa.github.io", "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) }), ec);
  let j = await (await ir("/contadores", { visita: true })).json();
  assert.equal(j.visitas, 1);
  j = await (await ir("/contadores", {})).json();
  assert.equal(j.visitas, 1);
  assert.deepEqual(j.votos, { gabinete: 0, renuncias: 0, otro: 0 });
  j = await (await ir("/contadores/voto", { opcion: "gabinete" })).json();
  assert.equal(j.votos.gabinete, 1);
  assert.equal((await ir("/contadores/voto", { opcion: "<script>" })).status, 400);
  await ir("/contadores/voto", { opcion: "otro", otro: "  días sin agua en Petorca  " });
  assert.equal((await ir("/contadores/fuente", { fuente: "  " })).status, 400);
  assert.equal((await ir("/contadores/fuente", { fuente: "  El Siglo   y Radio Bío Bío " })).status, 200);
  const sug = JSON.parse(ec.CONTADORES.m.get("contador:sugerencias"));
  assert.deepEqual(sug.map((x) => [x.tipo, x.texto]), [["fuente", "El Siglo y Radio Bío Bío"], ["contador", "días sin agua en Petorca"]]);
  assert.equal(puntos.length, 0);
  assert.equal(ec.CONTADORES.m.get(`llamadas:${hoyEnChile()}`), undefined);
}

// Sin console.log en el Worker
import { readFileSync } from "node:fs";
for (const archivo of ["./index.js", "./diario.js", "./contadores.js"]) {
  assert.ok(!/console\./.test(readFileSync(new URL(archivo, import.meta.url), "utf8")), archivo);
}

console.log("ok: todas las pruebas del Worker pasan");

// ---------- Tarrito y sin publicidad (worker/donar.js) ----------
{
  const { crearPago, contarPago, estadoDonaciones, montoValido } = await import("./donar.js");
  const kv = new Map();
  const envD = { CONTADORES: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v) }, DIARIO_CLAVE: "clave-larga-123", MURO: d1() };
  // Apagado sin token
  assert.equal((await crearPago(envD, { tipo: "tarrito", monto: 1000 }, "https://kairos.palanka.cl")).estado, 503);
  assert.deepEqual((await estadoDonaciones(envD, "2026-12-23")).tarrito, []);
  envD.MP_ACCESS_TOKEN = "tok";
  assert.equal(montoValido("tarrito", 300), false);
  assert.equal(montoValido("sin-publicidad", 1000), true);
  assert.equal(montoValido("tarrito", 500), true);
  assert.equal(montoValido("tarrito", 300), false);
  assert.equal((await crearPago(envD, { tipo: "tarrito", monto: 777 }, "s")).estado, 400);
  // La venta sin publicidad sigue apagada hasta SIN_PUBLICIDAD_ABIERTA
  assert.equal((await crearPago(envD, { tipo: "sin-publicidad", monto: 1000 }, "s")).estado, 503);
  let enviado, cabeceras, rutaMP;
  const fOrden = async (u, init) => { rutaMP = u; cabeceras = init.headers; enviado = JSON.parse(init.body); return new Response(JSON.stringify({ id: "ORD01ABC", checkout_url: "https://mp/pagar" })); };
  const r1 = await crearPago(envD, { tipo: "tarrito", monto: 3000 }, "https://kairos.palanka.cl", fOrden);
  assert.equal(r1.cuerpo.url, "https://mp/pagar");
  assert.ok(rutaMP.endsWith("/v1/orders"));
  assert.equal(cabeceras["X-Idempotency-Key"], enviado.external_reference);
  assert.equal(enviado.total_amount, "3000");
  // Lo que pide la referencia de Checkout Pro (API de Orders). Con otros valores rechaza la orden.
  assert.equal(enviado.processing_mode, "manual");
  assert.match(enviado.external_reference, /^kairos-tarrito-[A-Za-z0-9_-]{1,49}$/);
  assert.ok(enviado.items[0].external_code.length <= 30);
  assert.ok(!("currency" in enviado) && !("callback_url" in enviado.config.online));
  assert.ok(enviado.config.online.success_url.startsWith("https://kairos.palanka.cl/?pago=volvio&ref="));
  // Si la rechaza, se sabe por qué: el número y el código, nunca el texto de Mercado Pago
  const fMala = async () => new Response(JSON.stringify({ errors: [{ code: "property_value", message: "algo privado" }] }), { status: 400 });
  assert.deepEqual((await crearPago(envD, { tipo: "tarrito", monto: 500 }, "s", fMala)).cuerpo, { error: "mercado-pago-caido", motivo: "400 property_value" });
  const ref = enviado.external_reference;
  // Confirmar: cuenta una sola vez, exige referencia y orden pagada
  const { confirmarPago } = await import("./donar.js");
  const orden = (o) => async () => new Response(JSON.stringify({ id: "ORD01ABC", status: "processed", status_detail: "accredited", currency: "CLP", total_amount: "3000", total_paid_amount: "3000", external_reference: ref, payer: { email: "no@se.lee" }, ...o }));
  assert.equal((await confirmarPago(envD, "kairos-tarrito-otra", "2026-12-23", orden())).estado, 404);
  assert.equal((await confirmarPago(envD, ref, "2026-12-23", orden({ status: "action_required" }))).estado, 409);
  assert.equal((await confirmarPago(envD, ref, "2026-12-23", orden({ total_amount: "10", total_paid_amount: "10" }))).estado, 404);
  assert.equal((await confirmarPago(envD, ref, "2026-12-23", orden({ currency: "USD" }))).estado, 404);
  assert.equal((await confirmarPago(envD, ref, "2026-12-23", orden())).estado, 200);
  assert.equal((await contarPago(envD, "ORD01ABC", undefined, "2026-12-23", orden())).estado, 200);
  assert.equal((await estadoDonaciones(envD, "2026-12-30")).total, 3000);
  assert.equal((await contarPago(envD, "ORD02", undefined, "2026-12-23", orden({ external_reference: "churito:abc" }))).estado, 404);
  assert.ok(![...kv.values()].some((v) => String(v).includes("no@se.lee")));
  assert.equal((await contarPago(envD, "../x", undefined, "2026-12-23", orden())).estado, 400);
  // Lo donado libera llamadas para todos ese día, una sola vez por pago (Pau, 23-12-2026)
  const { llamadasLiberadas } = await import("./donar.js");
  const { leerCupo } = await import("./cupos.js");
  assert.equal(await leerCupo(envD, "extra", "2026-12-23"), llamadasLiberadas(3000));
  const { reservarLlamada: reservar, estadoCupo } = await import("./index.js");
  const envC = { ...envD, TOPE_DIARIO: "1" };
  const dia23 = new Date("2026-12-23T15:00:00Z");
  for (let i = 0; i < 1 + llamadasLiberadas(3000); i++) assert.equal(await reservar(envC, dia23), true);
  assert.equal(await reservar(envC, dia23), false);
  assert.deepEqual(await estadoCupo(envC, "2026-12-23"), { usadas: 1 + llamadasLiberadas(3000), total: 1 + llamadasLiberadas(3000), extra: llamadasLiberadas(3000) });
  assert.deepEqual(await estadoCupo(envC, "2026-12-24"), { usadas: 0, total: 1, extra: 0 });
  console.log("ok: tarrito");
}


// Estado de las fuentes: cuenta sin guardar titulares, y queda en KV.
{
  const { estadoFuentes, FUENTES } = await import("./diario.js");
  const kv = new Map();
  const envF = { CONTADORES: { get: async (k, t) => (kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => kv.set(k, v) } };
  const ahora = new Date("2026-12-23T12:00:00Z");
  let llamadas = 0;
  const bajar = async (f) => { llamadas++; return f.medio === "CNN Chile" ? [{ titulo: "a", fecha: "2026-12-23T10:00:00Z" }, { titulo: "b", fecha: "2026-12-10T10:00:00Z" }] : []; };
  const e = await estadoFuentes(envF, ahora, bajar);
  const cnn = e.fuentes.find((f) => f.medio === "CNN Chile");
  assert.deepEqual([cnn.notas, cnn.recientes], [2, 1]);
  assert.equal(e.fuentes.length, FUENTES.length);
  assert.ok(!JSON.stringify(e).includes('"a"'));
  await estadoFuentes(envF, ahora, bajar);
  assert.equal(llamadas, FUENTES.length);
  for (const m of ["ADN Radio", "Chilevisión Noticias", "CNN Chile", "Radio Bío Bío"]) assert.ok(FUENTES.some((f) => f.medio === m), m);
  console.log("ok: fuentes");
}
{
  const { enTandas } = await import("./diario.js");
  let activos = 0, maximo = 0;
  const r = await enTandas([1, 2, 3, 4, 5, 6, 7], 3, async (x) => { activos++; maximo = Math.max(maximo, activos); await new Promise((ok) => setTimeout(ok, 5)); activos--; return x * 2; });
  assert.deepEqual(r, [2, 4, 6, 8, 10, 12, 14]);
  assert.equal(maximo, 3);
  console.log("ok: tandas");
}
{
  // Especiales (Pau, 24-12-2026): se ponen al día en cada edición, solo con lo que traen las notas.
  const { ESPECIALES, vigente, revisarEspecial, unirEspecial, actualizarEspecial, listaEspeciales, leFalta } = await import("./especiales.js");
  const navidad = ESPECIALES.find((e) => e.slug === "navidad");
  const mapocho = ESPECIALES.find((e) => e.slug === "mapocho");
  assert.ok(vigente(navidad, "2026-12-24") && vigente(navidad, "2026-12-25") && !vigente(navidad, "2026-12-26"));
  assert.ok(vigente(mapocho, "2027-03-01"));
  const notas = [
    { id: 1, titulo: "SMA formula cargos contra Anglo American", resumen: "La SMA presentó 5 cargos por los vertidos al Mapocho.", medio: "CIPER", enlace: "https://ciper/1", fecha: "2026-12-24T10:00:00Z" },
    { id: 2, titulo: "Vecinos marchan por el Mapocho", resumen: "Cientos de personas marcharon en Providencia.", medio: "Radio UChile", enlace: "https://uchile/2", fecha: "2026-12-24T11:00:00Z" },
  ];
  const r = revisarEspecial({
    entradas: [
      { id: 1, texto: "La SMA presentó 5 cargos contra Anglo American por los vertidos." },
      { id: 1, texto: "Repetida de la misma nota." },
      { id: 2, texto: "Según Radio UChile, marcharon 40.000 personas." }, // cifra inventada
      { id: 9, texto: "Nota que no existe." },
      { id: 2, texto: 'El ministro dijo "todo bajo control".' }, // cita inventada
    ],
    kairos_opina: "Cinco cargos. El río igual no se puede defender solo.",
  }, notas);
  assert.equal(r.entradas.length, 1);
  assert.equal(r.entradas[0].enlace, "https://ciper/1");
  assert.equal(r.entradas[0].medio, "CIPER");
  assert.ok(r.opina);
  const ahora = new Date("2026-12-24T13:30:00Z");
  const u = unirEspecial({ entradas: [{ texto: "vieja", enlace: "https://ciper/1" }] }, r, ahora, "mediamanana", "2026-12-24");
  assert.equal(u.entradas.length, 1); // no repite el mismo enlace
  assert.equal(u.edicion, "2026-12-24:mediamanana");
  // Actualizar: baja feeds (falsos), pide al modelo (falso), guarda; la segunda vez en la misma edición no hace nada.
  const envE = { CONTADORES: kv() };
  let pedidos = 0;
  const bajar = async (f) => (f.medio === "CIPER" ? [{ titulo: notas[0].titulo, resumen: notas[0].resumen, enlace: notas[0].enlace, fecha: notas[0].fecha }, { titulo: "Otra cosa", resumen: "nada que ver", enlace: "https://x/3", fecha: notas[0].fecha }] : []);
  const pedirE = async (e, esp, estado, ns) => { pedidos++; assert.equal(ns.length, 1); return JSON.stringify({ entradas: [{ id: 1, texto: "La SMA presentó 5 cargos." }], kairos_opina: "Bien." }); };
  const est = await actualizarEspecial(envE, mapocho, "2026-12-24", ahora, { bajar, pedir: pedirE, edicion: "mediamanana" });
  assert.equal(est.entradas.length, 1);
  assert.equal(pedidos, 1);
  envE.CONTADORES.m.delete("especial:candado:mapocho");
  await actualizarEspecial(envE, mapocho, "2026-12-24", ahora, { bajar, pedir: pedirE, edicion: "mediamanana" });
  assert.equal(pedidos, 1);
  assert.ok(!leFalta(est, "2026-12-24", ahora));
  const lista = await listaEspeciales(envE, "2026-12-24");
  assert.ok(lista.some((e) => e.slug === "navidad") && !lista.some((e) => e.slug === "ano-nuevo"));
  assert.equal(lista.find((e) => e.slug === "mapocho").pagina, "mapocho.html");
  assert.equal(lista.find((e) => e.slug === "navidad").pagina, "especial.html?e=navidad");
  // La cronología de un caso largo no bota lo antiguo.
  const muchas = Array.from({ length: 200 }, (_, i) => ({ texto: "e" + i, enlace: "https://m.cl/" + i }));
  assert.equal(unirEspecial({ entradas: muchas }, r, ahora, "noche", "2026-12-24").entradas.length, 201);
  // Un mini especial suma solo las notas que tratan del tema; si el filtro falla, siguen todas.
  const nuevo = ESPECIALES.find((e) => e.slug === "ano-nuevo");
  assert.ok(!nuevo.claves.test("Bridgerton regresa en 2027") && nuevo.claves.test("Qué cambia desde el 1 de enero"));
  const hoy = new Date("2026-12-27T13:30:00Z");
  const bajarN = async (f) => (f.medio === "CIPER" ? ["Fuegos artificiales en Valparaíso", "Récord de ventas a fin de año"].map((titulo, i) => ({ titulo, resumen: "x", enlace: "https://ciper/n" + i, fecha: "2026-12-27T10:00:00Z" })) : []);
  for (const [calzan, cuantas] of [[async (e, tema, ns) => ns.slice(0, 1), 1], [async () => null, 2], [async () => [], 0]]) {
    let llegaron = 0;
    await actualizarEspecial({ CONTADORES: kv() }, nuevo, "2026-12-27", hoy, { bajar: bajarN, calzan, pedir: async (e, esp, est2, ns) => { llegaron = ns.length; return "{}"; } });
    assert.equal(llegaron, cuantas);
  }
  // Las que se colaron antes se sacan al leer.
  const { leerEspecial } = await import("./especiales.js");
  const envN = { CONTADORES: kv() };
  await envN.CONTADORES.put("especial:ano-nuevo", JSON.stringify({ entradas: [{ enlace: "https://x.cl/bridgerton-regresa-en-2027/" }, { enlace: "https://x.cl/fuegos/" }] }));
  assert.deepEqual((await leerEspecial(envN, "ano-nuevo")).entradas.map((e) => e.enlace), ["https://x.cl/fuegos/"]);
  console.log("ok: especiales");
}
{
  const { mezclarConfig, ESPECIALES, guardarTema, especialesConfig, listaEspeciales } = await import("./especiales.js");
  const envT = { CONTADORES: kv() };
  assert.equal((await guardarTema(envT, { slug: "Mal Slug", estado: "activo" })).error, "slug-invalido");
  assert.equal((await guardarTema(envT, { slug: "futbol", estado: "activo", titulo: "Fútbol" })).error, "faltan-datos");
  assert.ok((await guardarTema(envT, { slug: "futbol", estado: "activo", titulo: "Fútbol", tema: "El fútbol chileno", palabras: "colo colo, la roja, (raro)" })).ok);
  assert.ok((await guardarTema(envT, { slug: "gatos", estado: "pausado", palabras: "" })).ok);
  const conf = await especialesConfig(envT);
  const futbol = conf.find((e) => e.slug === "futbol");
  assert.ok(futbol.activo && futbol.claves.test("Gol de Colo Colo") && futbol.claves.test("algo (raro)") && !futbol.claves.test("raro"));
  const gatos = conf.find((e) => e.slug === "gatos");
  assert.ok(!gatos.activo && gatos.claves.test("un gato en el techo")); // pausado, pero conserva sus palabras de fábrica
  const lista = await listaEspeciales(envT, "2026-12-24", true);
  assert.ok(lista.some((e) => e.slug === "futbol") && !lista.some((e) => e.slug === "gatos")); // pausado y sin noticias no se muestra
  assert.ok(mezclarConfig(ESPECIALES, []).find((e) => e.slug === "mapocho").activo);
  console.log("ok: temas");
}

// ---------- El banner de auspicios (js/auspicio.js) ----------
{
  const { readFileSync, existsSync } = await import("node:fs");
  const modulo = { exports: {} };
  new Function("module", readFileSync(new URL("../js/auspicio.js", import.meta.url), "utf8"))(modulo);
  const { elegirAuspicio, AUSPICIOS, DE_LA_CASA } = modulo.exports;
  const marca = { desde: "2027-01-04", hasta: "2027-01-05", marca: "X" };
  // El día es el de Chile: a las 02:00 UTC del 4 todavía es 3 allá.
  assert.equal(elegirAuspicio(new Date("2027-01-04T02:00:00Z"), [marca]).pagado, false);
  assert.equal(elegirAuspicio(new Date("2027-01-04T12:00:00Z"), [marca]).marca, "X");
  assert.equal(elegirAuspicio(new Date("2027-01-06T02:00:00Z"), [marca]).pagado, true);
  assert.equal(elegirAuspicio(new Date("2027-01-06T12:00:00Z"), [marca]).pagado, false);
  for (const a of [...AUSPICIOS, ...DE_LA_CASA]) {
    assert.ok(a.texto.length <= 60 && a.boton.length <= 12, a.marca); // que quepa en el celular
    assert.ok(a.marca && a.texto && a.boton && a.url.startsWith("https://"));
    assert.ok(existsSync(new URL(`../${a.imagen}`, import.meta.url)), a.imagen); // sin imágenes de terceros
  }
  console.log("ok: auspicios");
}
{
  const { leerFeed } = await import("./diario.js");
  const xml = `<rss><channel><item><title>Antes de la crisis</title><link>https://interferencia.cl/&lt;a href=&quot;/articulos/antes-de-la-crisis&quot;&gt;Antes&lt;/a&gt;</link></item><item><title>Doble</title><link>https://interferencia.cl/&amp;lt;a href=&amp;quot;/articulos/doble&amp;quot;&amp;gt;x&amp;lt;/a&amp;gt;</link></item><item><title>Normal</title><link>https://reportea.cl/2026/12/24/nota/</link></item></channel></rss>`;
  const n = leerFeed(xml);
  assert.deepEqual(n.map((x) => x.enlace), ["https://interferencia.cl/articulos/antes-de-la-crisis", "https://interferencia.cl/articulos/doble", "https://reportea.cl/2026/12/24/nota/"]);
  assert.equal(arreglarEnlace("https://interferencia.cl/%3Ca%20href%3D%22/articulos/antes%22%3EAntes%3C/a%3E"), "https://interferencia.cl/articulos/antes");
  assert.equal(arreglarEnlace("https://reportea.cl/a/"), "https://reportea.cl/a/");
  console.log("ok: enlaces");
}
{
  const { feedDeCanal } = await import("./diario.js");
  const html = '<link rel="canonical" href="https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv">';
  assert.equal(await feedDeCanal("x", null, async () => ({ ok: true, text: async () => html })), "https://www.youtube.com/feeds/videos.xml?channel_id=UCabcdefghijklmnopqrstuv");
  assert.equal(await feedDeCanal("x", null, async () => ({ ok: true, text: async () => "nada" })), null);
  console.log("ok: canales");
}

// Opiniones que no terminan todas en pregunta
{
  const { variarCierres } = await import("./diario.js");
  const larga = "La feria sabe más de precios que cualquier informe, y lo sabe desde las seis de la mañana, con frío y sin gráfico.";
  const salida = variarCierres(Array(4).fill(0).map((_, i) => ({ id: i, opina: larga + " ¿Quién le pregunta?" })));
  assert.deepEqual(salida.map((n) => n.opina.endsWith("?")), [true, false, false, true]);
  assert.equal(salida[1].opina, larga);
  // Si quedaría muy corta, no se toca.
  assert.equal(variarCierres([{ opina: larga + " ¿Sí?" }, { opina: "Ya. ¿Y ahora?" }])[1].opina, "Ya. ¿Y ahora?");
  console.log("ok: cierres");
}
// Un tema en curso no se come la edición que crece: cuenta lo que ya trae la madrugada
{
  const ahora = new Date("2026-12-26T13:00:00Z");
  const notas = ["Mapocho: vecinos piden agua", "Mapocho: marcha en Providencia", "Concierto gratis en el parque", "Suben los arriendos en Santiago"].map((titulo, i) => ({ id: i + 1, titulo, resumen: titulo, enlace: "https://m.cl/" + i, medio: "CIPER", fecha: "2026-12-26T10:00:00Z" }));
  const antes = ["Mapocho: habla la SMA", "Mapocho: reabren bocatomas"].map((t, i) => ({ titular: t, tituloOriginal: t, quePaso: t, enlace: "https://m.cl/a" + i, de: "2026-12-26:madrugada" }));
  const pedirTodas = async (e, cs) => JSON.stringify({ noticias: cs.map((c) => ({ id: c.id, seccion: "chile", titular: c.titulo, que_paso: `Según CIPER, ${c.titulo}.`, kairos_opina: "Una idea que se sostiene sola." })) });
  const b = await armarBorrador({}, "2026-12-26", ahora, { recolectar: async () => notas, pedir: pedirTodas }, "mediamanana", antes, undefined, [/mapocho/i]);
  assert.equal(b.noticias.filter((n) => /mapocho/i.test(n.titular)).length, 1);
  assert.equal(b.noticias.length, 3);
  console.log("ok: tema en la edición que crece");
}
