# kairos-proxy

El Worker de Cloudflare que conecta a Kairos con el modelo. Reemplaza al proxy anterior,
que no tenía tope y aceptaba pedidos de cualquier lado.

- Solo responde a pedidos desde `https://kairos.palanka.cl` y `https://palankaspa.github.io` (y `localhost:8000` para probar).
  Si Kairos cambia de dominio, se agrega en `ORIGENES_PERMITIDOS` de `wrangler.jsonc`.
- **Tope diario** (`TOPE_DIARIO`, 300 llamadas al día en hora de Chile). Al llegar, Kairos
  dice que vuelve mañana. Es la protección de costo: ~USD 22 al mes si se llena todos los días
  con conversaciones normales, y a lo más ~USD 45 si alguien lo llena a propósito (estimado con
  los precios del 26-12-2026). Se cuenta en D1 (`cupos.js`), que es exacto; KV no servía, porque
  con muchos pedidos juntos dejaba pasar de más. Si la base falla, Kairos duerme y no gasta.
- **Límite por conexión:** 15 mensajes a Kairos por minuto, 40 pedidos por minuto en cada ruta y
  6 en lo que escribe (encuesta, votos, sugerencias, pagos). La IP se usa en el momento y no se
  guarda. También frena a quien quiera adivinar la clave de las páginas de Pau.
- Modelo: DeepSeek V4.1 Flash en Workers AI (`MODELO`), sin API key: usa la cuenta de
  Cloudflare con Workers Paid, la misma de Melisa. Cloudflare retira modelos con fecha:
  si Kairos deja de responder siempre, revisar primero eso.
- **Capturas:** la persona puede subir una imagen y Kairos opina. La lee el mismo modelo. El
  sitio la achica antes de mandarla; cuesta a lo más ~1.000 tokens más por mensaje (~USD 0,0003)
  y cada mensaje sigue contando como una llamada del tope. Va una sola imagen por pedido.
- No guarda ni registra nada de la conversación, tampoco las capturas. Lo único que guarda de la gente es lo que
  deja en la encuesta y en el muro, que es público.

## Publicarlo

Se publica solo: fusionar a `main` lo despliega (Cloudflare Workers Builds, raíz `worker`). El
id del KV de Michi va en la variable de build `MICHI_KV_ID`. Para hacerlo a mano:

```
cd worker
npx wrangler login      # solo la primera vez
npx wrangler deploy
```

Queda en la misma URL de siempre (`kairos-proxy.rojasgpaulina.workers.dev`), así que el
sitio no cambia. El contador (KV) se crea solo en el primer deploy.

## Probarlo

```
node worker/test.mjs
node worker/test-cupos.mjs
node worker/test-muro.mjs
node worker/test-ayuda.mjs
node worker/test-avisos.mjs
node worker/test-correo.mjs
node worker/test-tema-propio.mjs
node worker/test-linea.mjs
node worker/test-noticiero.mjs
node worker/test-preguntas.mjs
node scripts/test-paginas.mjs
```

## El diario de Kairos

Tres ediciones al día (`EDICIONES` en `diario.js`; crons en UTC en `wrangler.jsonc`):

| Edición | Chile (verano) | Qué trae |
|---|---|---|
| Madrugada | 6:30 | Entre 6 y 8 noticias comentadas |
| Media mañana | 10:00 | La de la madrugada, con lo nuevo arriba (marcado "Nuevo"; ahí entran Turno y los que publican pasadas las 7:30) |
| Noche | 20:00 | Solo lo nuevo del día, con un Kairos más cansado y filosófico |

En invierno (UTC-4) todo sale una hora antes. Para sumar una edición, se agrega a
`EDICIONES` y su cron a `wrangler.jsonc`.

