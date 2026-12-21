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
- No guarda ni registra nada de la conversación.

## Publicarlo (desde el computador)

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
```

## Café para Kairos (Pau, 21-12-2026)

Cada dispositivo tiene 3 conversaciones gratis al día (las cuenta el navegador). Al
acabarse, Kairos ofrece **invitarle un café** ($990, 5 conversaciones; `CAFE` en
`index.js` y en `index.html`, borrador para Pau). El pago es Mercado Pago Checkout Pro
de Palanka; al volver, el Worker lo verifica y entrega un código `KAIROS-XXXX-XXXX`.

Para prenderlo:

1. `npx wrangler secret put MP_ACCESS_TOKEN` (Access Token de producción de Palanka).
2. `npx wrangler deploy` desde esta carpeta.
3. En `index.html`, `VENTA_ABIERTA = true`.
4. Antes: boleta y declaración con el contador de Palanka.

Sin token, `/cafe` responde `cafe-apagado` y el botón no aparece. Los códigos se pueden
regalar a mano: `npx wrangler kv key put --binding CONTADORES "codigo:KAIROS-ABCD-2345" '{"conversaciones":5}'`
(sin letras I, L, O ni números 0 y 1).
