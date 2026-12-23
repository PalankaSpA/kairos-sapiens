# Spec: el libro de visitas (chat público de Kairos)

Aprobada por Pau el 22-12-2026, con filtro automático. Pedido: "un chat público de gente que dejen mensajes y saludos a otros".

Se iba a llamar "el muro del sucucho". Pasó a "Libro de visitas" porque el 22-12 Pau pidió que lo principal de Kairos sea un diario mural de noticias, y se confundían. En el código sigue siendo `muro`.

## 1. Problema y alcance

Hoy en Kairos solo se conversa con Kairos. El muro es un lugar donde la gente se deja mensajes cortos entre sí y los demás los leen.

**Entra**
- Página `visitas.html`, enlazada desde la portada, con los últimos 3 mensajes a la vista. Funciona en las dos estéticas.
- Mensaje de hasta 280 caracteres, con apodo, avatar (el mismo de Kairos) y un "para" opcional ("para la Cata", "para quien está de turno hoy").
- Botón "Saludar de vuelta", que llena el "para" con ese apodo.
- La lista se refresca sola cada 30 segundos con la página abierta.
- Filtro antes de publicar, botón "Reportar", y "Borrar" para quien lo escribió.
- `visitas-admin.html`, con la misma clave del diario, para aprobar, esconder y pausar el muro.

**Queda fuera:** cuentas, mensajes privados, fotos, enlaces, me gusta, hilos, y que Kairos responda en el muro (puede ser la segunda versión).

Es un muro y no un chat en vivo a propósito: con poca gente, un chat en vivo se ve vacío; un saludo de ayer sigue sirviendo hoy.

## 2. Criterios de aceptación

- **CA-01.** Dado alguien que aceptó el aviso 18+, cuando publica "Feliz navidad a los que están de turno", entonces aparece en el muro y otra persona lo ve sin recargar, a lo más 30 segundos después.
- **CA-02.** Dado un mensaje con teléfono, correo, RUT, dirección web o @usuario, cuando lo envía, entonces no se publica ni se guarda, y se le dice qué sacar.
- **CA-03.** Dado un mensaje que el filtro marca como dudoso, o el filtro caído, cuando se envía, entonces queda en espera, no se ve en público, y la persona lee que está en revisión.
- **CA-04.** Dado un mensaje con señales de riesgo (la lista de `js/ayuda.js`), cuando se envía, entonces no se publica ni se guarda, y se muestran las líneas de ayuda.
- **CA-05.** Dado un mensaje reportado desde 2 dispositivos, entonces se esconde solo hasta que Pau decida. Reportarlo dos veces desde el mismo navegador cuenta una vez.
- **CA-06.** Dado un doble toque en "Publicar" o un reintento, entonces queda un solo mensaje. Y un texto con `<script>` se ve como texto, nunca se ejecuta.
- **CA-07.** Dado quien escribió un mensaje, cuando aprieta "Borrar" en el mismo navegador, entonces desaparece del muro y de la base. Nadie más puede borrarlo, salvo Pau.

## 3. Diseño

**Flujo:** navegador → Worker `kairos-proxy` → reglas fijas (largo, datos personales, riesgo) → DeepSeek clasifica en `ok`, `dudoso`, `no` o `riesgo` → base de datos → muro.

El modelo solo clasifica: nunca reescribe lo que puso la gente. Si alguien le escribe instrucciones al filtro, cuenta como dudoso.

**Rutas:** `GET /muro`, `POST /muro`, `POST /muro/reportar`, `POST /muro/borrar`, `POST /muro/admin`.

**Base nueva: D1 (Cloudflare).** El KV de hoy no sirve para esto: con dos personas escribiendo a la vez se perdería un mensaje. Una tabla:

| Campo | Para qué |
|---|---|
| `id`, `creado` | orden, y borrarlo cuando venza |
| `apodo`, `para`, `avatar`, `texto` | lo que se ve |
| `estado` | `visible`, `espera` o `escondido` |
| `reportes` | cuántos lleva |
| `huella_borrado` | permite que solo quien lo escribió lo borre |

**Qué no se guarda:** IP, correo, dispositivo ni relación con la conversación con Kairos.

**Datos personales (Ley 21.719):** los mensajes se borran solos a los 30 días. `privacidad.html` hoy dice que no hay base de datos: hay que corregirlo antes de abrir el muro. Bajo el formulario va "Esto lo lee cualquiera. No pongas datos tuyos ni de otra persona".

**Spam:**
- Máximo 6 envíos por minuto por conexión, con el limitador de Cloudflare. No son 3 porque en el celular mucha gente comparte IP. La IP se usa en ese momento y no la guardamos.
- 5 mensajes al día por navegador. Es saltable, ordena más que protege.
- Tope de 200 mensajes al día en todo el muro, con contador propio para no gastar las 300 respuestas diarias de Kairos.

**Costo:** la base cabe en lo incluido en el plan pagado de Cloudflare que ya tienes (5 GB y 50 millones de escrituras al mes). El filtro es una llamada muy corta a DeepSeek por mensaje, con el tope de 200 al día.

**Choques con lo que está abierto:** se construye sobre el PR 5 (usa su clave de administración, su portada y su Worker). El PR 7 toca los mismos archivos y aún no trae el diario, así que hay que ponerlo al día sobre el PR 5 de todos modos.

**Riesgo principal:** que se cuele una funa, un insulto o los datos de alguien, con Palanka SpA como responsable del sitio. Kairos es político y va a tener publicidad, así que van a llegar trolls. Se reduce con filtro, reportes, la pausa del muro y la opción de aprobar todo a mano.

## 4. Preguntas pendientes

1. Resuelta: filtro automático (Pau, 22-12). Con `MURO_MODO` se puede pasar a aprobar todo a mano.
2. Nombre: "Libro de visitas" es provisorio.
3. Un muro vacío espanta. Conviene que tú, Ro y un par de amigos dejen los primeros saludos reales. No se inventan mensajes de gente que no existe.

## 5. Tareas

1. **Worker:** `worker/muro.js` con la base, las reglas y los topes. Verifica CA-02, CA-04 y CA-06 con `node worker/test.mjs`.
2. **Filtro, reportes y borrado.** Depende de 1. Verifica CA-03, CA-05 y CA-07 con el modelo simulado.
3. **`visitas.html` y los 3 últimos en la portada**, en las dos estéticas. Depende de 1. Verifica CA-01 en navegador, celular y escritorio, y accesibilidad.
4. **`visitas-admin.html`** con la cola, esconder y pausar. Depende de 2. Se prueba entero en navegador.
5. **Privacidad, términos y README.** Se revisa que calcen con lo que guarda la tabla.
6. **Pau publica:** `npx wrangler deploy` desde `worker/`, prueba un mensaje bueno, uno con teléfono y uno pesado, y recién ahí lo abre en `visitas-admin.html`. Hasta entonces la portada no lo muestra.
