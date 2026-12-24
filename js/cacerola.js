// La cacerola (Pau, 23-12-2026): aviso de cada mañana a las 8:00, "¡Que se entere la gente!".
// Llena <section id="cacerola" hidden>. En la portada aparece cuando el Worker dice que está
// abierta (AVISOS_ABIERTOS); con data-prueba (cacerola.html) aparece siempre.
// El permiso se pide solo al tocar el botón. Spec: specs/cacerola.md.
// Textos en borrador, para que los revise Pau.
(function () {
  const caja = document.getElementById('cacerola');
  if (!caja) return;
  const URL_AVISOS = 'https://kairos-proxy.rojasgpaulina.workers.dev/avisos';
  const prueba = caja.hasAttribute('data-prueba');
  let clave = null;
  let audio = null;

  caja.innerHTML = `
    <img class="cacerola-dibujo" src="img/cacerola.png" width="72" height="72" alt="">
    <div class="cacerola-cuerpo">
      <h2 class="cacerola-titulo" id="cacerolaTitulo">¿Te aviso con la cacerola?</h2>
      <p id="cacerolaTexto"></p>
      <ol id="cacerolaPasos" hidden>
        <li>Toca Compartir, el cuadrado con la flecha hacia arriba.</li>
        <li>Elige «Agregar a inicio».</li>
        <li>Abre Kairos desde ese ícono y toca aquí de nuevo.</li>
      </ol>
      <div class="cacerola-botones">
        <button type="button" class="cacerola-btn" id="cacerolaBtn"></button>
        <button type="button" class="cacerola-btn suave" id="cacerolaProbar" hidden>Mandarme el de hoy</button>
      </div>
      <p class="cacerola-estado" id="cacerolaEstado" role="status"></p>
      <p class="cacerola-letra">Para el aviso guardo solo la dirección de aviso de este navegador, y la borro cuando la apagas. <a href="privacidad.html#cacerola">Detalle</a></p>
      <form class="cacerola-correo" id="cacerolaCorreo" hidden novalidate>
        <label for="cacerolaDireccion">O te mando el diario completo al correo, a la misma hora:</label>
        <div class="cacerola-botones">
          <input type="email" id="cacerolaDireccion" autocomplete="email" maxlength="254" placeholder="tu@correo.cl">
          <button type="submit" class="cacerola-btn suave" id="cacerolaCorreoBtn">Mándamelo</button>
        </div>
        <label class="cacerola-acepto"><input type="checkbox" id="cacerolaAcepto"> Acepto que mi correo quede en Brevo, el servicio que los envía fuera de Chile. Me doy de baja cuando quiera, desde cada correo. <a href="privacidad.html#correo">Detalle</a></label>
        <p class="cacerola-estado" id="cacerolaCorreoEstado" role="status"></p>
      </form>
    </div>`;
  const $ = (id) => document.getElementById(id);
  const boton = $('cacerolaBtn');
  const decir = (t) => { $('cacerolaEstado').textContent = t; };

  // ---------- Sonido: golpes en una olla (Web Audio, sin archivos) ----------
  const silencio = () => { try { return localStorage.getItem('kairos_tarrito_silencio') === '1'; } catch (e) { return false; } };
  function golpe(ctx, cuando, fuerza) {
    // Una olla no da una nota limpia: varios tonos que no calzan entre sí y se apagan rápido.
    [[523, 1, 0.32], [1187, 0.7, 0.22], [1874, 0.5, 0.15], [2741, 0.35, 0.1], [3920, 0.2, 0.05]].forEach(([f, nivel, dura]) => {
      const osc = ctx.createOscillator();
      const vol = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f * (0.99 + Math.random() * 0.02);
      vol.gain.setValueAtTime(fuerza * nivel, cuando);
      vol.gain.exponentialRampToValueAtTime(0.0001, cuando + dura);
      osc.connect(vol).connect(ctx.destination);
      osc.start(cuando);
      osc.stop(cuando + dura + 0.02);
    });
  }
  function sonar(fuerte) {
    if (silencio()) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      // El ritmo del cacerolazo: ta, ta, ta-ta-ta. El esporádico es más corto y bajito.
      const ritmo = fuerte ? [0, 0.3, 0.6, 0.75, 0.9] : [0, 0.15, 0.3];
      ritmo.forEach((t) => golpe(audio, audio.currentTime + 0.02 + t, fuerte ? 0.07 : 0.025));
    } catch (e) { /* sin audio: el aviso funciona igual */ }
  }
  function sacudir() { caja.classList.remove('suena'); void caja.offsetWidth; caja.classList.add('suena'); }
  window.Cacerola = {
    // Lo llama el reloj del tarrito (index.html). Devuelve false si no está a la vista.
    turno(tocaron) {
      if (caja.hidden) return false;
      sacudir();
      if (tocaron) sonar(false);
      return true;
    },
  };

  // ---------- Aviso ----------
  const enIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const sePuede = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const bytes = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

  async function pedir(ruta, cuerpo) {
    const r = await fetch(URL_AVISOS + ruta, cuerpo && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'falla');
    return d;
  }
  async function suscripcion() {
    if (!sePuede) return null;
    const registro = await navigator.serviceWorker.getRegistration('./');
    return registro ? registro.pushManager.getSubscription() : null;
  }
  const datos = (s) => { const { endpoint, keys } = s.toJSON(); return { direccion: endpoint, p256dh: keys.p256dh, auth: keys.auth }; };

  function pintar(activa) {
    boton.textContent = activa ? 'Apagar la cacerola' : '¡Que se entere la gente!';
    boton.classList.toggle('suave', activa);
    $('cacerolaTitulo').textContent = activa ? 'La cacerola está lista' : '¿Te aviso con la cacerola?';
    $('cacerolaTexto').textContent = activa
      ? 'Todos los días a las 8:00 te llega la noticia del día en este dispositivo.'
      : 'Un aviso cada mañana a las 8:00: la noticia del día y, si hay, un dato que te sirva. La apagas cuando quieras.';
    $('cacerolaProbar').hidden = !(activa && prueba);
    caja.dataset.activa = activa ? 'si' : 'no';
  }

  async function activar() {
    sonar(true);
    sacudir();
    if (!sePuede) {
      if (enIphone) { $('cacerolaPasos').hidden = false; $('cacerolaTexto').textContent = 'En iPhone, Apple solo me deja avisarte si Kairos está en tu pantalla de inicio. Son tres pasos:'; }
      else decir('Este navegador no recibe avisos. Prueba abriendo Kairos en Chrome, Firefox o Edge.');
      return;
    }
    // Primero el permiso: los navegadores lo exigen pegado al toque.
    const permiso = await Notification.requestPermission();
    if (permiso !== 'granted') {
      decir(permiso === 'denied' ? 'Los avisos están bloqueados. Si cambias de idea, actívalos en los permisos del sitio y vuelve a tocar.' : 'Sin permiso no puedo avisarte. Cuando quieras, toca de nuevo.');
      return;
    }
    await navigator.serviceWorker.register('sw.js');
    const registro = await navigator.serviceWorker.ready;
    const s = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(clave) });
    try { await pedir('', datos(s)); } catch (e) { await s.unsubscribe().catch(() => {}); throw e; }
    pintar(true);
    decir('Listo. La próxima suena a las 8:00.');
  }
  async function apagar() {
    const s = await suscripcion();
    if (s) {
      // Primero el servidor: si falla, se puede volver a intentar.
      await pedir('/borrar', { direccion: s.endpoint });
      await s.unsubscribe();
    }
    pintar(false);
    decir('Apagada. Borré la dirección de aviso de este navegador.');
  }
  async function ocupado(b, tarea) {
    b.disabled = true;
    decir('');
    try { await tarea(); } catch (e) {
      const textos = { 'sin-cupo': 'Se llenaron los cupos de la cacerola por ahora. Prueba en unos días.', 'muy-seguido': 'Muy seguido. Espera un minuto y prueba de nuevo.', 'sin-diario': 'Hoy todavía no hay diario para mandarte.' };
      decir(textos[e.message] || 'No se pudo. Revisa tu conexión y prueba de nuevo.');
    } finally { b.disabled = false; }
  }
  boton.addEventListener('click', () => ocupado(boton, caja.dataset.activa === 'si' ? apagar : activar));
  $('cacerolaProbar').addEventListener('click', () => ocupado($('cacerolaProbar'), async () => {
    const s = await suscripcion();
    if (!s) { pintar(false); return; }
    await pedir('/probar', { direccion: s.endpoint });
    decir('Mandado. Debería llegarte en unos segundos.');
  }));

  // ---------- Correo (worker/correo.js) ----------
  $('cacerolaCorreo').addEventListener('submit', async (e) => {
    e.preventDefault();
    const estado = $('cacerolaCorreoEstado');
    const campo = $('cacerolaDireccion');
    const b = $('cacerolaCorreoBtn');
    if (!campo.value.trim() || !campo.checkValidity()) { estado.textContent = 'Revisa el correo: algo no calza.'; campo.focus(); return; }
    if (!$('cacerolaAcepto').checked) { estado.textContent = 'Falta marcar que aceptas.'; $('cacerolaAcepto').focus(); return; }
    b.disabled = true;
    estado.textContent = '';
    try {
      const r = await fetch(URL_AVISOS.replace(/avisos$/, 'correo'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo: campo.value.trim(), acepta: true }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error);
      e.target.reset();
      estado.textContent = 'Te mandé un correo para confirmar. Si no lo ves, mira en spam. Sin confirmar, no te llega nada.';
    } catch (err) {
      const textos = { 'correo-invalido': 'Revisa el correo: algo no calza.', 'sin-cupo': 'Por ahora no quedan cupos por correo. Prueba otro día, o usa la cacerola.', 'muy-seguido': 'Muy seguido. Espera un minuto y prueba de nuevo.' };
      estado.textContent = textos[err.message] || 'No se pudo. Prueba de nuevo en un rato.';
    } finally { b.disabled = false; }
  });

  (async function () {
    try {
      const d = await pedir('');
      clave = d.clave;
      if (!d.abierto && !prueba) return;
      pintar(Boolean(await suscripcion().catch(() => null)) && Notification.permission === 'granted');
      $('cacerolaCorreo').hidden = !d.correo;
      if (new URLSearchParams(location.search).get('correo') === 'confirmado') $('cacerolaTexto').textContent = 'Correo confirmado. Mañana a las 8:00 te llega el diario. Si también quieres el aviso en este dispositivo, toca el botón.';
      caja.hidden = false;
    } catch (e) {
      if (prueba) { pintar(false); boton.disabled = true; decir('La cacerola no responde. Prueba en un rato.'); caja.hidden = false; }
    }
  })();
})();
