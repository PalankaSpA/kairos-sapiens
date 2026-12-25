// Pinta lo que el Worker suma a un especial en cada edición del diario (worker/especiales.js).
// Lo usan mapocho.html y especial.html. Sin cookies ni nada de la persona.
(function () {
  const PROXY = 'https://kairos-proxy.rojasgpaulina.workers.dev/';
  const EDICION = { madrugada: 'la edición de la madrugada', mediamanana: 'la edición de media mañana', noche: 'la edición de la noche' };
  const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };
  const dia = (iso) => new Date(iso).toLocaleDateString('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'long' });
  window.KairosEspecial = {
    async cargar(slug) {
      const r = await fetch(PROXY + 'especial/' + encodeURIComponent(slug));
      if (!r.ok) throw new Error('sin-especial');
      return r.json();
    },
    cuando(datos) {
      if (!datos.actualizado) return '';
      const ed = EDICION[String(datos.edicion || '').split(':')[1]];
      return `Actualizado el ${dia(datos.actualizado)}${ed ? ', en ' + ed : ''}. Se pone al día solo en cada edición del diario.`;
    },
    // Lista de entradas: fecha, lo que pasó (contado por Kairos) y el medio enlazado. Las más
    // nuevas a la vista; si hay muchas, el resto queda plegado para no tapar lo que sigue.
    lista(entradas, visibles = 8) {
      if (entradas.length > visibles + 2) {
        const caja = el('div');
        const mas = el('details', 'mas-entradas');
        mas.append(el('summary', null, `Ver las ${entradas.length - visibles} anteriores`), this.lista(entradas.slice(visibles), Infinity));
        caja.append(this.lista(entradas.slice(0, visibles), Infinity), mas);
        return caja;
      }
      const ol = el('ol', 'cronologia');
      for (const e of entradas) {
        const li = el('li');
        li.appendChild(el('span', 'fecha', e.fecha ? dia(e.fecha) : ''));
        li.appendChild(document.createTextNode(e.texto + ' '));
        const f = el('span', 'fuente', '(');
        const a = el('a', null, e.medio); a.href = e.enlace; a.target = '_blank'; a.rel = 'noopener nofollow';
        f.append(a, ')'); li.appendChild(f);
        ol.appendChild(li);
      }
      return ol;
    },
    opina(texto) {
      const d = el('div', 'opina');
      d.appendChild(el('strong', null, 'Kairos opina, hoy'));
      d.appendChild(el('p', null, texto));
      return d;
    },
  };
})();