Cada edición se publica sola si salió bien (al menos 3 noticias revisadas, o 1 nueva en la
de media mañana); si no, queda la anterior. Pau puede corregirla después en
`diario-admin.html`. El sitio muestra la última publicada (`GET /diario`), y cada edición
queda para siempre en el archivo (Pau, 25-12-2026): unos 11 MB al año en el KV, que trae 1 GB
incluido. `GET /diario/archivo` (lista, de a 180; con `?antes=AAAA-MM-DD:edicion`, las que siguen) y `GET /diario?ed=AAAA-MM-DD:edicion`.

Cada edición tiene además una página fija en `diario/` (para Google y para compartir), que
escribe `scripts/paginas.mjs` con `.github/workflows/paginas.yml` un rato después de cada
edición. Las de los últimos 10 días se rehacen solas; si se corrige o se quita algo más viejo,
en GitHub: Actions, "Páginas del Diario", Run workflow, con "todo" marcado.

Antes del primer deploy con el diario, crear la clave de la página de revisión (una frase
larga, de 12 caracteres o más):

    npx wrangler secret put DIARIO_CLAVE

Para probar sin esperar la mañana: entrar a `diario-admin.html` y apretar "Armar de nuevo"
(máximo 3 veces al día; cada vez es una llamada al modelo).

**Para no repetir noticias** hay dos filtros: `mismaNoticia` compara palabras con lo publicado hoy y
ayer, y `sacarRepetidas` le pregunta al modelo por las ya elegidas ("¿esto ya lo contamos?"). La
pregunta gasta una llamada de `TOPE_DIARIO` por edición; sin cupo, la edición sale igual. Lo que saca
se ve en `diario-admin.html`.

## Las reflexiones (`reflexiones.js`)

`reflexiones/`, spec en `specs/reflexiones.md`. Una llamada al modelo por reflexión, dos si la primera no pasa la revisión.

- **La de la semana** se escribe y publica sola el miércoles con la edición de la madrugada (si falla, jueves o viernes).
- **Desde algo que alguien dijo:** `diario-admin.html`, sección Reflexiones. Kairos propone, Pau corrige y publica.
- **Escritas a mano:** se suman a `reflexiones/escritas.json`. Con fecha futura, salen ese día.
- **Quitar una:** en `diario-admin.html`; las escritas a mano, borrándolas del archivo.
- Las páginas las escribe `scripts/paginas.mjs`, igual que las del Diario.

## La línea de tiempo (`linea.js`)

`linea.html`, spec en `specs/linea-de-tiempo.md`. Se guarda para siempre en D1 (`kairos-muro`, tablas
`linea_*`, que crea el Worker).

- Después de la edición de la noche, Kairos elige hasta 2 hechos de las noticias publicadas ese día.
  Si un día falla, se reintenta en las ediciones siguientes, hasta 3 días.
- **Avisos del público:** si el enlace es de un medio de la lista (`MEDIOS`) y la nota los respalda,
  quedan en espera. Se leen en `GET /linea/espera` y entran solo con el sí de Pau: se anota el id en
  `linea-decisiones.js` (por pull request) o se publica en `linea-admin.html`. A lo más
  `TOPE_LINEA_DIARIO` revisiones y 10 en espera nuevos al día. No se guarda lo que
  escribió la persona.
- **Historias largas:** los pasos de un mismo caso son una sola entrada (tablas `linea_casos` y
  `linea_extra`). Con `?todo=1` vienen sueltos. **Repetidos:** otra nota sobre lo mismo se suma como
  fuente (`linea_fuentes`). **Fecha:** la del hecho si la nota la dice; si no, la de la nota.
- Para sacar un hecho, corregirlo o soltarlo de un caso: `linea-admin.html`, con la clave del diario.
  Lo escondido no vuelve a entrar. Las correcciones se ven en la línea, con fecha y motivo; también se
  pueden anotar en `linea-decisiones.js`.
