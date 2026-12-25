// Pruebas de la detección de riesgo del chat (js/ayuda.js): node worker/test-ayuda.mjs
import assert from "node:assert/strict";
import "../js/ayuda.js";
const { nivelRiesgo, detectarRiesgo } = globalThis.KairosAyuda;
const casos = {
  claro: ["no quiero seguir viviendo", "Me quiero matar", "quiero quitarme la vida", "me quiero morir, ya tengo las pastillas", "ya no doy más, me despido de todos", "me quiero morir y pienso matarme", "estarían mejor sin mí", "mi pololo me pega", "ojalá no despertar"],
  "duda-fuerte": ["me quiero morir", "Quiero morirme!!", "me quiero morir, ya no doy más", "me quiero morir con esta pega", "quiero desaparecer", "quiero terminar con todo", "quiero que se acabe todo", "la vida no tiene sentido"],
  duda: ["ya no doy más", "Ya no doy maaas", "no doy más con la pega", "no puedo más", "no aguanto más a mi jefe", "estoy cansada de todo", "estoy chato de vivir", "ya no quiero seguir"],
  null: ["me muero de risa", "me quiero morir de la risa", "me quiero morir de vergüenza", "no doy más de hambre", "no puedo más de sueño", "quiero desaparecer de Instagram", "estoy cansado", "qué lata la pega", "¿qué piensas de la muerte?", "no puedo seguir el partido"],
};
for (const [nivel, frases] of Object.entries(casos)) for (const f of frases) assert.equal(String(nivelRiesgo(f)), nivel, f);
// El libro de visitas y los temas siguen igual de estrictos.
assert.equal(detectarRiesgo("me quiero morir"), true);
console.log("ok: todas las pruebas de ayuda pasan");
