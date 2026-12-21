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
