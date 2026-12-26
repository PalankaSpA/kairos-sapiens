// Copia el Diario y la línea de tiempo a una carpeta: node scripts/respaldo.mjs <carpeta>
// Lo corre .github/workflows/respaldo.yml una vez por semana y lo guarda en la rama `archivo`.
// Solo baja lo que ya es público.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const PROXY = "https://kairos-proxy.rojasgpaulina.workers.dev/";
const carpeta = process.argv[2];
if (!carpeta) throw new Error("Falta la carpeta");

async function traer(ruta) {
  const r = await fetch(PROXY + ruta, { headers: { Origin: "https://kairos.palanka.cl" } });
  if (!r.ok) throw new Error(`${ruta}: ${r.status}`);
  return r.json();
}
const guardar = (archivo, datos) => writeFileSync(archivo, JSON.stringify(datos, null, 1) + "\n");

let nuevas = 0;
let antes = "";
const HOY = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
for (;;) {
  const { ediciones, hayMas } = await traer("diario/archivo" + (antes ? `?antes=${encodeURIComponent(antes)}` : ""));
  for (const { clave } of ediciones) {
    if (!/^\d{4}-\d{2}-\d{2}:[a-z]+$/.test(clave)) continue;
    const [dia, edicion] = clave.split(":");
    const donde = `${carpeta}/diario/${dia.slice(0, 4)}`;
    const archivo = `${donde}/${dia}-${edicion}.json`;
    // Las de los últimos 10 días se copian de nuevo, por si Pau las corrigió.
    if (existsSync(archivo) && Date.parse(HOY) - Date.parse(dia) > 10 * 86400000) continue;
    mkdirSync(donde, { recursive: true });
    guardar(archivo, await traer(`diario?ed=${encodeURIComponent(clave)}`));
    nuevas++;
  }
  if (!hayMas || !ediciones.length) break;
  antes = ediciones.at(-1).clave;
}
const { hechos } = await traer("linea?todo=1");
if (!hechos?.length) throw new Error("La línea llegó vacía: no se toca la copia anterior");
guardar(`${carpeta}/linea-de-tiempo.json`, hechos);
// Las líneas del pasado que Pau aprobó
const { lineas } = await traer("linea/pasado");
const pasado = [];
for (const { id } of lineas) pasado.push((await traer(`linea/pasado?id=${encodeURIComponent(id)}`)).linea);
if (pasado.length) guardar(`${carpeta}/pasado.json`, pasado);
process.stdout.write(`${nuevas} ediciones copiadas, ${hechos.length} hechos, ${pasado.length} líneas del pasado\n`);
