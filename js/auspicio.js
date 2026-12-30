// El banner fijo de abajo y el auspicio del tarrito (Pau, 24-12-2026: "que vean publicidad
// si no tienen pa donar" y "de esa que va como fija en un banner").
//
// Auspicio directo: una marca le paga a Palanka un monto fijo por un período. La imagen y
// el texto viven en este repo: no se carga nada de terceros, no se cuentan vistas ni
// toques, y no se guarda nada de quien mira.
//
// Ojo con Google AdSense: prohíbe pedir o premiar que la gente vea sus avisos ("apóyanos").
// Si un día se usa, el bloque del tarrito (#tarritoAuspicio) y el mensaje de las cookies
// (#tarritoCookies) se sacan primero.
(function () {
// Para sumar una marca, se agrega acá. Entre "desde" y "hasta" (incluidos, día de Chile)
// se muestra ella en vez de los avisos de la casa. Imagen: cuadrada, en img/auspicios/.
//   { desde: '2027-01-04', hasta: '2027-02-03', marca: 'Panadería X', texto: '…',
//     boton: 'Ver', url: 'https://…', imagen: 'img/auspicios/panaderia-x.png' }
// Texto de hasta 60 letras y botón de hasta 12, para que en el celular quede bajito.
const AUSPICIOS = [];

// Mientras no haya marca: avisos propios, uno por día. Borradores para Pau.
const DE_LA_CASA = [
  { marca: 'Michi Tarot', texto: 'Un gato flojo te lee el tarot, gratis.', boton: 'Visitar', url: 'https://michitarot.cl/michidamus', imagen: 'img/gatos/michidamus.png', pixel: true },
  { marca: 'Melisa', texto: 'Gata bruja. Te dice la verdad, con cariño.', boton: 'Visitar', url: 'https://michitarot.cl/pro', imagen: 'img/gatos/melisa.png', pixel: true },
];

const diaEnChile = (fecha) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(fecha);

function elegirAuspicio(fecha = new Date(), auspicios = AUSPICIOS) {
  const dia = diaEnChile(fecha);
  const n = Math.floor(Date.parse(dia) / 864e5);
  const vigentes = auspicios.filter((a) => a.desde <= dia && dia <= a.hasta);
  if (vigentes.length) return { ...vigentes[n % vigentes.length], pagado: true };
  return { ...DE_LA_CASA[n % DE_LA_CASA.length], pagado: false };
}

// "Un mes sin publicidad" (worker/donar.js) deja esta fecha en el dispositivo.
function sinPublicidad(ahora = Date.now()) {
  try { return Date.parse(localStorage.getItem('kairos_sin_publicidad') || '') > ahora; } catch (e) { return false; }
}

function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto) e.textContent = texto;
  return e;
}
function imagen(a) {
  const i = el('img', a.pixel ? 'auspicio-img pixel' : 'auspicio-img');
  i.src = a.imagen; i.alt = ''; i.width = 48; i.height = 48;
  return i;
}
function enlace(a, clase) {
  const l = el('a', clase, a.boton);
  l.href = a.url; l.target = '_blank';
  l.rel = a.pagado ? 'sponsored noopener' : 'noopener';
  l.setAttribute('aria-label', `${a.boton}: ${a.marca} (se abre en otra pestaña)`);
  return l;
}
const etiqueta = (a) => (a.pagado ? 'Publicidad' : 'Aviso de la casa');

function pintarBanner(a) {
  let cerrado = false;
  try { cerrado = sessionStorage.getItem('kairos_banner_cerrado') === '1'; } catch (e) { /* sin almacenamiento */ }
  if (cerrado || sinPublicidad()) return;
  const caja = el('aside', 'auspicio');
  caja.setAttribute('aria-label', etiqueta(a));
  const texto = el('p', 'auspicio-texto');
  texto.append(el('span', 'auspicio-etiqueta', etiqueta(a)), el('strong', '', a.marca), el('span', 'auspicio-frase', a.texto));
  const cerrar = el('button', 'auspicio-cerrar', '✕');
  cerrar.type = 'button';
  cerrar.setAttribute('aria-label', 'Cerrar el aviso');
  caja.append(imagen(a), texto, enlace(a, 'auspicio-enlace'), cerrar);
  document.body.appendChild(caja);
  document.body.classList.add('con-auspicio');
  // El alto real sube el botón del chat y el tarrito, para que el banner no tape nada.
  const medir = () => document.documentElement.style.setProperty('--auspicio-alto', caja.offsetHeight + 'px');
  const vigia = new ResizeObserver(medir);
  vigia.observe(caja);
  medir();
  cerrar.addEventListener('click', () => {
    vigia.disconnect();
    caja.remove();
    document.body.classList.remove('con-auspicio');
    document.documentElement.style.removeProperty('--auspicio-alto');
    try { sessionStorage.setItem('kairos_banner_cerrado', '1'); } catch (e) { /* sin almacenamiento */ }
  });
}

function pintarEnTarrito(a) {
  const caja = document.getElementById('tarritoAuspicio');
  const boton = document.getElementById('tarritoVerAuspicio');
  const detalle = document.getElementById('tarritoAuspicioDetalle');
  if (!caja || !boton || !detalle) return;
  const cuerpo = el('div', 'auspicio-tarjeta');
  const texto = el('p', 'auspicio-texto');
  texto.append(el('span', 'auspicio-etiqueta', etiqueta(a)), el('strong', '', a.marca), el('span', 'auspicio-frase', a.texto));
  cuerpo.append(imagen(a), texto, enlace(a, 'conversar-btn'));
  const nota = el('p', 'tarrito-letra');
  if (a.pagado) {
    nota.textContent = `${a.marca} paga un monto fijo por este espacio, y eso me mantiene. No cuento quién mira ni quién toca.`;
  } else {
    const correo = el('a', '', 'hola@palanka.cl');
    correo.href = 'mailto:hola@palanka.cl?subject=Auspiciar%20a%20Kairos';
    nota.append('Hoy nadie me paga por este espacio, así que se lo presté a los gatos. ¿Conoces una marca que quiera auspiciar a un filósofo cesante? Que escriba a ', correo, '.');
  }
  detalle.append(cuerpo, nota);
  boton.addEventListener('click', () => {
    detalle.hidden = !detalle.hidden;
    boton.setAttribute('aria-expanded', String(!detalle.hidden));
  });
  caja.hidden = false;
}

if (typeof document !== 'undefined') {
  const a = elegirAuspicio();
  pintarBanner(a);
  pintarEnTarrito(a);
}
if (typeof module !== 'undefined') module.exports = { elegirAuspicio, AUSPICIOS, DE_LA_CASA };
})();
