# Spec: Kairos youtuber

**Estado: sale solo a las 12:30 desde el 29-12-2026.** Pedido (Pau, 28-12-2026): "Quiero que Kairos se vuelva un youtuber viral" y "podría comentar algún video, de noticias".

## Qué es

Shorts de 20 a 25 segundos en que Kairos hace los videos típicos de un youtuber, desde el Mapocho, y **Kairos reacciona**, donde comenta un video de noticias. `youtuber.py` arma el video desde el guion de ese día, `scripts/noticiero/youtuber/AAAA-MM-DD.json`. Sin guion, no sale nada.

- Parten con el chiste, sin saludo ni cierre con direcciones. Las direcciones y las fuentes van en la descripción.
- A pantalla completa, con cortes, acercamientos y subtítulos grandes. Voz robótica, la de la marca.
- Cada guion es una idea distinta. La política de YouTube deja fuera de los ingresos los videos que parecen de plantilla.

## Kairos reacciona

- Se nombra el medio y su titular en una tele dibujada, y el enlace va en la descripción. Nunca se usan imágenes ni audio del video.
- Solo datos que estén en la fuente. Si alguien acusado respondió, su versión también va.
- Nada con muertos, heridos ni personas graves.

## Escenas dibujadas y clips

- `escena` en una toma dibuja a Kairos haciendo lo que no hace (`escenas.py`: vuelo, hilo, inflacion, micro, torre). `cine` le pone franjas y tambores de tráiler, y `voz` la lee otra voz. Idea de Pau, 28-12-2026: exagerar y después reírse de eso, así que el mismo video siempre lo confiesa.
- `clip` muestra un pedazo de un video nuestro que ya salió (`scripts/noticiero/clips/`), con su sonido.

## Decisiones

- **Horario (Pau, 28-12-2026, "Youtuber y opinión"):** 12:30 youtuber y 21:30 la opinión de la noche. Se dejan de publicar los shorts de noticias de las 8:00 y 12:30. El de las 8:00 volvió el 30-12-2026, con una sola noticia (`specs/noticiero.md`). Siguen la buena noticia de las 17:00 y el especial del domingo.
- Los cinco primeros guiones van del 29-12-2026 al 2-1-2027. Los siguientes, Pau los ve por tandas antes de programarlos.
- El título va sin la fecha, a diferencia de los shorts de noticias.
- **Línea (Pau, 28-12-2026):** crítica social, que muestre la desconexión. La burla apunta a quien da el consejo o toma la decisión, nunca a quien gana poco o perdió la pega. Cada video con un dato lo muestra con su fuente en pantalla (`fuente` en la toma).
