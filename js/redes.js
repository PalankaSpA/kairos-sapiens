// Redes de Kairos (Pau, 27-12-2026). Una sola lista para todas las páginas: para sumar una
// red, agrega una línea aquí cuando su dirección esté confirmada. Son enlaces simples, sin
// botones ni scripts de las redes, para que nadie quede rastreado al entrar al sitio.
(function () {
  const REDES = [
    { nombre: 'YouTube', url: 'https://www.youtube.com/@kairosmapocho' },
    { nombre: 'Instagram', url: 'https://www.instagram.com/kairosmapocho/' },
    // Pendientes (Pau las está creando): Facebook, TikTok, Threads, X.
  ];
  function pintar() {
    document.querySelectorAll('footer').forEach((pie) => {
      if (pie.querySelector('.redes-kairos')) return;
      const p = document.createElement('p');
      p.className = 'redes-kairos';
      p.style.margin = '0 0 0.5rem';
      p.append('Sígueme en ');
      REDES.forEach((r, i) => {
        // "y" pasa a "e" antes de un sonido i: "YouTube e Instagram".
        if (i) p.append(i < REDES.length - 1 ? ', ' : /^h?i(?![aeouáéóú])/i.test(r.nombre) ? ' e ' : ' y ');
        const a = document.createElement('a');
        a.href = r.url; a.textContent = r.nombre; a.rel = 'me noopener'; a.target = '_blank';
        p.appendChild(a);
      });
      pie.prepend(p);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pintar); else pintar();
})();
