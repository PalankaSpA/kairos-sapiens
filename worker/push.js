// Web Push sin librerías: cifra el mensaje para un navegador (RFC 8291, aes128gcm) y firma
// el envío (VAPID, RFC 8292). Solo usa WebCrypto, que ya viene en Workers y en Node.

const texto = new TextEncoder();
const CURVA = { name: "ECDH", namedCurve: "P-256" };
const FIRMA = { name: "ECDSA", namedCurve: "P-256" };
const REGISTRO = 4096;
const MAXIMO_MENSAJE = 3000; // Apple acepta hasta 4 KB ya cifrado

export function aB64(bytes) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function deB64(t) {
  return Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}
function unir(...partes) {
  const todo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) { todo.set(p, i); i += p.length; }
  return todo;
}

/** Par de claves del servidor, como JWK. La pública va al navegador. */
export async function crearClaves() {
  const par = await crypto.subtle.generateKey(FIRMA, true, ["sign", "verify"]);
  const { kty, crv, x, y, d } = await crypto.subtle.exportKey("jwk", par.privateKey);
  return { kty, crv, x, y, d };
}
export const clavePublica = (jwk) => aB64(unir(new Uint8Array([4]), deB64(jwk.x), deB64(jwk.y)));

async function derivar(secreto, salt, info, largo) {
  const clave = await crypto.subtle.importKey("raw", secreto, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, clave, largo * 8));
}

/** `fijos` (salt y par de claves) es solo para comparar con el ejemplo de la norma. */
export async function cifrar(mensaje, { p256dh, auth }, fijos = {}) {
  const claro = texto.encode(mensaje);
  if (claro.length > MAXIMO_MENSAJE) throw new Error("mensaje-muy-largo");
  const suya = deB64(p256dh);
  const par = fijos.par || (await crypto.subtle.generateKey(CURVA, true, ["deriveBits"]));
  const salt = fijos.salt || crypto.getRandomValues(new Uint8Array(16));
  const mia = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const publica = await crypto.subtle.importKey("raw", suya, CURVA, false, []);
  const comun = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: publica }, par.privateKey, 256));
  const ikm = await derivar(comun, deB64(auth), unir(texto.encode("WebPush: info\0"), suya, mia), 32);
  const llave = await derivar(ikm, salt, texto.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await derivar(ikm, salt, texto.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", llave, "AES-GCM", false, ["encrypt"]);
  // El 2 marca que es el último registro (y el único).
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, unir(claro, new Uint8Array([2]))));
  const largo = new Uint8Array(4);
  new DataView(largo.buffer).setUint32(0, REGISTRO);
  return unir(salt, largo, new Uint8Array([mia.length]), mia, cifrado);
}

/** Cabecera Authorization para un servicio de notificaciones. Dura 12 horas. */
export async function firmar(origen, jwk, sitio, ahora = Date.now()) {
  const parte = (o) => aB64(texto.encode(JSON.stringify(o)));
  const cuerpo = `${parte({ typ: "JWT", alg: "ES256" })}.${parte({ aud: origen, exp: Math.floor(ahora / 1000) + 12 * 3600, sub: sitio })}`;
  const clave = await crypto.subtle.importKey("jwk", { ...jwk, key_ops: ["sign"] }, FIRMA, false, ["sign"]);
  const firma = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, clave, texto.encode(cuerpo));
  return `vapid t=${cuerpo}.${aB64(firma)}, k=${clavePublica(jwk)}`;
}
