// Libro de visitas, lado del navegador (visitas.html). Por dentro se llama "muro". El Worker decide qué se publica
// (worker/muro.js); aquí se escribe, se muestra, se reporta y se borra lo propio.
// Todo lo que escribió la gente se pinta con textContent, nunca como HTML.
(function () {
  const URL_MURO = 'https://kairos-proxy.rojasgpaulina.workers.dev/muro';
  const LARGO = 280;
  const POR_DIA = 5;
  const CADA_MS = 30000;
  const TREINTA_DIAS = 30 * 24 * 60 * 60 * 1000;
  const TRES_DIAS = 3 * 24 * 60 * 60 * 1000;
  const $ = (id) => document.getElementById(id);

  // ---------- Lo que queda en este dispositivo ----------
  const leer = (clave, porDefecto) => {
    try { return JSON.parse(localStorage.getItem(clave)) ?? porDefecto; } catch (e) { return porDefecto; }
  };
  const guardar = (clave, valor) => {
    try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (e) { /* modo privado: no pasa nada */ }
  };
  const llaveNueva = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  // Mis mensajes: { id, llave, creado }. La llave es la que permite borrarlos.
  const mios = () => leer('kairos_muro_mios', []).filter((m) => Date.now() - m.creado < TREINTA_DIAS);
  function llaveDeReporte() {
    let llave = leer('kairos_muro_llave', null);
    if (!llave) guardar('kairos_muro_llave', (llave = llaveNueva()));
    return llave;
  }
  const diaDeChile = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(ms);
  const escritosHoy = () => mios().filter((m) => diaDeChile(m.creado) === diaDeChile(Date.now())).length;

  const letras = (t) => window.Intl && Intl.Segmenter
    ? [...new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(t)].length
    : [...t].length;

  async function pedir(ruta, cuerpo) {
    const r = await fetch(URL_MURO + ruta, cuerpo && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(datos.error || 'error'), { dato: datos.dato });
    return datos;
  }

  // ---------- Mostrar ----------
  let mensajes = [];

  function hace(ms) {
    const min = Math.round((Date.now() - ms) / 60000);
    const f = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
    if (min < 1) return 'recién';
    if (min < 60) return f.format(-min, 'minute');
    if (min < 60 * 24) return f.format(-Math.round(min / 60), 'hour');
    return f.format(-Math.round(min / 1440), 'day');
  }

  function boton(texto, etiqueta, alApretar) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chico';
    b.textContent = texto;
    b.setAttribute('aria-label', etiqueta);
    b.addEventListener('click', () => alApretar(b));
    return b;
  }

  function tarjeta(m) {
    const li = document.createElement('li');
    li.className = 'caja mensaje';
    li.dataset.id = m.id;
    const img = document.createElement('img');
    img.alt = '';
    img.src = personaURL(m.avatar);
    const cuerpo = document.createElement('div');
    const quien = document.createElement('p');
    quien.className = 'quien';
    const nombre = document.createElement('strong');
    nombre.textContent = m.apodo;
    const fecha = document.createElement('time');
    fecha.dateTime = new Date(m.creado).toISOString();
    fecha.textContent = hace(m.creado);
    quien.append(nombre, m.para ? ` para ${m.para} · ` : ' · ', fecha);
    const texto = document.createElement('p');
    texto.className = 'texto';
    texto.textContent = m.texto;
    const acciones = document.createElement('div');
    acciones.className = 'acciones';
    if (mios().some((x) => x.id === m.id)) {
      acciones.append(boton('Borrar', 'Borrar mi mensaje', (b) => borrar(m.id, b)));
    } else {
      acciones.append(
        boton('Saludar de vuelta', `Saludar de vuelta a ${m.apodo}`, () => {
          $('para').value = m.apodo;
          $('texto').focus();
        }),
        boton('Reportar', `Reportar el mensaje de ${m.apodo}`, (b) => reportar(m.id, b)),
      );
    }
    cuerpo.append(quien, texto, acciones);
    li.append(img, cuerpo);
    return li;
  }

  // Se repinta solo lo que cambió, para no quitarle el foco a quien está en un botón.
  function pintar(todo) {
    const lista = $('lista');
    if (todo) lista.textContent = '';
    const ids = new Set(mensajes.map((m) => m.id));
    [...lista.children].forEach((li) => { if (!ids.has(li.dataset.id)) li.remove(); });
    mensajes.forEach((m, i) => {
      let li = [...lista.children].find((x) => x.dataset.id === m.id);
      if (!li) li = tarjeta(m);
      else li.querySelector('time').textContent = hace(m.creado);
      if (lista.children[i] !== li) lista.insertBefore(li, lista.children[i] || null);
    });
    $('vacio').hidden = mensajes.length > 0;
    if (mensajes.length === 0) $('vacio').textContent = 'El libro está en blanco. Estrénalo.';
  }

  async function cargar() {
    try {
      const d = await pedir('');
      // Se conservan los antiguos que la persona ya pidió ver.
      const corte = d.hayMas ? d.mensajes[d.mensajes.length - 1].creado : Infinity;
      const antiguos = mensajes.filter((m) => m.creado < corte);
      if (antiguos.length === 0) $('masViejos').hidden = !d.hayMas;
      mensajes = d.mensajes.concat(d.hayMas ? antiguos : []);
      const pausado = d.estado === 'pausado';
      $('publicar').disabled = pausado || enviando;
      if (pausado) $('resultado').textContent = TEXTOS.pausado;
      else if ($('resultado').textContent === TEXTOS.pausado) $('resultado').textContent = '';
      pintar();
    } catch (e) {
      if (mensajes.length === 0) $('vacio').textContent = 'No pude abrir el libro. Prueba en un rato.';
    }
  }

  $('masViejos').addEventListener('click', async () => {
    try {
      const d = await pedir('?antes=' + mensajes[mensajes.length - 1].creado);
      mensajes = mensajes.concat(d.mensajes);
      $('masViejos').hidden = !d.hayMas;
      pintar();
    } catch (e) { /* queda el botón para reintentar */ }
  });

  // ---------- Reportar y borrar ----------
  async function reportar(id, b) {
    b.disabled = true;
    try {
      await pedir('/reportar', { id, llave: llaveDeReporte() });
      b.textContent = 'Reportado, gracias';
      b.removeAttribute('aria-label');
    } catch (e) {
      b.disabled = false;
      b.textContent = 'No se pudo, reintentar';
    }
  }

  async function borrar(id, b) {
    const mio = mios().find((m) => m.id === id);
    if (!mio) return;
    b.disabled = true;
    try {
      await pedir('/borrar', { id, llave: mio.llave });
      // Queda anotado sin llave para que siga contando en el límite del día.
      guardar('kairos_muro_mios', mios().map((m) => (m.id === id ? { creado: m.creado } : m)));
      mensajes = mensajes.filter((m) => m.id !== id);
      $('resultado').textContent = 'Listo, tu mensaje se borró.';
      pintar();
    } catch (e) {
      b.disabled = false;
      b.textContent = 'No se pudo, reintentar';
    }
  }

  // ---------- Escribir ----------
  const DATOS = { correo: 'un correo', usuario: 'un @usuario', enlace: 'un enlace', rut: 'un RUT', telefono: 'un teléfono' };
  const TEXTOS = {
    visible: 'Listo, ya está en el libro.',
    espera: 'Lo recibí. Lo vamos a mirar antes de ponerlo en el libro.',
    pausado: 'El libro está descansando. Puedes leer, y más rato vuelves a escribir.',
    'falta-apodo': 'Ponte un apodo, el que quieras.',
    'falta-texto': 'Te faltó el mensaje.',
    'muy-largo': 'Te pasaste de largo. Son 280 letras como máximo.',
    'muy-seguido': 'Vas muy rápido. Espera un minuto y prueba de nuevo.',
    'sin-cupo': 'El libro se llenó por hoy. Mañana hay más hojas.',
    'no-publicable': 'Esto no va en el libro: aquí no se ataca a personas, no se exponen datos y no se vende nada. Si no era la idea, dilo de otra forma.',
    'por-dia': 'Ya dejaste 5 mensajes hoy. Deja hojas para el resto y vuelve mañana.',
    consent: 'Marca la casilla para poder publicar.',
  };
  let enviando = false;
  let intento = null; // mismo id si se reintenta el mismo mensaje: nunca sale dos veces

  function contar() {
    const quedan = LARGO - letras($('texto').value.trim());
    $('contador').textContent = quedan >= 0 ? `Quedan ${quedan}` : `Sobran ${-quedan}`;
    $('contador').classList.toggle('pasado', quedan < 0);
  }

  function mostrarAyuda() {
    const lista = $('ayudaLineas');
    lista.textContent = '';
    window.KairosAyuda.LINEAS_AYUDA.flatMap((g) => g.lineas)
      .filter((l) => ['*4141', '131', '600 360 7777', '1455'].includes(l.numero))
      .forEach((l) => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = 'tel:' + encodeURIComponent(l.marcar);
        a.textContent = l.numero;
        li.append(a, l.nombre);
        lista.appendChild(li);
      });
    $('ayuda').hidden = false;
    $('resultado').textContent = '';
    $('ayuda').focus();
  }

  function decir(texto, campo) {
    $('resultado').textContent = texto;
    if (campo) $(campo).focus();
  }

  function ofrecerBorrarPendiente() {
    const pendiente = mios().filter((m) => m.espera && m.llave && Date.now() - m.creado < TRES_DIAS)
      .find((m) => !mensajes.some((x) => x.id === m.id));
    if (!pendiente) return;
    $('resultado').append(' ', boton('Borrarlo', 'Borrar mi mensaje en revisión', (b) => borrar(pendiente.id, b)));
  }

  $('formulario').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (enviando) return;
    $('ayuda').hidden = true;
    const apodo = $('apodo').value.trim();
    const para = $('para').value.trim();
    const texto = $('texto').value.trim();
    // El riesgo va primero, antes que cualquier otro reclamo, y sin que el texto salga de aquí.
    if (window.KairosAyuda.detectarRiesgo(`${apodo} ${para} ${texto}`)) return mostrarAyuda();
    if (!apodo) return decir(TEXTOS['falta-apodo'], 'apodo');
    if (!texto) return decir(TEXTOS['falta-texto'], 'texto');
    if (letras(texto) > LARGO) return decir(TEXTOS['muy-largo'], 'texto');
    if (!$('consent').checked) return decir(TEXTOS.consent, 'consent');
    if (escritosHoy() >= POR_DIA) return decir(TEXTOS['por-dia']);
    guardar('kairos_muro_ok', 'v1');

    const contenido = JSON.stringify([apodo, para, texto]);
    if (!intento || intento.contenido !== contenido) {
      const h = llaveNueva();
      const id = [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-');
      intento = { contenido, id, llave: llaveNueva() };
    }
    enviando = true;
    $('publicar').disabled = true;
    $('resultado').textContent = 'Anotándolo…';
    try {
      const avatar = leerAvatar();
      const d = await pedir('', { id: intento.id, llave: intento.llave, apodo, para, texto, avatar });
      guardar('kairos_muro_mios', mios().concat({ id: d.id, llave: intento.llave, creado: d.creado, espera: d.estado === 'espera' }));
      guardar('kairos_muro_apodo', apodo);
      intento = null;
      $('texto').value = '';
      $('para').value = '';
      contar();
      $('consentCaja').hidden = true;
      $('resultado').textContent = TEXTOS[d.estado];
      if (d.estado === 'espera') ofrecerBorrarPendiente();
      await cargar();
    } catch (e) {
      if (e.message === 'riesgo') mostrarAyuda();
      else if (e.message === 'datos-personales') decir(`Parece que hay ${DATOS[e.dato] || 'un dato personal'}. Sácalo y lo publico: esto lo lee cualquiera.`);
      else decir(TEXTOS[e.message] || 'No se pudo publicar. Tu mensaje sigue aquí: prueba de nuevo.');
    } finally {
      enviando = false;
      $('publicar').disabled = false;
    }
  });

  // ---------- Partida ----------
  function leerAvatar() {
    try { return localStorage.getItem('kairos_avatar') || 'gato'; } catch (e) { return 'gato'; }
  }
  function nombrarTema() { $('temaBtn').textContent = temaActual() === 'clasico' ? 'ver en pixel' : 'ver en clásica'; }
  $('temaBtn').addEventListener('click', () => {
    const tema = temaActual() === 'clasico' ? 'pixel' : 'clasico';
    document.documentElement.classList.toggle('tema-pixel', tema === 'pixel');
    document.documentElement.classList.toggle('tema-clasico', tema === 'clasico');
    try { localStorage.setItem('kairos_tema', tema); } catch (e) { /* modo privado */ }
    if (tema === 'clasico') cargarFuentesClasicas();
    nombrarTema();
    pintar(true);
  });
  nombrarTema();
  $('texto').addEventListener('input', contar);
  $('apodo').value = leer('kairos_muro_apodo', '');
  if (leer('kairos_muro_ok', '') === 'v1') { $('consent').checked = true; $('consentCaja').hidden = true; }
  contar();
  cargar();
  setInterval(() => { if (!document.hidden) cargar(); }, CADA_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) cargar(); });
})();
