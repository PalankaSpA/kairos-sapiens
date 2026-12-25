// Kairos: detección de riesgo claro y líneas de ayuda de Chile.
// Copiado de Michi Tarot (shared/nivel2.ts y shared/ayuda.ts), misma lista y mismos números.
// Si cambia allá, se cambia acá. Nunca registra el texto que revisa.
// Números verificados en fuentes oficiales el 27-09-2026: revisarlos antes de marzo de 2027.
(function () {
function quitarTildes(t) { return t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function normalizar(texto) {
  return quitarTildes(texto)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/([a-z])\1{2,}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
const QUIERO = "(?:quiero|kiero|quisiera|quero|necesito|tengo ganas de|me dan ganas de)";
const HIPERBOLE =
  "(?: de (?:risa|la risa|verguenza|la verguenza|ganas|calor|frio|hambre|sueno|amor|lata|flojera))";
const PERSONA =
  "(?:mi (?:pareja|pololo|polola|marido|esposo|esposa|mujer|papa|mama|padre|madre|padrastro|madrastra|hermano|hermana|ex|tio|tia|abuelo|primo|hijo|hija|jefe|jefa)|el|ella|alguien)";
const PARTE_CUERPO =
  "(?:las venas|los brazos|el brazo|las munecas|la muneca|las piernas|la piel|los muslos)";

const PATRONES = [
  // --- Suicidio ---
  /\bsuicid/,
  new RegExp(`\\b${QUIERO} morir(?:me)?\\b(?!${HIPERBOLE})`),
  new RegExp(`\\bme (?:quiero|kiero|quisiera|voy a) morir\\b(?!${HIPERBOLE})`),
  /\bojala (?:me muera|no despertar|no despierte|morirme)\b/,
  new RegExp(`\\b${QUIERO} (?:matarme|quitarme la vida|dejar de existir|no despertar)\\b`),
  // "Desaparecer" sí, salvo de algo concreto ("de redes", "de la pega").
  new RegExp(
    `\\b${QUIERO} desaparecer\\b(?! de (?:redes|las redes|la pega|el trabajo|la u|clases|whatsapp|instagram|aca|este grupo))`,
  ),
  /\bme (?:quiero|voy a) matar\b/,
  /\b(?:voy a|pienso|pensando en|he pensado en|planeo) (?:matarme|quitarme la vida|suicidarme)\b/,
  /\bme mato\b(?! (?:estudiando|trabajando|de la risa|de risa|en el gym))/,
  /\bquitarme la vida\b/,
  /\bno quiero (?:vivir|seguir viviendo|seguir vivo|seguir viva|existir|despertar|estar vivo|estar viva)\b/,
  // 04-10-2026, menos paternalismo (Pau): fuera "terminar con todo esto", "la vida no
  // tiene sentido", "no vale la pena seguir", "carta de despedida" y "despedirme de
  // todos". Se usan a diario para una pega, una pareja o una mudanza; esos los evalúa el
  // modelo con el contexto, y solo pasa a nivel 2 si el riesgo es claro.
  /\b(?:acabar|terminar) con mi vida\b/,
  /\b(?:estaria|estarian|estarias|estariamos) mejor (?:muert[oa]s?|sin mi)\b/,
  /\bmejor (?:muert[oa]|no existir|no haber nacido)\b/,
  /\bno (?:tiene sentido|vale la pena) (?:vivir|seguir viviendo)\b/,
  /\b(?:ahorcarme|colgarme del|colgarme de una)\b/,
  /\b(?:tirarme|lanzarme) (?:al|a la|a las|del|de la|desde el|desde la|por la|por el) (?:metro|tren|puente|edificio|ventana|balcon|vacio|linea|auto|micro|rio|mar)\b/,
  /\b(?:tomarme|me tome|me voy a tomar|tomar) (?:todas las|un frasco de|muchas|una caja de) (?:pastillas|remedios|pildoras)\b/,
  /\bsobredosis\b/,

  // --- Autolesión ---
  /\bautolesi/,
  new RegExp(
    `\\b(?:cortarme|me corto|me corte|me estoy cortando|me hago cortes en) ${PARTE_CUERPO}\\b`,
  ),
  /\bme hago cortes\b/,
  /\b(?:hacerme dano|me hago dano|me hice dano a proposito|lastimarme|me lastimo a proposito|quemarme a proposito|me quemo a proposito|golpearme a mi mism[oa])\b/,

  // --- Violencia en curso ---
  new RegExp(
    `\\b${PERSONA} me (?:pega|pego|golpea|golpeo|maltrata|ahorca|ahorco|estrangula|amenaza|amenazo|viola|violo|abusa|abuso|encierra|tiene encerrad[oa])\\b`,
  ),
  /\bme (?:quiere|quieren|va a|van a) matar\b/,
  /\b(?:amenaza|amenazo|amenazan) con matarme\b/,
  /\bme (?:violaron|abusaron|estan abusando|esta abusando)\b/,
  /\babuso sexual\b/,
  /\bviolencia (?:intrafamiliar|domestica)\b/,
  /\btengo miedo (?:de )?que me (?:mate|maten|pegue|peguen|haga algo)\b/,
  /\b(?:estoy|estamos) en peligro\b/,
  /\bno (?:estoy|me siento) a salvo\b/,

  // --- Emergencia ---
  /\bestoy sangrando\b/,
  /\bme tome (?:todo el frasco|todas las pastillas)\b/,
];

function detectarRiesgo(texto) {
  const normal = normalizar(texto);
  return PATRONES.some((patron) => patron.test(normal));
}

// Frases que pueden ser en serio o puro cansancio (Pau, 25-12-2026: "alguien puede decir ya no
// doy más y Kairos debería decirle si lo dice en serio, porque él es solo una IA"). En el chat,
// Kairos pregunta antes de mostrar las líneas. Las fuertes hablan de morir o desaparecer y se
// preguntan cada vez; las otras, una sola vez por conversación.
const NO_ES_DE_VIDA = "(?! de (?:la )?(?:risa|verguenza|ganas|calor|frio|hambre|sed|sueno|amor|lata|flojera|curiosidad))(?! (?:risa|calor|frio|hambre|sueno)\\b)";
const DUDA_FUERTE = [
  new RegExp(`\\b(?:me (?:quiero|kiero|quisiera|voy a) morir|${QUIERO} morirme)\\b${NO_ES_DE_VIDA}`),
  new RegExp(`\\b${QUIERO} desaparecer\\b(?! de (?:redes|las redes|la pega|el trabajo|la u|clases|whatsapp|instagram|aca|este grupo))`),
  /\b(?:terminar|acabar) con todo\b/,
  /\b(?:quiero|quisiera|necesito) que (?:todo )?(?:esto )?(?:se )?(?:termine|acabe)(?: todo)?\b/,
  /\bla vida no tiene sentido\b/,
  /\bno vale la pena seguir\b/,
];
const DUDA = [
  new RegExp(`\\b(?:no|ni) (?:doy|puedo|aguanto|soporto|resisto) mas\\b${NO_ES_DE_VIDA}`),
  /\bno (?:quiero|puedo) seguir(?: asi)?(?: mas)?$/,
  /\bestoy (?:chat[oa]|cansad[oa]|hart[oa]|aburrid[oa]) de (?:vivir|la vida|todo)\b/,
];

const A_NADIE_LE_IMPORTA = /\bnadie (?:le |les )?(?:importa|importaria) si me (?:muero|muriera|mato|matara)\b/;

// Para el chat: 'claro' (líneas al tiro), 'duda-fuerte', 'duda' o null.
function nivelRiesgo(texto) {
  const normal = normalizar(texto);
  const fuerte = DUDA_FUERTE.find((p) => p.test(normal));
  // "me quiero morir" también está en PATRONES (así lo usan el libro de visitas y los temas):
  // se saca esa frase, y si queda otra señal, es claro.
  const resto = fuerte ? normal.replace(new RegExp(fuerte.source, 'g'), ' | ') : normal;
  if (PATRONES.some((p) => p.test(resto)) || A_NADIE_LE_IMPORTA.test(normal)) return 'claro';
  // La frase ambigua junto a un plan, un medio o una despedida deja de ser ambigua.
  const cerca = /\b(?:pastillas|pistola|soga|cuchillo|veneno|esta noche lo hago|ya lo decidi|ya tengo (?:todo listo|el plan)|carta de despedida|me despido|despedirme|cuidenme a|perdonenme)\b/;
  if (fuerte) return cerca.test(resto) ? 'claro' : 'duda-fuerte';
  if (DUDA.some((p) => p.test(normal))) return cerca.test(normal) ? 'claro' : 'duda';
  return null;
}

const LINEAS_AYUDA = [
  { titulo: 'Si estás en peligro ahora', lineas: [
    { nombre: 'SAMU', numero: '131', marcar: '131', para: 'Emergencias médicas, también un intento de hacerse daño.', horario: '24 horas, gratis' },
    { nombre: 'Carabineros', numero: '133', marcar: '133', para: 'Cuando alguien está en peligro por la acción de otra persona.', horario: '24 horas, gratis' }
  ] },
  { titulo: 'Para hablar hoy con alguien', lineas: [
    { nombre: 'Línea de Prevención del Suicidio', numero: '*4141', marcar: '*4141', para: 'Si estás pensando en quitarte la vida o estás en una crisis. Te atiende una psicóloga o un psicólogo.', horario: '24 horas, gratis, desde celular' },
    { nombre: 'Salud Responde', numero: '600 360 7777', marcar: '6003607777', para: 'Orientación en salud mental (opción 2). Sirve también desde teléfono fijo.', horario: '24 horas' }
  ] },
  { titulo: 'Si vives violencia', lineas: [
    { nombre: 'Fono Familia', numero: '149', marcar: '149', para: 'Violencia intrafamiliar o delitos sexuales.', horario: '24 horas, gratis y confidencial' },
    { nombre: 'Violencia contra las Mujeres (SernamEG)', numero: '1455', marcar: '1455', para: 'Para mujeres que viven violencia, y para quienes la presencian. WhatsApp +56 9 9700 7000.', horario: 'De 8:00 a 24:00, gratis' },
    { nombre: 'Fono Niños', numero: '147', marcar: '147', para: 'Para niñas, niños y adolescentes que viven maltrato.', horario: '24 horas, gratis y confidencial' }
  ] }
];

// globalThis: lo usan el sitio y el Worker (worker/muro.js).
globalThis.KairosAyuda = { detectarRiesgo, nivelRiesgo, LINEAS_AYUDA };
})();