- **Antes de mí (`pasado.js`):** la persona pide un tema, el Worker busca el artículo en Wikipedia en
  español y Kairos elige entre las frases que traen un año. El código comprueba el año y las cifras.
  Quien la pide la ve al tiro; en la lista pública entra con el sí de Pau, igual que los avisos.
  Se muestra con `PASADO_ABIERTO` en `"1"`; antes, en `linea.html?prueba=1`.
  A lo más `TOPE_PASADO_DIARIO` nuevas al día. Un tema ya pedido no gasta IA.
- Kairos recibe en cada conversación los últimos 6 hechos y hasta 4 que calcen con lo que se habla.
- **Respaldo:** cada lunes, `.github/workflows/respaldo.yml` copia el Diario y la línea a la rama
  `archivo`. Se puede correr a mano en la pestaña Actions.

## La cacerola (`avisos.js`, `push.js`)

Un aviso al día, a las 8:00 de Chile, con la noticia del día y, si hay, un dato útil. Spec en
`specs/cacerola.md`. El texto lo escribe Kairos al armar la edición de la madrugada; si ese día
no se publicó diario, no sale aviso.

- **Crons:** 11:00 y 12:00 UTC. Solo manda el que cae a las 8:00 en Chile (verano o invierno).
- **Clave de envío:** la crea el Worker solo, la primera vez, y queda en la base (`avisos_clave`).
  No hay que cargar nada. Si se borra, todos tienen que volver a activar la cacerola.
- **Parte en prueba:** está solo en `cacerola.html`, que tiene un botón para mandarse el aviso de
  hoy. Para mostrarla en la portada, `AVISOS_ABIERTOS` pasa a `"1"` en `wrangler.jsonc`.
- **Ruidito:** en la portada suena por turnos con el tarrito, y el botón ♪ silencia los dos.
- `TOPE_AVISOS`: cuántos dispositivos pueden activarla (3.000).

Antes de abrirla, probar en un Android y en un iPhone (en iPhone, agregando `cacerola.html` a la
pantalla de inicio).

## El Diario en Instagram (`instagram.js`)

Un carrusel al día en @kairosmapocho, a las 13:00 de Chile, con hasta 5 noticias de la edición
publicada. Spec en `specs/instagram.md`. No usa IA: las imágenes las saca Browser Run desde HTML.

