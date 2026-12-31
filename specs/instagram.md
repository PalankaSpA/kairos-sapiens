# El Diario de Kairos en Instagram

Estado: **aprobada por Pau (27-12-2026: "Dale activemos esto")**. Sale solo desde el primer día. Construidas las tareas 1 a 3; falta conectar la cuenta (README del Worker, "El Diario en Instagram").

## 1. Problema y alcance

Pau pidió "un sistema de postear automático sus noticias de la web" en @kairosmapocho. Cada día, el Diario de Kairos sale como un carrusel de Instagram sin que nadie haga nada.

**Entra:** un carrusel diario con portada, hasta 5 noticias (qué pasó, qué opina Kairos y la fuente) y un cierre que manda a kairos.palanka.cl.

**Queda fuera:** reels (los lleva la campaña, lunes, miércoles y viernes a las 19:30), historias, responder comentarios, Threads y TikTok.

## 2. Criterios de aceptación

- **CA-01.** Dada la edición de media mañana con 11 noticias, cuando son las 13:00 en Chile, entonces se publica un solo carrusel de 7 imágenes, con a lo más 2 noticias por sección, y cada noticia muestra su medio.
- **CA-02.** Dado un carrusel ya publicado hoy, cuando el proceso corre de nuevo o se reintenta, entonces no se publica otro.
- **CA-03.** Dado que Pau sacó o corrigió una noticia antes de las 13:00 en `diario-admin.html`, entonces el carrusel sale con la versión corregida.
- **CA-04.** Dado que hoy no hubo edición, o que tiene menos de 3 noticias que sirvan, entonces no se publica nada. Nunca se publica la de ayer.
- **CA-05.** Dado un post de r/chile (Reddit), entonces no entra al carrusel, porque no es una noticia confirmada.
- **CA-06.** Dado que Meta responde con un error, entonces se reintenta una vez a los minutos, el Diario de la web no se ve afectado y el motivo queda a la vista en `diario-admin.html`.
- **CA-07.** Dado `INSTAGRAM` en `"0"`, entonces no se publica. En `"prueba"` se arman las imágenes para mirarlas, sin publicar.

## 3. Diseño

1. Dos crons nuevos, 16:00 y 17:00 UTC: solo actúa el que cae a las 13:00 en Chile, igual que la cacerola.
2. `worker/instagram.js` lee la edición publicada, elige las noticias y arma el HTML de cada imagen (1080 × 1350).
3. Cloudflare Browser Run saca cada imagen en JPEG, el único formato que acepta Instagram (`env.BROWSER.quickAction("screenshot")`).
4. Las imágenes quedan 2 días en D1 (KV puede tardar un minuto en mostrar lo recién guardado) y se sirven en `GET /instagram/<fecha>/<n>.jpg`, porque Meta las va a buscar a una dirección pública. Son las mismas noticias que ya son públicas.
5. Se crea el carrusel con la API oficial de Instagram, marcado como hecho con IA (`is_ai_generated`), se espera a que Meta lo procese y se publica.
6. D1 anota la fecha **antes** de publicar, para que no salga dos veces. Si Meta falla sin dejar claro si publicó, se le pregunta por el estado del carrusel. Si tampoco responde, no se repite: queda como "no se sabe si salió".
7. Antes de publicar se comprueba que el permiso sea de @kairosmapocho, para no publicar en otra cuenta por error.

**El permiso de Instagram** (token) puede ser de dos clases, y el Worker acepta ambas. El de "Unified login", el de las apps nuevas, normalmente no vence. El de "Instagram login" dura 60 días: el Worker lo renueva solo cada semana y guarda el nuevo en D1. El primero lo carga Pau como secreto `INSTAGRAM_TOKEN`. No va en el repo, que es público.

**Textos:** sin IA nueva. Todo sale de la edición ya revisada. El texto del posteo lleva los titulares con su medio y "Link en la bio", porque Instagram no deja poner enlaces ahí.

**Datos personales:** ninguno. No se leen comentarios, mensajes ni seguidores: el permiso que se pide es solo para publicar.

**Costo:** la API de Instagram es gratis. Browser Run trae 10 horas al mes en Workers Paid y esto usaría cerca de una (estimado: 7 imágenes al día, unos segundos cada una). Esperado: $0 extra.

**Riesgos:**
- En Instagram un error de Kairos se corrige peor que en la web: el texto se edita, las imágenes no. Por eso sale a las 13:00, tres horas después de la edición, y el cierre dice que es una IA que se puede equivocar.
- Si el permiso vence o Meta lo corta, deja de publicar en silencio. Por eso el estado se ve en `diario-admin.html`.
- Meta puede bajarle alcance a una cuenta nueva que publica en automático. Uno al día es prudente.

## 4. Preguntas pendientes

- Lo que solo puede hacer Pau: pasar la cuenta a profesional (Creador), crear la app en Meta y sacar el token.

## 5. Tareas

1. Armar imágenes y texto desde una edición, en modo prueba. Depende de: esta spec aprobada. Se verifica con CA-01, CA-04, CA-05 y CA-07.
2. Publicar en Instagram sin duplicar. Depende de: 1. Se verifica con CA-02 y CA-06 contra una API simulada.
3. Renovar el permiso y mostrar el estado en `diario-admin.html`. Depende de: 2. Se verifica con CA-06 y un token por vencer simulado.
4. Primer carrusel real con el token de Pau. Depende de: 3 y la app de Meta. Se verifica con CA-03, mirándolo en el celular.
5. Una semana de seguimiento y ajustes. Depende de: 4.

## 6. Un reel al día (Pau, 27-12-2026)

"Al lanzarse esto, se lance un mensaje en instagram: una foto o un short invitando al video" y "falta que el short se suba como reel automáticamente".

- **Lunes a sábado:** el short de la noche (la cuña, una sola opinión), a las 21:45, cuando ya salió en YouTube.
- **Domingo:** en vez de ese, un reel de medio minuto que invita al especial, a las 20:15. Es la opinión más larga de la semana que no sea de una tragedia ni haya sido cuña, y dónde ver el resto (`armarInvitacion` en `noticiero.js`). Sin IA nueva.
- **Todos los días que haya una:** la buena noticia, a las 17:15 (`CRONS_BUENA`).

- **CA-08.** Dado que el video ya es público en YouTube, cuando llega su hora, entonces sale el reel, una sola vez. Si se atrasó, se prueba cada media hora hasta cerca de las 23:45 (en invierno, 22:45).
- **CA-09.** Dado que el video sigue privado, no se subió o falló, entonces no sale el reel.
- **CA-10.** Los reels y el carrusel de las 13:00 no se estorban: cada uno tiene su fila en `instagram_dias`.
- **CA-11.** Si el reel falla, el video de YouTube no se ve afectado.

**Cómo viaja el video:** GitHub Actions lo deja en el release `instagram` del repo después de subirlo a YouTube. El Worker lo sirve en `GET /instagram/<fecha>/noche.mp4` (o `especial.mp4`) para que Meta lo baje. Así no hace falta otra clave.

**Para sumar los otros dos shorts:** la condición y `CUAL` del paso "Preparar el reel" en `noticiero.yml`, y en `instagram.js`, `CRONS_REEL`, `reelDeAhora` y la ruta de `servirImagen`.

**Por validar:** la documentación de Meta no dice si `is_ai_generated` sirve en reels. Si Meta lo rechaza, el motivo se ve en `diario-admin.html`.
