// Los avatares de la gente, para visitas.html. Son los mismos de index.html: si cambian
// allá, se cambian acá.

const PALETA = {
  k: '#0a0a0c', S: '#46404f', s: '#2e2a38', G: '#f0d28c', g: '#c9a96e', d: '#7a6540',
  w: '#e8e0d4', x: '#9a96a8', r: '#9a2c40', R: '#6e1e2d', b: '#6e8cc8', B: '#46598f',
  v: '#8a9e8a', V: '#5a785a', c: '#8f6a45', C: '#6e5032', y: '#e6c85a', o: '#e68c3c',
  p: '#c8788c', n: '#3c2d23', m: '#3a2a1e'
};

const AVATARES = {
  gato: { nombre: 'gato', g: [
    '................', '..k........k....', '..kk......kk....', '..kok....kok....', '..koookkkook....',
    '..koooooooook...', '..kooyooyoook...', '..koooooooook...', '..kooowwoook....', '...koowwook.....',
    '....kooook......', '...kooooook.....', '..koooooooook...', '..koooooooook...', '..kkkkkkkkkkk...', '................'] },
  hongo: { nombre: 'hongo', g: [
    '................', '.....kkkkkk.....', '...kkrrrrrrkk...', '..krrwwrrrwwrk..', '..krrwwrrrwwrk..',
    '.krrrrrrrrrrrrk.', '.kkkkkkkkkkkkkk.', '....kwwwwwwk....', '....kwkwwkwk....', '....kwwwwwwk....',
    '....kwwppwwk....', '....kwwwwwwk....', '.....kkkkkk.....', '................', '................', '................'] },
  fantasma: { nombre: 'fantasma', g: [
    '................', '.....kkkkkk.....', '....kwwwwwwk....', '...kwwwwwwwwk...', '...kwwkwwkwwk...',
    '...kwwkwwkwwk...', '...kwwwwwwwwk...', '...kwwwppwwwk...', '...kwwwwwwwwk...', '...kwwwwwwwwk...',
    '...kwwwwwwwwk...', '...kwkwwkwwkk...', '...kk.kk.kk.....', '................', '................', '................'] },
  planta: { nombre: 'planta', g: [
    '................', '......kk........', '.....kvvk..kk...', '....kvVvvkkvvk..', '....kvvVvvvVvk..',
    '.....kvvkvvvk...', '......kkvkkk....', '.......kvk......', '.......kvk......', '....kkkkkkkkk...',
    '....kccccccck...', '.....kcccccck...', '.....kCccccCk...', '......kkkkkk....', '................', '................'] },
  luna: { nombre: 'luna', g: [
    '................', '......kkkk......', '....kkyyyyk.....', '...kyyyykk......', '..kyyyyk........',
    '..kyyyk.........', '.kyyyyk.........', '.kyyyyk.........', '.kyyyyk.........', '..kyyyyk........',
    '..kyyyyyk.......', '...kyyyyykk.....', '....kkyyyyyk....', '......kkkkk.....', '................', '................'] }
};

// Versiones estilizadas (línea fina) para la estética clásica.
const ORO = '#c9a96e', ORO_TENUE = '#7a6540', VERDE = '#8a9e8a', FONDO = '#141414';
function svgURL(cuerpo, color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke="${color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="24" cy="24" r="22.5" fill="${FONDO}" stroke="${color === ORO ? ORO_TENUE : '#2a352a'}"/>${cuerpo}</svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
const LINEAS = {
  gato: '<path d="M14 21 L15.5 11 L21 16 Q24 15 27 16 L32.5 11 L34 21 Q35 33 24 34 Q13 33 14 21 Z"/><circle cx="20" cy="23" r="0.9"/><circle cx="28" cy="23" r="0.9"/><path d="M24 26 L23 27 M24 26 L25 27 M11 26 L17 26.5 M11 29 L17 28 M37 26 L31 26.5 M37 29 L31 28"/>',
  hongo: '<path d="M10 25 Q11 11 24 11 Q37 11 38 25 Z"/><circle cx="18" cy="18" r="1.6"/><circle cx="28" cy="16" r="1.3"/><path d="M19 25 Q18 33 19 37 H29 Q30 33 29 25"/>',
  fantasma: '<path d="M15 37 V21 Q15 11 24 11 Q33 11 33 21 V37 L30 34 L27 37 L24 34 L21 37 L18 34 Z"/><circle cx="20.5" cy="21" r="1"/><circle cx="27.5" cy="21" r="1"/>',
  planta: '<path d="M17 30 H31 L29 39 H19 Z"/><path d="M24 30 V19"/><path d="M24 22 Q17 21 16 14 Q23 14 24 22 Z"/><path d="M24 19 Q31 18 32 11 Q25 11 24 19 Z"/>',
  luna: '<path d="M29 11 A13.5 13.5 0 1 0 33 33 A11 11 0 1 1 29 11 Z"/>'
};

const cacheSprites = {};
function pixelURL(clave, capas) {
  if (cacheSprites[clave]) return cacheSprites[clave];
  const canvas = document.createElement('canvas');
  canvas.width = 16; canvas.height = 16;
  const ctx = canvas.getContext('2d');
  for (const capa of capas) {
    capa.g.forEach((fila, y) => {
      [...fila].forEach((ch, x) => {
        if (ch === '.' || !PALETA[ch]) return;
        ctx.fillStyle = PALETA[ch];
        ctx.fillRect(x + capa.x, y + capa.y, 1, 1);
      });
    });
  }
  return (cacheSprites[clave] = canvas.toDataURL());
}

function temaActual() {
  return document.documentElement.classList.contains('tema-pixel') ? 'pixel' : 'clasico';
}
function personaURL(id) {
  const avatar = AVATARES[id] ? id : 'gato';
  if (temaActual() === 'clasico') return svgURL(LINEAS[avatar], VERDE);
  return pixelURL('persona-' + avatar, [{ x: 0, y: 0, g: AVATARES[avatar].g }]);
}