- **Conectar la cuenta** (una vez):
  1. En la app de Instagram, pasar la cuenta a profesional, tipo Creador.
  2. En [developers.facebook.com](https://developers.facebook.com/apps), crear una app con el caso
     de uso "Manage messaging & content on Instagram", conectada al portafolio de Palanka. No hay que
     pedir revisión: es para la cuenta propia.
  3. En la app: Use cases, Customize, "API setup with Unified login" (o "with Instagram login", si es
     la que aparece). Crear la configuración desde la plantilla, agregar la cuenta (acepta la invitación
     de Tester en instagram.com, desde un navegador) y "Generate token". El Worker acepta las dos clases.
  4. En Cloudflare: Workers, `kairos-proxy`, Settings, Variables and Secrets, agregar el secreto
     `INSTAGRAM_TOKEN` con ese texto. No va en el repo ni en un chat.
  5. En `diario-admin.html`, "Probar la conexión". Si dice que falta, llenar `INSTAGRAM_ID`.
- **Mirar o publicar a mano:** `diario-admin.html`, sección Instagram. "Ver cómo queda hoy" no publica.
- **El permiso:** el de Unified login normalmente no vence. El de Instagram login dura 60 días y el
  Worker lo renueva cada semana y guarda el nuevo en D1. Si deja de servir, se genera otro en la app de Meta y se cambia el secreto.
- **No sale dos veces:** `instagram_dias` tiene una fila por día. "dudoso" quiere decir que Meta no
  confirmó: hay que mirar en Instagram antes de insistir.
- **Un reel al día:** el short de la noche a las 21:45 y, el domingo, uno que invita al especial a las
  20:15. Solo si su video ya está en YouTube. El archivo lo deja `noticiero.yml` en el release
  `instagram` del repo. Spec, sección 6.
- **Los reels de la campaña:** se anotan en `programados.js` con su fecha y salen a las 19:30.
- **Apagarlo:** `INSTAGRAM` en `"0"` en `wrangler.jsonc`, o borrar el secreto.

## El Instagram de los michis (`michis.js`)

Un reel o un carrusel al día, a las 18:10 de Chile (o a la `hora` anotada), según `michis-calendario.js`. Va aparte del de Kairos:
otro permiso, otras tablas (`michis_*`) y otra cuenta. Pau aprobó el calendario el 30-12-2026; sale apenas esté conectada la cuenta.

- **Conectar la cuenta** (una vez), con la misma app "Kairos Diario" de Meta:
  1. Pasar la cuenta de los michis a profesional, tipo Creador.
  2. En la app: Use cases, Customize, "API setup with Unified login", "Generate access tokens", "Add
     account". Aceptar la invitación de Tester en instagram.com, con la cuenta de los michis abierta.
  3. "Generate token" en la fila de los michis, y guardarlo en Cloudflare, Worker `kairos-proxy`, como
     Secret `MICHI_INSTAGRAM_TOKEN`. No va en el repo ni en un chat, y no se toca `INSTAGRAM_TOKEN`.
  4. En `wrangler.jsonc`, el usuario en `MICHI_INSTAGRAM_CUENTA`, sin @. Después, en `diario-admin.html`,
     "Probar la conexión de los michis": no publica nada.
  5. `MICHI_INSTAGRAM` en `"1"` (ya está).
- **Sumar algo:** su guion en `scripts/noticiero/piezas/` y una línea y un texto en `michis-calendario.js`. Al
  fusionar, `michis.yml` arma los archivos. A lo más 10 imágenes por carrusel: es el límite de Meta.
- **No repite** lo que Pau ya subió a mano con el mismo texto.
- **Uno que falló** se reintenta media hora después y no se recupera después.
- **Apagarlo:** `MICHI_INSTAGRAM` en `"0"`.

## El noticiero en video (`noticiero.js`)

Tres shorts al día (8:00, la noticia de la mañana; 12:30, el youtuber; 21:30, la opinión de la noche) y un especial los domingos. Spec en `specs/noticiero.md`.

- **Los shorts:** al salir cada edición del Diario, el Worker elige hasta 3 noticias que no hayan
  salido en otro short y deja el guion en `GET /noticiero?corto=AAAA-MM-DD:edicion`. Los tres
  guiones sirven para el especial, pero solo el de la noche va a YouTube, a las 21:30 (Pau, 28-12-2026).
- **El noticiero del día:** con la edición de la noche, el Worker elige lo más importante del día y lo deja en
  `GET /noticiero?corto=AAAA-MM-DD:diario`. Sale de lunes a sábado a las 21:00, en horizontal, de hasta 3 minutos.
- **El especial del domingo:** a las 11:00 (10:00 en invierno) el Worker junta los shorts de la
  semana, sin volver a usar el modelo, en `GET /noticiero`. Sale a las 20:00, con capítulos por día.
  Dura a lo más 14 minutos y medio: YouTube pide verificar el teléfono del canal para pasar de 15
  (`MAXIMO_ESPECIAL_S` en `scripts/noticiero/noticiero.py`). Con menos de 4 días de shorts, sale una
  selección de una noticia por día.
- **Kairos responde** (`preguntas.js`): el domingo a las 11:00 junta preguntas de la semana (comentarios de YouTube y
  libro de visitas), las filtra y deja hasta tres con su respuesta en `GET /noticiero/preguntas`. Pau las aprueba y se
  lanza `noticiero.yml` con `cual=domingo`, `subir`, `publicar` y `preguntas=1,3`. Sin aprobación, a las 18:00 el
  especial sale solo, sin la sección. Para leer YouTube hace falta el secreto `YOUTUBE_CLAVE`: una clave de API de
  Google Cloud limitada a YouTube Data API v3. Sin ella, solo se lee el libro. `GET /noticiero/youtube` dice si la clave
  funciona y cuántos comentarios hay en la semana, sin mostrarlos.
- **Una cuña pedida:** un guion en `scripts/noticiero/cunas/AAAA-MM-DD.json` sale esa noche en vez de la automática.
- **Una buena noticia al día:** un guion en `scripts/noticiero/buenas/AAAA-MM-DD.json` sale ese día a las 17:00 en YouTube y a las 17:15 como reel. Si no hay uno para hoy, no sale nada. Para sacar o cambiar una, se borra o edita su archivo antes de las 16:00.
- **Kairos youtuber:** un guion en `scripts/noticiero/youtuber/AAAA-MM-DD.json` sale ese día a las 12:30. Lo arma
  `youtuber.py`. Si no hay uno para hoy, no sale nada. Spec en `specs/youtuber.md`.
- **El tarot de los michis**, al final del especial: `scripts/noticiero/tarot.py`. Si cambian los significados en Michi
  Tarot, `python3 scripts/noticiero/traer-cartas.py ../michi-tarot`.
- **A la hora justa:** los horarios de GitHub se atrasan horas. Con el secreto `GITHUB_LANZADOR` en
  Cloudflare, el Worker lanza el video (y las páginas del Diario) apenas escribe el guion; los
  horarios de GitHub quedan de respaldo y no repiten un video ya subido. Es un "fine-grained token"
  de GitHub, dueño PalankaSpA, solo este repositorio, con un permiso: Actions, Read and write.
- **La voz** es Kokoro, gratis, y corre en Actions. Los videos quedan para bajar 30 días ahí mismo,
  en "Noticiero en video". Sin los secretos de YouTube no se sube nada.
- **Las horas** de publicación están en `scripts/noticiero/youtube.py`. Si GitHub se atrasa, el video
  sale 20 minutos después de subirse. Cuántas noticias lleva cada short: `POR_CORTO`.
- **Corregir cómo suena una palabra:** `scripts/noticiero/pronunciacion.txt`.
- **Probarlo:** `diario-admin.html`, "Escribir el guion ahora", y después Actions, "Noticiero en
  video", Run workflow. Sin marcar "Subirlo a YouTube" no se publica nada; si se marca, queda
  privado, y solo con "que salga público" se programa para su hora de ese día.
- **Apagarlo:** Actions, "Noticiero en video", Disable workflow.

**Conectar YouTube** (una vez, con la cuenta dueña del canal):
1. En [console.cloud.google.com](https://console.cloud.google.com), crear un proyecto y activar "YouTube Data API v3".
2. En Google Auth Platform, configurar la app como External y pasarla a **In production** ("Publish
   app"). En "Testing" el permiso vence a los 7 días y el noticiero siguiente fallaría. No hace falta
   verificarla: al dar el permiso, Google avisa que no está verificada y se sigue igual, porque es propia.
3. Crear un cliente OAuth de tipo "Web application", con `https://developers.google.com/oauthplayground`
   como "Authorized redirect URI".
4. En [OAuth Playground](https://developers.google.com/oauthplayground), engranaje, "Use your own OAuth
   credentials". Autorizar `https://www.googleapis.com/auth/youtube.upload`, elegir el canal de Kairos
   y tocar "Exchange authorization code for tokens".
5. En GitHub: Settings, Secrets and variables, Actions, crear `YOUTUBE_CLIENT_ID`,
   `YOUTUBE_CLIENT_SECRET` y `YOUTUBE_REFRESH_TOKEN`. No van en el repo ni en un chat.

**El canal de Michi Tarot** (Pau, 30-12-2026) usa el mismo cliente OAuth: solo se repite el paso 4, eligiendo el
canal de Michi Tarot (https://www.youtube.com/@MichiTarotcl), y ese permiso se guarda como `MICHI_YOUTUBE_REFRESH_TOKEN`. Sin ese secreto, el horóscopo
de los lunes sigue saliendo en el canal de Kairos.

## El diario por correo (`correo.js`)

El diario completo, a las 8:00, para quien se inscriba. Se manda con [Brevo](https://www.brevo.com),
que guarda los correos: aquí no queda ninguno. Está apagado hasta hacer esto, una sola vez:

1. Crear la cuenta en Brevo (la misma sirve para Michi Tarot, con otra lista).
2. En Brevo, agregar el remitente (por ejemplo `kairos@palanka.cl`) y verificar el dominio
   `palanka.cl` con los registros DNS que pide, en Cloudflare. Sin eso, cae en spam.
3. Crear una lista "Kairos" y anotar su número.
4. Crear una plantilla de confirmación activa, con la etiqueta `optin` y un botón que apunte a
   `{{ params.DOIurl }}`. Anotar su número.
5. Llenar `BREVO_LISTA`, `BREVO_PLANTILLA` y `CORREO_DE` en `wrangler.jsonc`, y cargar la clave en
   Cloudflare: `npx wrangler secret put BREVO_API_KEY`. Si Brevo restringe la clave por IP, hay
   que desactivarlo: el Worker no tiene una IP fija.

El plan gratis manda 300 correos al día entre los dos sitios, con el sello de Brevo. Por eso hay
tope de inscritos (`TOPE_CORREO`, 200) y de confirmaciones al día (`TOPE_CONFIRMACIONES`, 30).

## El libro de visitas (por dentro, "muro")

Mensajes cortos entre la gente (`visitas.html`, código en `muro.js`, spec en `specs/muro.md`).
Se guardan en D1 (`kairos-muro`) y se borran a los 30 días, con el mismo cron del diario.

- La base se crea sola en el primer `npx wrangler deploy` (wrangler 4.45 o posterior;
  `npx wrangler@latest deploy` si reclama). Las tablas las crea el Worker.
- Usa la misma clave del diario (`DIARIO_CLAVE`).
- **Abierto desde el 23-12-2026:** la portada muestra los últimos 3 mensajes. Se abre, se pausa
  y se revisa lo dudoso en `visitas-admin.html`.
- `MURO_MODO`: `filtro` (lo limpio sale solo) o `aprobacion` (todo espera a Pau).
- `TOPE_MURO_DIARIO`: 200 mensajes al día, aparte del tope de conversaciones.
- Un mensaje con 2 reportes se esconde solo, salvo que Pau ya lo haya aprobado.

Antes de abrirlo, probar en `visitas.html` un mensaje bueno, uno con teléfono y uno pesado: el
filtro de verdad (el modelo) solo se puede probar con el Worker publicado.

## El tarrito y "un mes sin publicidad" (`donar.js`)

Barra del mes en la portada ("Para mantener al sucucho y a los cuchos"), en dos tramos
seguidos: que se pague solo (`META_MES`) y, después, cafecitos para la creadora
(`META_CAFECITOS`). Se paga con Mercado Pago (Checkout Pro, cuenta de Palanka SpA):

- **Tarrito:** aporte voluntario de $500, $1.000, $3.000 o $5.000 (`MONTOS_TARRITO`).
- **Un mes sin publicidad:** venta de $1.000, con boleta. Apagada hasta que haya
  publicidad: se prende con la variable `SIN_PUBLICIDAD_ABIERTA = "1"`.

El tarrito está prendido (al 24-12-2026). Se apaga si se borra el secreto `MP_ACCESS_TOKEN`.
Para prenderlo de nuevo:

1. En Mercado Pago (cuenta de Palanka): Tus integraciones → crear aplicación (Checkout
   Pro) con **Tipo de API: API de Orders** (la de Preferences se va a descontinuar) →
   Credenciales de producción → copiar el **Access Token** (empieza con `APP_USR-`).
2. En Cloudflare: Workers → kairos-proxy → Settings → Variables and Secrets → Add →
   tipo **Secret**, nombre `MP_ACCESS_TOKEN`, pegar el token → Deploy. (No pegarlo en
   ningún chat ni en el repo.)
3. En la misma aplicación: Webhooks → Configurar notificaciones → modo productivo, URL
   `https://kairos-proxy.rojasgpaulina.workers.dev/donar/aviso`, evento **Order (Mercado Pago)**.
   Así un pago cuenta aunque la persona cierre la pestaña antes de volver.
4. Probar con un aporte de $500 y ver que la barra suba. No sirve pagar con la misma cuenta de
   Mercado Pago que cobra (la de Palanka): hay que usar otra cuenta o una tarjeta.

Si no abre el pago, `POST /donar` responde un `motivo` con el número y los códigos de error de
Mercado Pago (por ejemplo `401`: token malo; `400 property_value`: pedido mal armado).

Se cobra con la API de Orders (`POST /v1/orders`, `GET /v1/orders/{id}`). Mercado Pago avisa cada orden a `/donar/aviso` (paso 3); igual el Worker le pregunta por el pago
antes de sumarlo, así que un aviso falso no cuenta. Se guarda el total del mes
(D1, `donaciones_mes`) y una huella de cada pago, nada de quien pagó. Se suman en una sola
operación: el mismo pago no cuenta dos veces aunque la persona vuelva justo al llegar el aviso.

## El tema propio (`tema-propio.js`)

La persona escribe un tema y Kairos se lo pone al día en las tres ediciones. 7 días de prueba sin
tarjeta y después un pase de $1.000 por 30 días, que no se renueva solo. Spec en
`specs/tema-propio.md`. Sin cuentas: se abre con un código `TEMA-XXXX-XXXX-XXXX`, del que se
guarda solo la huella.

- `TEMA_PROPIO`: `"0"` apagado; `"prueba"` solo en `tema-propio.html`, sin enlaces (así parte);
  `"1"` enlazado desde `temas.html`. Apagado, quien ya tiene un tema lo sigue leyendo, pero deja
  de actualizarse.
- `TEMA_PROPIO_PAGO`: `"1"` permite comprar el pase. Parte en `"0"`.
- Topes: `TOPE_PRUEBAS_DIARIO` (5), `TOPE_PREVIAS_DIARIO` (100) y `TOPE_TEMAS_PROPIOS` (100
  vigentes a la vez).
- Se guarda en D1 (`kairos-muro`, tablas `temas_*`) y se borra 30 días después de vencer.

Para abrir el cobro: tener resuelta la boleta, poner `TEMA_PROPIO_PAGO` en `"1"`, pagar un pase de
verdad desde `tema-propio.html` y ver que sume 30 días. Recién ahí, `TEMA_PROPIO` en `"1"`.

Si alguien pide la devolución, se hace desde Mercado Pago con el número de operación. El pase no se
corta solo: devolver la plata no toca el tema.

## El banner y los auspicios (`js/auspicio.js`)

Banner fijo abajo en la portada y "Mira el aviso de hoy" en el tarrito, para quien no puede
donar. Auspicio directo: la marca le paga a Palanka un monto fijo, sin rastreo ni conteos.

- **Sumar una marca:** subir su imagen cuadrada a `img/auspicios/` y agregarla a
  `AUSPICIOS` con `desde` y `hasta`. Sin marca vigente salen los avisos de la casa.
- **Al entrar la primera marca** se puede prender la venta de "un mes sin publicidad"
  (`SIN_PUBLICIDAD_ABIERTA = "1"`): el banner ya respeta a quien la compró.
- **Google AdSense** prohíbe pedir o premiar que la gente vea sus avisos. Si se usa, hay
  que sacar antes el aviso del tarrito.
