# Spec: la cacerola (aviso de cada mañana)

**Estado: construida y escondida (`cacerola.html`), espera la prueba en teléfonos y el sí de Pau para abrirla.** El 23-12-2026 el coordinador eligió partir con el aviso al celular; Pau todavía no lo confirma. Pedido (Pau, 23-12-2026): "tenemos que hacerle un newsletter útil", "una alerta algo, pa que la gente lo vea todas las mañanas", "que diga que se entere: quiero que tenga una cacerola para avisar".

## 1. Problema y alcance

El diario de Kairos sale todos los días, pero solo lo ve quien se acuerda de entrar. La cacerola avisa cada mañana a las 8:00 de Chile con una notificación en el celular o el computador.

**Entra**
- Una notificación al día, "¡Que se entere la gente!", con la noticia del día y su medio, una frase de Kairos y, **solo si el diario trae uno**, un dato útil (algo gratis, un plazo, un corte, un trámite).
- Al tocarla se abre el diario.
- Una cajita en la portada con la cacerola pixel y el botón para activarla. Suena a cacerola al tocar el botón y, esporádicamente, por turnos con el tarrito (Pau, 23-12-2026: "ruidito de cacerola esporádico"). Nunca suenan juntos, y el botón ♪ silencia los dos.
- Apagarla desde la misma cajita, con un toque.
- En iPhone, los pasos para agregar Kairos a la pantalla de inicio.

**Queda fuera:** elegir la hora, avisar más de una vez al día y usar la cacerola para publicidad o para pedir plata.

## 2. Criterios de aceptación

- **CA-01.** Dado alguien que abre la portada, cuando no ha tocado el botón, entonces el navegador no le pide ningún permiso.
- **CA-02.** Dado un teléfono suscrito y la edición de la madrugada publicada hoy, cuando son las 8:00 en Chile, entonces recibe un aviso con noticia y medio, y al tocarlo se abre el diario. Vale en horario de verano y de invierno.
- **CA-03.** Dado que hoy no se publicó diario, cuando son las 8:00, entonces no sale ningún aviso.
- **CA-04.** Dado que el cron corre dos veces o se reintenta, entonces cada teléfono recibe un solo aviso ese día.
- **CA-05.** Dado alguien que apaga la cacerola, entonces su suscripción se borra del servidor. Si el servicio de notificaciones responde que ya no existe (404 o 410), también se borra.
- **CA-06.** Dado un diario sin nada práctico, entonces el aviso sale sin dato útil: no se inventa.
- **CA-07.** Dado un iPhone con Kairos abierto en Safari, cuando toca el botón, entonces ve cómo agregarlo a la pantalla de inicio, y no un error.

## 3. Diseño

1. **Texto del aviso.** Al armar la edición de la madrugada, Kairos entrega además `aviso: { id, frase, dato_id, dato }`. Las dos `id` tienen que ser noticias que ya pasaron el revisor; el medio lo pone el código. Si el aviso falla la revisión, se usa el titular de la primera noticia, sin dato. No suma llamadas al modelo.
2. **Suscripción.** `POST /avisos` y `POST /avisos/borrar` en `kairos-proxy`. Solo se aceptan direcciones de los servicios de Google, Apple, Mozilla y Microsoft, con límite por conexión y un tope total de suscripciones.
3. **Guardado.** Tabla nueva `avisos` en la D1 que ya existe: dirección de notificación, sus dos llaves, el día en que se activó y el último día avisado (para CA-04). Hace falta porque sin esa dirección no hay a quién avisar.
4. **Envío.** Crons a las 11:00 y 12:00 UTC; solo sigue el que cae a las 8 en Chile. Mensajes cifrados (Web Push con VAPID), en tandas. Cada tanda se marca antes de mandar: nadie recibe dos, y un envío que falla no se reintenta ese día.
5. **Sitio.** `sw.js` nuevo, que solo muestra el aviso y abre el diario: no guarda páginas, así nadie queda con una versión vieja. La cajita va en la portada, coordinada con lo que se está cambiando ahí.

**Privacidad (Ley 21.719).** Es lo primero que Kairos guardaría de un dispositivo. No es nombre ni correo, pero identifica a ese navegador, así que se trata como dato personal: se pide con un toque, se usa solo para el aviso y se borra al apagarlo. `privacidad.html` tiene que decirlo **antes** de abrirlo, incluido que el mensaje pasa cifrado por Google, Apple, Mozilla o Microsoft.

**Riesgo principal: el iPhone.** Apple solo permite estas notificaciones si la persona agregó el sitio a la pantalla de inicio (iOS 16.4 o posterior). Muchos no lo van a hacer.

**Otros límites**
- La notificación usa el sonido del teléfono: la web no permite ponerle uno propio, tampoco en iPhone.
- En algunos teléfonos el texto largo se corta: la noticia va primero y el dato útil después.
- A las 8:00 todavía no está Turno, que entra en la edición de las 10:00.

- La clave con que se firman los avisos la crea el Worker y queda en la D1, en vez de un secreto que Pau tendría que cargar.

## 4. Preguntas pendientes

1. ¿También sábados, domingos y feriados? Propuesta: sí, "todas las mañanas".

## 5. El correo (Pau, 23-12-2026)

Pau lo pidió para los dos sitios: "solo de los que tengan newsletter y se pueden ir cuando quieran", "lo mismo para el Kairos". Va con Brevo, porque el correo de Cloudflare es [solo transaccional](https://developers.cloudflare.com/email-service/reference/faq/) (una versión anterior de esta spec lo comparaba con ese precio, y estaba mal).

| | Aviso al celular | Correo |
|---|---|---|
| Qué hace la persona | Un toque. En iPhone, antes agrega Kairos a la pantalla de inicio | Escribe su correo, acepta y confirma |
| Qué se guarda | La dirección de aviso de ese navegador, en nuestra base | Su correo, en Brevo |
| Costo | $0 por mensaje | [Gratis hasta 300 al día](https://help.brevo.com/hc/en-us/articles/208580669), entre Kairos y Michi, con el sello de Brevo |

- **CA-08.** Dado alguien que se inscribe, cuando no confirma, entonces no entra a la lista.
- **CA-09.** Dada una lista con 200 inscritos, cuando llega otra persona, entonces se le dice que no quedan cupos.
- **CA-10.** Dado que el cron se repite, entonces sale un solo correo ese día. Sin diario, no sale.
- **CA-11.** Dado que falta la clave de Brevo, entonces el formulario no se muestra.

Otras fuentes: [Apple, web push](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers), [Apple, sonido propio](https://developer.apple.com/forums/thread/736399), [Brevo, doble confirmación](https://developers.brevo.com/reference/create-doi-contact).

## 6. Tareas

1. **Texto del aviso** en `diario.js`. Se verifica con `worker/test.mjs` (CA-06).
2. **Suscribir y borrar** en el Worker, con la tabla nueva. Depende de nada. Tests de direcciones no permitidas, repetidas y borradas (CA-05).
3. **Envío de las 8:00.** Depende de 1 y 2. Tests de verano, invierno, sin diario y doble ejecución (CA-02, CA-03, CA-04).
4. **Cajita, sonido y `sw.js`.** Depende de 2. Se prueba en navegador, en las dos estéticas (CA-01, CA-07).
5. **Privacidad y README.** Antes de abrirlo.
6. **Prueba real** en un Android y un iPhone, con la cajita escondida. Después se abre.
