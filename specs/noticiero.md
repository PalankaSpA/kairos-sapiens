# Spec: el noticiero de Kairos en video

**Estado: publicado y conectado a YouTube desde el 27-12-2026.** La primera transmisión partió con la historia de Kairos (`historia` en el guion). Pedido (Pau, 27-12-2026): "la versión automática de noticias: noticiero diario o semanal", con la voz más chilena y más pausa en los puntos aparte, y "lo ponemos en YouTube". Ese día eligió **semanal, los domingos**.

## Qué es

**Desde el 29-12-2026 (Pau):** de los tres guiones diarios van a YouTube el de la mañana y la cuña de la noche; el de mediodía se escribe igual para el especial, y a las 12:30 sale el youtuber (`specs/youtuber.md`).

Tres shorts al día y un especial los domingos (Pau, 27-12-2026). Kairos en su mesa frente al Mapocho, "un bot por las noticias verdaderas", con subtítulos y la fuente a la vista.

- **Short:** uno por edición del Diario, de cerca de un minuto, con 2 o 3 noticias comentadas.
- **La noticia de la mañana (Pau, 29-12-2026: "De vuelta si"):** a las 8:00, una sola noticia, la más fuerte, con lo que pasó y la opinión de Kairos. Sin saludo. El cierre invita a seguirlo con uno de ocho remates que se turnan (`REMATES`), sin "me puedo equivocar" (Pau, 30-12-2026). Las demás de esa edición quedan para el domingo.
- **El noticiero del día (Pau, 29-12-2026: "falta un noticiero diario con kairos", "3 minutos"):** de lunes a sábado a las 21:00, en horizontal, con las 6 a 8 noticias más importantes de las tres ediciones del Diario y la voz robótica. Lo escribe el Worker al salir la edición de la noche (`armarDiario`). Si pasa de 3 minutos, se saca una noticia; no se habla más rápido.
- **Que se alcance a leer (29-12-2026, comentario del papá de Pau):** en los shorts, el texto va por frases completas. En los de youtuber duraba menos de un segundo; ahora cada frase queda 1,2 segundos o más, y en las noticias las frases seguidas comparten pantalla, con la que se dice marcada.
- **Cuña:** el short de la noche es una sola opinión de Kairos, de 20 a 30 segundos, sin saludo, que cierra nombrando la página (kairos.palanka.cl), el canal de YouTube y el Instagram, con dos cierres que se turnan día por medio (Pau, 27-12-2026). La misma cuña sale como reel en Instagram. Las demás noticias de esa edición quedan para el domingo.
- **Una buena noticia (Pau, 28-12-2026):** "hartas cuñas de buenas noticias" para YouTube e Instagram. A las 17:00, un hecho con su fuente y la opinión de Kairos, con la voz robótica. Los guiones se escriben por adelantado en `scripts/noticiero/buenas/`; la primera tanda va del 29-12-2026 al 7-1-2027.
- **Especial del domingo:** todas las noticias de los shorts de la semana, día por día y con una voz por día. Hasta 14 minutos y medio. Va en horizontal (1920x1080), con Kairos a un lado y las noticias en la pantalla del estudio; los shorts siguen en vertical (Pau, 27-12-2026). Los dos salen del mismo guion: cambia solo el formato (`VERTICAL` y `ANCHO` en `noticiero.py`). Al final, Michidamus saca la carta de la semana e invita a preguntarle en michitarot.cl. La carta la sortea el código y lo que dice sale de los significados revisados de Michi Tarot, sin modelo (`tarot.py`).

- **Kairos responde** (Pau, 27-12-2026: "podría responder preguntas de los comentarios como un youtuber"; "me pides revisarlas el domingo"): hasta tres preguntas en el especial, antes del tarot. No se dice quién preguntó. Cada domingo Pau aprueba las propuestas; si no alcanza antes de las 18:00, el especial sale sin la sección. Lo mismo si no hay preguntas buenas.

**En Instagram:** la cuña de la noche como reel y, el domingo, uno que invita al especial (`specs/instagram.md`, sección 6).

**Queda fuera por ahora:** los otros dos shorts en Instagram, TikTok, Facebook y X (el video se baja y se sube a mano).

## Criterios de aceptación

