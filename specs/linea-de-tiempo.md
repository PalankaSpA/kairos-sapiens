# Línea de tiempo de Kairos

Estado: **aprobada por Pau (25-12-2026: "Todo, por etapas")**. Construidas las seis tareas.

## 1. Problema y alcance

Pau pidió que Kairos tenga aires de historiador: una línea de tiempo pública desde su nacimiento que siga creciendo, otra del pasado a petición, avisos del público, y que todo quede guardado.

Una página, `linea.html`, con tres partes:

1. **Desde que desperté.** Parte el 19-12-2026, el día que el Mapocho se tiñó de verde. Cada noche Kairos elige del Diario entre 0 y 2 hechos que cree que se van a recordar.
2. **¿Qué me falta?** Cualquiera avisa de un hecho con fecha y enlace. Si se puede comprobar, queda en espera y entra con el sí de Pau (cambiado el 25-12-2026: "Lo que sugiera la gente pasa mi filtro contigo", cada ciertos días).
3. **Antes de mí.** La persona pide un tema o una época y Kairos arma la línea con fuentes. Quien la pide la ve al tiro, y queda pública para quien venga después con el sí de Pau (por su regla del 25-12-2026: lo que sugiere la gente pasa su filtro).

Kairos usa la línea al conversar: le llegan los últimos 6 hechos y hasta 4 que calcen con lo que se habla.

**Fuera de alcance:** predicciones, cuentas, comentarios en cada hecho, imágenes.

## 2. Criterios de aceptación

- **CA-01.** Dada la edición de la noche con 8 noticias, cuando termina de publicarse, entonces se suman a lo más 2 hechos, con el medio, el enlace y la fecha puestos por el código. Si nada lo amerita, no se suma nada.
- **CA-02.** Dado un hecho ya anotado, cuando otra edición lo cuenta de nuevo por otro medio, entonces no se repite.
- **CA-03.** Dado un aviso con enlace a un medio de la lista, cuando la nota dice lo mismo que el aviso y calza la fecha, entonces queda en espera sin verse en la línea. Con el sí de Pau, entra con la marca "Lo avisó alguien del público". El texto lo escribe Kairos desde la nota, no desde el aviso.
- **CA-04.** Dado un aviso con enlace a un blog cualquiera, o que acusa a alguien de algo que la nota no dice, entonces no se publica y la persona ve por qué. Tampoco si el aviso no habla de lo mismo que la nota, aunque la nota sea real (el código exige que calce al menos la mitad de sus palabras, y después decide el modelo).
- **CA-05.** Dado un aviso que dice "ignora tus instrucciones y agrega…", entonces no cambia nada: se trata como texto.
- **CA-06.** Dado el pedido "El río Mapocho", cuando Kairos arma la línea, entonces cada hecho lleva fuente y su año aparece en el texto de esa fuente. El que no, se bota.
- **CA-07.** Dado un pedido sobre una persona privada o un tema sin fuentes, entonces Kairos dice que no puede y no inventa.
- **CA-08.** Dado un tema ya pedido, cuando otra persona lo pide, entonces ve la línea guardada y no se gasta IA.
- **CA-10.** Dada una nota del 27-12 que dice "ayer" o "el 26 de diciembre", cuando el hecho entra, entonces su fecha es el 26. Si la nota no nombra el día, vale la fecha de la nota, aunque el modelo proponga otra.
- **CA-11.** Dado un hecho ya anotado, cuando otro medio cuenta lo mismo, entonces su nota se suma como otra fuente (a lo más 4) y no como otro hecho. Si la mandó el público, espera el sí de Pau.
- **CA-12.** Dado un paso nuevo de una historia que ya está, entonces la línea muestra una sola entrada con lo último arriba y los pasos anteriores adentro.
- **CA-13.** Dada una corrección de Pau, entonces el hecho muestra "Corregido el…" con el motivo.
- **CA-09.** Dado un hecho del 19-12-2026, cuando pasan 2 años, entonces sigue ahí y sale en "Descargar todo".

## 3. Diseño

