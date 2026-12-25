// El tema propio (tema-propio.html). Worker: worker/tema-propio.js. Spec: specs/tema-propio.md.
// En el dispositivo queda solo el código (kairos_tema_propio); viaja en el cuerpo del pedido.
(function () {
  const PROXY = 'https://kairos-proxy.rojasgpaulina.workers.dev/';
  const CLAVE = 'kairos_tema_propio';
  const $ = (id) => document.getElementById(id);
  const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };
  const leer = () => { try { return localStorage.getItem(CLAVE); } catch (e) { return null; } };
  const guardar = (c) => { try { if (c) localStorage.setItem(CLAVE, c); else localStorage.removeItem(CLAVE); } catch (e) {} };
  const plata = (n) => '$' + n.toLocaleString('es-CL');
  const fecha = (ms) => new Date(ms).toLocaleDateString('es-CL', { timeZone: 'America/Santiago', weekday: 'long', day: 'numeric', month: 'long' });
  const ERRORES = {
    'falta-tema': 'Escribe un tema.',
    'muy-largo': 'Más corto: hasta 100 letras.',
    persona: 'No sigo a personas privadas ni la vida íntima de nadie. Prueba con una noticia, un equipo, una empresa o un lugar.',
    'no-se-puede': 'Ese no lo voy a seguir. Prueba con otro.',
    dudoso: 'No entendí qué tema es. Dímelo como saldría en un titular.',
    'sin-cupo': 'Por hoy se me llenó la mesa. Vuelve mañana.',
    'muy-seguido': 'Vas muy rápido. Espera un minuto.',
    'kairos-dormido': 'Me quedé dormido leyendo. Prueba de nuevo.',
    'previa-vencida': 'Pasó mucho rato. Aprieta "Ver qué hay" de nuevo.',
    'sin-noticias': 'Hoy no hay noticias de ese tema.',
    'tema-apagado': 'Por ahora no estoy tomando temas nuevos.',
    'codigo-invalido': 'No encuentro ese código. Revisa que esté completo.',
    'donar-apagado': 'El pago todavía no está abierto.',
    'mercado-pago-caido': 'Mercado Pago no respondió. No se cobró nada.',
  };
  const mensaje = (error) => ERRORES[error] || 'No resultó. Prueba de nuevo en un rato.';
  let info = null;
  let codigo = leer();

  async function pedir(ruta, cuerpo) {
    try {
      const r = await fetch(PROXY + ruta, cuerpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) } : undefined);
      return await r.json();
    } catch (e) { return { error: 'sin-red' }; }
  }
  async function ocupado(boton, texto, hacer) {
    const antes = boton.textContent;
    boton.disabled = true; boton.textContent = texto;
    try { return await hacer(); } finally { boton.disabled = false; boton.textContent = antes; }
  }
  function avisar(texto) { $('aviso').textContent = texto; $('aviso').hidden = !texto; }

  // ---------- Elegir un tema ----------
  function mostrarNuevo(enfocar) {
    $('mio').hidden = true; $('nuevo').hidden = false;
    const cerrado = info?.modo === '0';
    $('formTema').hidden = cerrado; $('ayudaTema').hidden = cerrado;
    $('errorTema').textContent = cerrado ? mensaje('tema-apagado') : '';
    if (enfocar) $('nuevo').querySelector('h1').focus();
  }

  function errorDeTema(error) {
    const p = $('errorTema');
    p.textContent = '';
    if (error !== 'riesgo') { p.textContent = mensaje(error); return; }
    p.append('Eso me importa más que cualquier noticia. Habla con alguien hoy: aquí están las ');
    const a = el('a', null, 'líneas de ayuda'); a.href = 'ayuda.html';
    p.append(a, '.');
  }

  function pintarPrevia(d) {
    const caja = $('previa');
    caja.textContent = '';
    caja.hidden = false;
    const h = el('h2', null, d.titulo); h.tabIndex = -1; caja.appendChild(h);
    if (!d.notas) {
      caja.appendChild(el('p', null, 'En lo último que leí no hay nada de este tema, así que no te lo ofrezco: pagarías por una hoja en blanco. Puedes sugerirlo gratis en la hoja de temas.'));
      const a = el('a', 'boton secundario', 'Sugerirlo gratis →'); a.href = 'temas.html#sugerir'; caja.appendChild(a);
    } else {
      caja.appendChild(el('p', null, d.notas === 1 ? 'Encontré 1 noticia reciente:' : `Encontré ${d.notas >= 60 ? '60 o más' : d.notas} noticias recientes.${d.notas > 3 ? ' Por ejemplo:' : ''}`));
      const ul = el('ul');
      for (const t of d.titulares) {
        const li = el('li'); const a = el('a', null, t.titulo); a.href = t.enlace; a.target = '_blank'; a.rel = 'noopener nofollow';
        li.append(a, ` (${t.medio})`); ul.appendChild(li);
      }
      caja.appendChild(ul);
      if (d.notas < 3) caja.appendChild(el('p', null, 'Es un tema tranquilo: va a haber días sin novedades. Usa la prueba para ver si te sirve.'));
      caja.appendChild(el('p', 'meta', `La prueba dura ${info.diasPrueba} días y no pide tarjeta. Al terminar no se cobra nada: el tema se pausa` + (info.pago ? ` y tú decides si pagas ${plata(info.precio)} por ${info.diasPase} días.` : '.')));
      const b = el('button', 'boton', `Probar ${info.diasPrueba} días gratis`); b.type = 'button';
      const err = el('p', 'error'); err.setAttribute('role', 'alert');
      b.addEventListener('click', async () => {
        err.textContent = '';
        const r = await ocupado(b, 'Leyendo tu tema…', () => pedir('tema/prueba', { tema: d.tema }));
        if (r.error) { err.textContent = mensaje(r.error); return; }
        codigo = r.codigo; guardar(codigo); mostrarMio(r, true);
      });
      caja.append(b, err);
    }
    h.focus();
  }

  $('formTema').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('previa').hidden = true; $('errorTema').textContent = '';
    const r = await ocupado(e.submitter || $('formTema').querySelector('button'), 'Buscando…', () => pedir('tema/previa', { tema: $('tema').value }));
    if (r.error) errorDeTema(r.error); else pintarPrevia(r);
  });
  $('formCodigo').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('errorCodigo').textContent = '';
    const c = $('codigo').value.trim().toUpperCase();
    const r = await pedir('tema/ver', { codigo: c });
    if (r.error) { $('errorCodigo').textContent = mensaje(r.error); return; }
    codigo = c; guardar(c); mostrarMio(r, true);
  });

  // ---------- Mi tema ----------
  function mostrarMio(d, enfocar) {
    $('nuevo').hidden = true; $('mio').hidden = false;
    $('titulo').textContent = d.titulo;
    $('cuando').textContent = d.activo ? KairosEspecial.cuando(d) : '';
    const caja = $('contenido');
    caja.textContent = '';
    if (d.opina) caja.appendChild(KairosEspecial.opina(d.opina));
    if (d.entradas.length) { caja.append(el('h2', null, 'Las noticias'), KairosEspecial.lista(d.entradas)); }
    else caja.appendChild(el('p', 'vacio', 'Todavía no tengo nada escrito. Reviso los medios en cada edición: vuelve en un rato.'));
    const dias = Math.ceil((d.vence - Date.now()) / 864e5);
    $('estadoPase').textContent = d.activo ? `${d.pagado ? 'Tu pase' : 'Tu prueba'}: ${dias === 1 ? 'queda 1 día' : `quedan ${dias} días`}` : (d.pagado ? 'Tu pase terminó' : 'Tu prueba terminó');
    $('textoPase').textContent = d.activo
      ? `Lo pongo al día hasta el ${fecha(d.vence)}. ` + (d.pagado ? 'No se renueva solo.' : 'Después se pausa y no se cobra nada.')
      : 'El tema está en pausa. Lo que ya junté lo puedes leer por 30 días.';
    $('pagar').hidden = !d.pago; $('condiciones').hidden = !d.pago;
    if (d.pago) $('pagar').textContent = `${d.activo ? 'Sumar' : 'Seguir'} ${info.diasPase} días · ${plata(info.precio)}`;
    $('verCodigo').textContent = codigo;
    $('estadoCodigo').textContent = '';
    if (enfocar) { $('titulo').focus(); window.scrollTo(0, 0); }
  }

  $('pagar').addEventListener('click', async () => {
    $('errorPago').textContent = '';
    const r = await ocupado($('pagar'), 'Abriendo Mercado Pago…', () => pedir('donar', { tipo: 'tema', monto: info.precio, codigo }));
    if (r.url) location.href = r.url; else $('errorPago').textContent = mensaje(r.error);
  });
  $('copiar').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(codigo); $('estadoCodigo').textContent = 'Copiado.'; }
    catch (e) { $('estadoCodigo').textContent = 'No pude copiarlo: selecciónalo a mano.'; }
  });
  // Dos toques, sin ventana de confirmación: el segundo borra.
  let seguro = false;
  $('borrar').addEventListener('click', async () => {
    if (!seguro) {
      seguro = true; $('borrar').textContent = 'Sí, borrarlo';
      $('estadoCodigo').textContent = 'Se borra el tema y los días que le queden. No se puede deshacer.';
      return;
    }
    const r = await pedir('tema/borrar', { codigo });
    if (r.error && r.error !== 'codigo-invalido') { $('estadoCodigo').textContent = mensaje(r.error); return; }
    seguro = false; $('borrar').textContent = 'Borrar mi tema';
    codigo = null; guardar(null); avisar('Listo, tu tema se borró.'); mostrarNuevo(true);
  });

  // ---------- La vuelta de Mercado Pago ----------
  async function volverDelPago() {
    const q = new URLSearchParams(location.search);
    if (!q.has('pago')) return;
    history.replaceState(null, '', location.pathname);
    if (q.get('pago') === 'no') { avisar('El pago no se hizo. No se cobró nada.'); return; }
    // Mercado Pago a veces tarda unos segundos en dar el pago por aprobado.
    for (const espera of [0, 3000, 6000]) {
      await new Promise((r) => setTimeout(r, espera));
      const r = await pedir('donar/confirmar', { referencia: q.get('ref') || '' });
      if (r.ok) { avisar(`Pago recibido: ${info?.diasPase || 30} días más para tu tema. Gracias por comprar en el sucucho.` + (codigo ? '' : ' Ábrelo con tu código.')); return; }
      if (r.error !== 'pago-pendiente') break;
    }
    avisar('Tu pago todavía no aparece aprobado. Si se aprueba, los días se suman solos: vuelve a mirar en un rato.');
  }

  (async function () {
    info = await pedir('tema');
    if (info.error) info = { modo: 'prueba', pago: false, precio: 1000, diasPase: 30, diasPrueba: 7 };
    await volverDelPago();
    if (codigo) {
      const d = await pedir('tema/ver', { codigo });
      if (!d.error) { mostrarMio(d); return; }
      // Solo se olvida si el Worker dice que ya no existe; no por una caída de red.
      if (d.error === 'codigo-invalido') { codigo = null; guardar(null); avisar('Tu tema venció hace más de 30 días y se borró. Puedes empezar otro.'); }
      else avisar(mensaje(d.error));
    }
    mostrarNuevo();
  })();
})();