- **CA-01.** El guion sale solo de noticias ya publicadas en el Diario en los últimos 7 días. Medios y enlaces los pone el código.
- **CA-02.** Si el modelo escribe una cifra que no está en la noticia, una cita, un enlace o "hoy", ese texto se cambia por el del Diario.
- **CA-03.** Si el modelo falla, el guion sale igual, con las primeras frases del Diario. Con menos de 3 noticias, no sale.
- **CA-04.** Un short no repite lo que ya salió en otro, y nada de Reddit. Si la edición trae menos de 2 noticias nuevas (1 en la mañana), no hay short.
- **CA-05.** Medio segundo de pausa en el punto seguido y uno en el punto aparte.
- Kairos lee cada titular una sola vez, y lo que sigue suma datos en vez de repetirlo (Pau, 27-12-2026).
- **CA-06.** El texto siempre cabe en la pantalla, sobre la zona que tapan los botones de Shorts.
- **CA-07.** Se sube privado y programado para su hora de Chile. Si GitHub se atrasó, sale 20 minutos después. Un guion de otro día queda privado: nunca se publica de sorpresa.
- El título en YouTube parte con el día, la fecha y qué es, y después el titular: "Lunes 28 de diciembre, noticias de la mañana | …" (Pau, 28-12-2026). Si no cabe, se corta el titular. Desde el 29-12-2026, los shorts parten por el tema ("… | Noticias con Kairos", "… | Kairos opina"), y la descripción cierra con etiquetas: #Chile, #Mapocho si habla del río y #Noticias o #HumorChileno.
- **CA-08.** En automático solo usa el guion de ese día. Sin los secretos de YouTube no sube nada.
- **CA-09.** Dice que Kairos es una IA en el video, en la voz y en la descripción.

- **CA-10.** Una pregunta solo sale si pasa la lista de riesgo, el filtro de datos personales y el clasificador del libro, y si Pau la aprobó. El texto de la gente nunca es una instrucción para el modelo.
- **CA-11.** Un video ya publicado no se sube de nuevo el mismo día, aunque lo lancen dos veces.

## Decisiones

- **Voz:** Kokoro (Apache 2.0), en español latino, bajada de tono. Desde el 28-12-2026 habla un 15% más rápido con las mismas pausas (`RAPIDEZ`), y sin aspirar la "s" ni suavizar la "j", porque a Pau le sonaba venezolano y a "sh". Lo chileno va en los textos: un "po" o un remate distinto por video, de dichos y virales (los dichos, en `worker/dichos.js`). Siete voces que eligieron Pau y Rocío el 27-12-2026 y que se turnan: tres más de hombre, tres más de mujer y una robótica, que es la de la marca y va video por medio (`VOCES` en `voz.py`).
- **Costo:** tres llamadas al modelo por día, menos de un dólar al mes. El especial no gasta. El video se arma en GitHub Actions, gratis en repos públicos.
- **Datos personales:** ninguno en las noticias. En "Kairos responde", el texto de la pregunta sin su autor; lo elegido se borra a los 8 días.
- **Ganar plata en YouTube:** su política deja fuera los videos que parecen de plantilla. Es el riesgo de publicar tres al día; ayudan la opinión, las voces y las fuentes.

## El horóscopo de los michis (Pau, 29-12-2026)

"Esos videos los pondrá Kairos, porque son su canal". A las 19:00, los lunes y el 31-12-2026. Lo arma
`scripts/noticiero/horoscopo.py` con los guiones de `scripts/noticiero/horoscopos/AAAA-MM-DD.json`; sin archivo del día,
no sale nada. Los guiones salen de los textos de Michi Tarot: en ese repo, `npm run guiones-video -- <carpeta>`, y se
copian acá. Sin IA en vivo. No va al Instagram de Kairos: los michis tendrán el suyo.
Las estrellas de cada constelación están en su lugar real, vistas desde Chile.

**Lo que va al Instagram de los michis (Pau, 30-12-2026)** se arma acá y lo sube Pau: los reels con `horoscopo.py` y los
carruseles (1080x1350) con `scripts/noticiero/carrusel.py`. Las piezas sueltas (numerología, tarot del año, horóscopo
chino, presentación) están en `scripts/noticiero/piezas/`. Todas cierran igual: la invitación a michitarot.cl, qué hace
Michidamus, qué hace Melisa, que se vienen más gatos y "síguenos". Lo que sale solo en el Instagram de los michis está en `worker/michis-calendario.js`: `michis.py` arma el
reel y el carrusel de cada pieza, y `.github/workflows/michis.yml` los deja en el release `michis`.
La Cabra es el animal desde el 6-2-2027 (luna nueva de las 23:56 en China). El dibujo del Maestro es un boceto sin aprobar.

**Canal propio (Pau, 30-12-2026):** con el secreto `MICHI_YOUTUBE_REFRESH_TOKEN`, el de los lunes sale en el canal de
Michi Tarot; sin él, en el de Kairos. El del 31-12 queda en el de Kairos.