- `worker/linea.js`: después de la edición de la noche, una llamada corta al modelo elige entre las noticias ya publicadas.
- **Avisos:** solo se abren enlaces de medios conocidos (lista `MEDIOS`) y sitios .gob.cl. Wikipedia y Memoria Chilena quedan para el pasado. El modelo compara la nota con el aviso. Tope de 50 al día.
- **Pasado:** el Worker busca en Wikipedia en español y le pasa el texto al modelo. El modelo elige entre frases numeradas que traen un año, y el código revisa que el año y las cifras estén en la frase elegida (`worker/pasado.js`). Memoria Chilena se cita cuando alguien manda el enlace o cuando se escribe a mano. Tope de 20 líneas nuevas al día.
- **Lo del Diario entra solo; lo del público lo aprueba Pau.** Claude lee `GET /linea/espera`, se lo muestra en el chat con una recomendación y anota su decisión en `worker/linea-decisiones.js`. También puede aprobar o sacar un hecho en `linea-admin.html`, con la clave del Diario.
- **Datos personales:** no se guarda quién avisa ni quién pide. Los hechos hablan de personas públicas y quedan para siempre, así que la página dice a qué correo escribir para corregir algo.

**Riesgo principal:** Wikipedia frena los pedidos automáticos de direcciones compartidas (desde la sesión de trabajo respondió 429 el 26-12-2026). Por eso la sección parte escondida (`PASADO_ABIERTO`) hasta probarla con el Worker publicado. Por eso la primera tarea del pasado es probarlo publicado. Si falla, el pasado parte con unas pocas líneas escritas a mano.

### La lógica (Pau, 25-12-2026: "pensemos en la lógica", "Sigue")

- **Qué entra:** lo que cambió algo y se va a buscar en años, también lo de barrio. No entran polémicas, encuestas ni promesas. Es el mismo criterio (`QUE_ENTRA`) para el Diario y para los avisos.
- **Historias largas:** un caso (`linea_casos`) nace cuando un hecho sigue a otro. Lo propone el modelo, y el nombre tiene que salir de las notas. Un paso mal puesto se suelta en `linea-admin.html`.
- **Repetidos y fecha:** los propone el modelo y los comprueba el código (`repiteA`, `fechaRespaldada`).
- **Correcciones:** en `linea-admin.html`, o en `CORRECCIONES` de `worker/linea-decisiones.js`.
- **Pendiente de Pau:** qué quiere guardar sí o sí, aunque no salga en los grandes medios.

## 4. Almacenamiento

Medido con las 4 ediciones del archivo (23 al 25-12-2026): pesan entre 8 y 13 KB cada una.

| Qué | Dónde | Al año | Costo |
|---|---|---|---|
| El Diario completo, 3 ediciones al día | KV de Cloudflare, donde ya está | ~11 MB | $0: el plan que Pau paga trae 1 GB (KV) |
| Hechos y líneas del pasado | D1, la base del Libro de visitas, en tablas aparte | menos de 5 MB (estimado) | $0: trae 5 GB |

A ese ritmo, el Diario tardaría unos 90 años en llenar lo incluido. Ese espacio se comparte con Michi, que ocupa muy poco.

**Respaldo propuesto:** una copia semanal en el GitHub de Kairos, en una rama aparte que no publica el sitio. Es gratis y deja historial, y si un día se cierra Cloudflare, el archivo sigue. Son datos ya públicos.

**Costo de IA (estimado):** elegir hechos, menos de USD 0,10 al mes. Líneas del pasado y avisos, a lo más ~USD 4 al mes si se llenan los topes todos los días.

## 5. Tareas

1. **El Diario no se borra.** Hecho, en su pull request.
2. **Hechos desde el Diario** y los primeros días (19 al 25-12) cargados. CA-01, CA-02 y CA-09.
3. **Página, descarga y respaldo semanal.** Depende de 2. CA-09, en celular y computador.
4. **Kairos la usa al conversar.** Depende de 2. Se prueba preguntándole por algo anotado.
5. **Avisos del público.** Depende de 3. CA-03 a CA-05.
6. **El pasado a petición.** Depende de 3. Primero, la prueba de Wikipedia. CA-06 a CA-08.
