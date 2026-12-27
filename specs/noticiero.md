# Spec: el noticiero de Kairos en video

**Estado: publicado y conectado a YouTube desde el 27-12-2026.** Pedido (Pau, 27-12-2026): "la versión automática de noticias: noticiero diario o semanal", con la voz más chilena y más pausa en los puntos aparte, y "lo ponemos en YouTube". Ese día eligió **semanal, los domingos**.

## Qué es

Un video vertical de menos de 3 minutos (sirve para YouTube Shorts y reels): Kairos en su mesa frente al Mapocho, con 7 noticias, una por día de la semana (Pau, 27-12-2026), su opinión en corto, subtítulos y la fuente a la vista.

**Queda fuera por ahora:** Instagram, TikTok, Facebook y X (el video se baja y se sube a mano), y la versión diaria.

## Criterios de aceptación

- **CA-01.** El guion sale solo de noticias ya publicadas en el Diario en los últimos 7 días. Medios y enlaces los pone el código.
- **CA-02.** Si el modelo escribe una cifra que no está en la noticia, una cita, un enlace o "hoy", ese texto se cambia por el del Diario.
- **CA-03.** Si el modelo falla, el guion sale igual, con las primeras frases del Diario. Con menos de 3 noticias, no sale.
- **CA-04.** Una noticia por día, del lunes al domingo; si al Diario le falta un día, ese día no va. Si el video pasa de 3 minutos, primero habla un poco más rápido y después saca una. A lo más tres por sección, sin repetir el mismo hecho, y nada de Reddit.
- **CA-05.** Medio segundo de pausa en el punto seguido y uno en el punto aparte.
- **CA-06.** El texto siempre cabe en la pantalla, sobre la zona que tapan los botones de Shorts.
- **CA-07.** Se sube privado y programado para las 20:00 de Chile. Si esa hora ya pasó, queda privado: nunca se publica de sorpresa.
- **CA-08.** En automático solo usa el guion de ese domingo. Sin los secretos de YouTube no sube nada.
- **CA-09.** Dice que Kairos es una IA en el video, en la voz y en la descripción.

## Decisiones

- **Voz:** Kokoro (Apache 2.0), en español latino, bajada de tono. La "s" se aspira antes de consonante y la "g" de "gente" es suave. Seis voces que Pau aprobó el 27-12-2026 y que se turnan, tres más de hombre y tres más de mujer: día por medio va la susurrada, su favorita (`VOCES` en `voz.py`).
- **Costo:** una llamada al modelo por semana. El video se arma en GitHub Actions, gratis en repos públicos.
- **Datos personales:** ninguno.
- **Ganar plata en YouTube:** su política deja fuera los videos que parecen de plantilla. Por eso es semanal y con opinión.
