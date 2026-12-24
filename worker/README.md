# kairos-proxy

El Worker de Cloudflare que conecta a Kairos con el modelo. Reemplaza al proxy anterior,
que no tenía tope y aceptaba pedidos de cualquier lado.

- Solo responde a pedidos desde `https://kairos.palanka.cl` y `https://palankaspa.github.io` (y `localhost:8000` para probar).
  Si Kairos cambia de dominio, se agrega en `ORIGENES_PERMITIDOS` de `wrangler.jsonc`.
- **Tope diario** (`TOPE_DIARIO`, 300 llamadas al día en hora de Chile). Al llegar, Kairos
  dice que vuelve mañana. Es la protección de costo: ~USD 11 al mes en el peor caso.
- Modelo: DeepSeek V4.1 Flash en Workers AI (`MODELO`), sin API key: usa la cuenta de
  Cloudflare con Workers Paid, la misma de Melisa. Cloudflare retira modelos con fecha:
  si Kairos deja de responder siempre, revisar primero eso.
- No guarda ni registra nada de la conversación. Lo único que guarda de la gente es lo que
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
node worker/test-muro.mjs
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
queda 90 días en el archivo: `GET /diario/archivo` (lista) y `GET /diario?ed=AAAA-MM-DD:edicion`.

Antes del primer deploy con el diario, crear la clave de la página de revisión (una frase
larga, de 12 caracteres o más):

    npx wrangler secret put DIARIO_CLAVE

Para probar sin esperar la mañana: entrar a `diario-admin.html` y apretar "Armar de nuevo"
(máximo 3 veces al día; cada vez es una llamada al modelo).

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
3. Probar con un aporte de $500 y ver que la barra suba.

Se cobra con la API de Orders (`POST /v1/orders`, `GET /v1/orders/{id}`). Mercado Pago avisa cada orden a `/donar/aviso`; igual el Worker le pregunta por el pago
antes de sumarlo, así que un aviso falso no cuenta. Se guarda el total del mes
(`donaciones:AAAA-MM`) y una huella de cada pago, nada de quien pagó.
