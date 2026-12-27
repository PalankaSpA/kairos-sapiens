// La dirección fija de cada edición del Diario y de cada noticia (26-12-2026).
// La usan index.html (botón Compartir) y scripts/paginas.mjs, que escribe esas páginas.
(function (raiz) {
  // La de media mañana es la de la madrugada, que crece: comparten página, así un enlace
  // compartido a las 8:00 sigue sirviendo después.
  const NOMBRE = { madrugada: 'manana', mediamanana: 'manana' };

  function paginaDeEdicion(fecha, edicion) {
    const ed = NOMBRE[edicion] || edicion || 'manana';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '') || !/^[a-z]+$/.test(ed)) return null;
    return `diario/${fecha}-${ed}.html`;
  }
  // Sale del titular y no del id, que puede repetirse al juntar dos ediciones.
  const anclaDeNoticia = (titular) => String(titular || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60).replace(/^-+|-+$/g, '');

  const api = { paginaDeEdicion, anclaDeNoticia };
  if (typeof module !== 'undefined') module.exports = api; else raiz.KairosPaginas = api;
})(typeof window === 'undefined' ? globalThis : window);
