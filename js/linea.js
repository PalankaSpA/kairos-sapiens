// La línea de tiempo (linea.html). La arma worker/linea.js. Sin cookies ni nada de la persona.
(function () {
  const PROXY = 'https://kairos-proxy.rojasgpaulina.workers.dev/';
  const $ = (id) => document.getElementById(id);
  const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };
  const fecha = (dia, opciones) => new Date(dia + 'T12:00:00Z').toLocaleDateString('es-CL', { timeZone: 'America/Santiago', ...opciones });
  const mayuscula = (t) => t[0].toUpperCase() + t.slice(1);
  let vistos = 0;
  let mesAbierto = '';
  let lista = null;

  const enlaceA = (f) => { const a = el('a', null, f.medio); a.href = f.enlace; a.target = '_blank'; a.rel = 'noopener nofollow'; return a; };

  // Lo que va debajo de la fecha: el hecho, sus fuentes, el comentario y las marcas.
  function contar(caja, h) {
    caja.append(h.texto + ' ');
    const f = el('span', 'fuente', '(');
    f.append(enlaceA(h));
    for (const otra of h.fuentes || []) f.append(', ', enlaceA(otra));
    f.append(')'); caja.append(f);
    if (h.kairos) { const p = el('p', 'dice'); p.append(el('strong', null, 'Kairos: '), h.kairos); caja.append(p); }
    if (h.origen === 'publico') caja.append(el('p', 'avisado', '★ Lo avisó alguien del público'));
    if (h.corregido) caja.append(el('p', 'corregido', `Corregido el ${fecha(h.corregido.dia, { day: 'numeric', month: 'long', year: 'numeric' })}: ${h.corregido.motivo}`));
  }

  // Una historia larga es una sola entrada: arriba lo último, y adentro los pasos anteriores.
  function anteriores(pasos) {
    const d = el('details', 'pasos');
    d.append(el('summary', null, pasos.length === 1 ? 'Cómo venía: 1 paso antes' : `Cómo venía: ${pasos.length} pasos antes`));
    const ol = el('ol');
    for (const p of pasos) {
      const li = el('li');
      li.append(el('span', 'fecha', fecha(p.fecha, { day: 'numeric', month: 'long', year: 'numeric' })));
      contar(li, p);
      ol.append(li);
    }
    d.append(ol);
    return d;
  }

  function item(h) {
    const nace = h.id === 'nacimiento';
    const li = el('li', nace ? 'nace' : null);
    const caja = nace ? el('div') : li;
    if (nace) { const img = el('img'); img.src = 'img/kairos-avatar.png'; img.alt = ''; li.append(img, caja); }
    caja.append(el('span', 'fecha', fecha(h.fecha, { day: 'numeric', month: 'long' }) + (nace ? ' · Despierto' : '')));
    if (h.pasos) caja.append(el('strong', 'caso', h.caso.nombre));
    contar(caja, h);
    if (h.pasos) caja.append(anteriores(h.pasos));
    return li;
  }

  function pintar(hechos) {
    for (const h of hechos) {
      const mes = h.fecha.slice(0, 7);
      if (mes !== mesAbierto) {
        mesAbierto = mes;
        lista = el('ol', 'cronologia');
        $('linea').append(el('h2', 'mes', mayuscula(fecha(h.fecha, { month: 'long', year: 'numeric' }))), lista);
      }
      lista.append(item(h));
    }
  }

  async function cargar(desdeCero) {
    if (desdeCero) vistos = 0;
    const r = await fetch(PROXY + 'linea?desde=' + vistos);
    if (!r.ok) throw new Error();
    const d = await r.json();
    if (desdeCero) { $('linea').textContent = ''; mesAbierto = ''; }
    const antes = document.querySelectorAll('#linea .cronologia > li').length;
    pintar(d.hechos);
    vistos += d.hechos.length;
    $('resumen').textContent = `${d.total} ${d.total === 1 ? 'hecho' : 'hechos'} hasta ahora. Se revisa cada noche. La fecha es la del hecho; si la nota no la dice, la del día en que se publicó.`;
    $('mas').hidden = !d.hayMas;
    $('descargar').hidden = false;
    return document.querySelectorAll('#linea .cronologia > li')[antes];
  }

  $('mas').addEventListener('click', async () => {
    $('mas').disabled = true;
    try { const primero = await cargar(false); if (primero) { primero.tabIndex = -1; primero.focus(); } } catch (e) { /* queda el botón */ }
    $('mas').disabled = false;
  });

  // Un archivo de texto con todo, para guardarlo donde sea.
  $('descargar').addEventListener('click', async () => {
    const b = $('descargar');
    b.disabled = true;
    try {
      const r = await fetch(PROXY + 'linea?todo=1');
      if (!r.ok) throw new Error();
      const { hechos } = await r.json();
      const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
      const texto = ['LA LÍNEA DE TIEMPO DE KAIROS', `kairos.palanka.cl/linea.html · copia del ${hoy} · ${hechos.length} hechos`, '',
        ...hechos.reverse().map((h) => [h.fecha, h.caso && `Caso: ${h.caso.nombre}`, h.texto, h.kairos && `Kairos: ${h.kairos}`, ...[h, ...(h.fuentes || [])].map((f) => `Fuente: ${f.medio}, ${f.enlace}`), h.corregido && `Corregido el ${h.corregido.dia}: ${h.corregido.motivo}`, h.origen === 'publico' && 'Lo avisó alguien del público', ''].filter((x) => x !== '' && x).join('\n') + '\n')].join('\n');
      const a = el('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + texto], { type: 'text/plain;charset=utf-8' })); a.download = `linea-de-tiempo-kairos-${hoy}.txt`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      b.textContent = 'Descargar todo';
    } catch (e) { b.textContent = 'No pude. Probar de nuevo'; }
    b.disabled = false;
  });

  const RESPUESTAS = {
    'falta-que': 'Me falta lo principal: ¿qué pasó?',
    'falta-fecha': 'Me falta la fecha.',
    'falta-enlace': 'Me falta el enlace. Sin fuente es un rumor, y de esos tengo de sobra.',
    'muy-largo': 'Muy largo. Cuéntamelo en 300 letras.',
    'datos-personales': 'Ahí veo un teléfono, un correo o un enlace. Saca eso y mándalo de nuevo.',
    futuro: 'Eso todavía no pasa. Soy historiador, no Michidamus.',
    'antes-de-mi': 'Eso fue antes del 19 de diciembre de 2026, y yo todavía era un computador de oficina. Aquí anoto desde que desperté.',
    'medio-desconocido': 'Ese sitio no está entre los que puedo comprobar. ¿Lo publicó algún medio conocido?',
    'no-pude-leer': 'Ese medio no me dejó leer la nota. Prueba con otro que cuente lo mismo.',
    'nota-sin-fecha': 'Abrí la nota, pero no le encontré la fecha. Prueba con otra.',
    'fecha-no-calza': 'La nota es de otros días y no dice la fecha que me diste. Revísala.',
    'no-calza': 'Leí la nota y no dice eso, o dice menos. No lo puedo anotar así.',
    privado: 'Eso es la vida de una persona particular. Aquí no va.',
    menor: 'Te creo, pero aquí anoto lo que cambió algo, aunque sea en un barrio. Polémicas, encuestas y promesas quedan fuera.',
    'en-espera': 'Ese ya me lo contaron. Está esperando que lo revise una persona.',
    sacado: 'Esa nota ya la revisamos y quedó fuera.',
    'sin-cupo': 'Por hoy ya revisé todo lo que podía. Vuelve mañana.',
    'muy-seguido': 'Muchos avisos seguidos. Espera un minuto.',
    'kairos-dormido': 'Me quedé en blanco. Prueba de nuevo en un rato.',
  };

  $('cuando').max = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
  $('aviso').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const boton = $('enviar');
    const decir = (t) => { $('respuesta').textContent = t; };
    if (boton.disabled) return;
    boton.disabled = true;
    decir('Leyendo la nota…');
    try {
      const r = await fetch(PROXY + 'linea/aviso', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ que: $('que').value, cuando: $('cuando').value, enlace: $('enlace').value }),
      });
      const d = await r.json();
      if (r.ok) {
        decir(d.yaEstaba ? `Ese ya lo tenía anotado: "${d.hecho.texto}" Buen ojo igual.` : `Leí la nota y calza: "${d.hecho.texto}" Ahora lo mira una persona antes de que entre. Se revisa cada ciertos días. Gracias.`);
        if (!d.yaEstaba) $('aviso').reset();
      } else if (d.error === 'riesgo') {
        decir('Esto suena a algo que te está pasando a ti, y me importa más que la línea. Hay gente para hablarlo hoy: ');
        const a = el('a', null, 'líneas de ayuda'); a.href = 'ayuda.html'; $('respuesta').append(a, '.');
      } else {
        decir(RESPUESTAS[d.error] || 'No pude revisarlo. Prueba de nuevo.');
        const campo = { 'falta-que': 'que', 'muy-largo': 'que', 'datos-personales': 'que', 'falta-fecha': 'cuando', futuro: 'cuando', 'antes-de-mi': 'cuando', 'fecha-no-calza': 'cuando', 'falta-enlace': 'enlace', 'medio-desconocido': 'enlace' }[d.error];
        if (campo) $(campo).focus();
      }
    } catch (e) { decir('No pude conectarme. Prueba de nuevo.'); }
    boton.disabled = false;
  });

  // ---------- Antes de mí: el pasado a petición (worker/pasado.js) ----------

  const RESPUESTAS_PASADO = {
    'falta-tema': 'Me falta el tema.',
    'muy-largo': 'Muy largo. Dímelo en pocas palabras.',
    'datos-personales': 'Ahí veo un teléfono, un correo o un enlace. Pídeme solo el tema.',
    'no-calza': 'No encontré un artículo que hable de eso. Prueba con otras palabras.',
    'sin-fuentes': 'No encontré suficientes fechas con respaldo. Prefiero no inventar.',
    privado: 'Eso es la vida de una persona particular. Aquí no va.',
    sacado: 'Esa línea ya la revisamos y quedó fuera.',
    'sin-cupo': 'Por hoy ya armé todas las que podía. Las que están abajo siguen abiertas. Vuelve mañana.',
    'muy-seguido': 'Muchos pedidos seguidos. Espera un minuto.',
    'sin-wikipedia': 'Wikipedia no me respondió. Prueba de nuevo en un rato.',
    'kairos-dormido': 'Me quedé en blanco. Prueba de nuevo en un rato.',
  };

  function mostrarPasado(l, enEspera) {
    const s = $('pasado');
    const ol = el('ol', 'cronologia antigua');
    for (const h of l.hechos) {
      const li = el('li');
      li.append(el('span', 'fecha', mayuscula(h.cuando)), h.texto);
      ol.append(li);
    }
    const fuente = el('p', 'fuente', 'Fuente: ');
    const a = el('a', null, `${l.titulo}, en Wikipedia`); a.href = l.enlace; a.target = '_blank'; a.rel = 'noopener nofollow';
    fuente.append(a, ' (CC BY-SA 4.0). El texto es mío, los datos son de ahí. Wikipedia también se equivoca.');
    s.replaceChildren(el('h3', null, l.titulo), ol);
    if (l.opina) { const o = el('div', 'opina'); o.append(el('strong', null, 'Kairos opina'), el('p', null, l.opina)); o.lastChild.style.margin = '0'; s.append(o); }
    s.append(fuente);
    if (enEspera) s.append(el('p', 'meta', 'Esta línea todavía no la revisa una persona.'));
    s.hidden = false;
    s.focus({ preventScroll: true });
    s.scrollIntoView({ block: 'start' });
  }

  async function abrirPublicada(id) {
    const r = await fetch(PROXY + 'linea/pasado?id=' + encodeURIComponent(id));
    if (!r.ok) throw new Error();
    mostrarPasado((await r.json()).linea, false);
    history.replaceState(null, '', '?tema=' + encodeURIComponent(id) + '#antes');
  }

  async function cargarTemas() {
    const r = await fetch(PROXY + 'linea/pasado');
    if (!r.ok) return;
    const { abierto, lineas } = await r.json();
    $('antes-de-mi').hidden = !abierto && !new URLSearchParams(location.search).has('prueba');
    $('temas').replaceChildren(...lineas.map((l) => {
      const li = el('li');
      const b = el('button', null, l.titulo); b.type = 'button';
      b.addEventListener('click', () => abrirPublicada(l.id).catch(() => { $('respuesta-tema').textContent = 'No pude abrirla. Prueba de nuevo.'; }));
      li.append(b);
      return li;
    }));
    $('publicadas').hidden = !lineas.length;
  }

  $('pedir').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const boton = $('armar');
    const decir = (t) => { $('respuesta-tema').textContent = t; };
    if (boton.disabled) return;
    boton.disabled = true;
    decir('Leyendo lo que hay…');
    try {
      const r = await fetch(PROXY + 'linea/pasado', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tema: $('tema').value }) });
      const d = await r.json();
      if (r.ok) {
        decir('Lista. Está aquí abajo.');
        mostrarPasado(d.linea, d.enEspera);
      } else if (d.error === 'riesgo') {
        decir('Esto suena a algo que te está pasando a ti, y me importa más que la historia. Hay gente para hablarlo hoy: ');
        const a = el('a', null, 'líneas de ayuda'); a.href = 'ayuda.html'; $('respuesta-tema').append(a, '.');
      } else {
        decir(RESPUESTAS_PASADO[d.error] || 'No pude armarla. Prueba de nuevo.');
        if (['falta-tema', 'muy-largo', 'datos-personales', 'no-calza'].includes(d.error)) $('tema').focus();
      }
    } catch (e) { decir('No pude conectarme. Prueba de nuevo.'); }
    boton.disabled = false;
  });

  cargarTemas().then(() => {
    const pedida = new URLSearchParams(location.search).get('tema');
    if (pedida && !$('antes-de-mi').hidden) return abrirPublicada(pedida);
  }).catch(() => null);

  cargar(true).catch(() => { $('linea').textContent = ''; $('linea').append(el('p', 'vacio', 'No pude abrir el archivo. Prueba de nuevo en un rato.')); })
    .finally(() => $('linea').removeAttribute('aria-busy'));
})();
