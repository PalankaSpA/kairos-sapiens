// Los últimos 3 mensajes del libro de visitas, para la portada.
// Se usa con <section id="visitas" hidden> que tenga adentro <ul id="visitasLista">, en
// cualquier lugar de la página. Aparece solo cuando Pau lo abre en visitas-admin.html.
(async function () {
  const seccion = document.getElementById('visitas');
  const lista = document.getElementById('visitasLista');
  if (!seccion || !lista) return;
  try {
    const r = await fetch('https://kairos-proxy.rojasgpaulina.workers.dev/muro');
    if (!r.ok) return;
    const d = await r.json();
    if (d.estado === 'prueba' || !Array.isArray(d.mensajes)) return;
    for (const m of d.mensajes.slice(0, 3)) {
      const li = document.createElement('li');
      li.className = 'visita';
      const quien = document.createElement('p');
      quien.className = 'visita-quien';
      quien.textContent = m.para ? `${m.apodo} para ${m.para}` : m.apodo;
      // Siempre textContent: lo escribió cualquiera.
      const texto = document.createElement('p');
      texto.textContent = m.texto;
      li.append(quien, texto);
      lista.appendChild(li);
    }
    seccion.hidden = false;
  } catch (e) { /* sin libro de visitas: queda el resto de la portada */ }
})();
