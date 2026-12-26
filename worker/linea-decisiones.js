// Lo que Pau decidió sobre los avisos del público (25-12-2026: "Lo que sugiera la gente pasa mi
// filtro contigo"). Cada ciertos días Claude lee GET /linea/espera, se los muestra a Pau, y con su
// respuesta anota aquí los id, por pull request. Fusionarlo los publica o los deja fuera.
//
// Solo toca avisos que siguen en espera: lo que Pau cambie después en linea-admin.html manda.
export const APROBADOS = [];
export const RECHAZADOS = [];

// Correcciones que se ven en la línea ("Corregido el…", con el motivo). Cambia solo lo que venga:
// { id, dia: "AAAA-MM-DD", motivo, texto?, fecha?, kairos? }. Se aplica una vez: si después Pau
// corrige lo mismo en linea-admin.html, queda lo de Pau.
export const CORRECCIONES = [];
