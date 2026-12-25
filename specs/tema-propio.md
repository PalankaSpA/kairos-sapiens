# Tema propio: pago mensual por seguir una noticia

Estado: **aprobada por Pau (24-12-2026: "Apruebo el pase de 1000")** y construida. Parte en `TEMA_PROPIO="prueba"` (página sin enlaces) y con el pago apagado, hasta tener la boleta y un pago real de prueba.

## 1. Problema y alcance

Pau pidió "pedir pago mensual bajo" por seguir noticias, con "prueba gratis". Hoy `temas.html` deja seguir gratis los temas de la lista, y si alguien quiere otro, solo puede sugerirlo.

**Lo que se vende:** la persona escribe un tema suyo y Kairos se lo pone al día en las tres ediciones, con fuentes y su opinión.

| | Gratis | Pagado |
|---|---|---|
| Seguir los temas de la lista | Sí | Sí |
| Sugerir un tema a Pau | Sí | Sí |
| Un tema propio, tres veces al día | 7 días de prueba | $1.000 por 30 días |

**Fuera de alcance:** cuentas, renovación automática, más de un tema por pase, avisos al celular o por correo del tema propio (puede venir después).

## 2. Cómo se cobra

**Recomendado: pase de 30 días que no se renueva solo.** Se paga una vez por Mercado Pago, igual que "un mes sin publicidad". Al vencer, el tema se pausa y la página ofrece otro mes.

- Usa el cobro que ya existe (`worker/donar.js`, API de Orders).
- No hay nada que cancelar ni un correo que guardar.
- Lo malo: quien se olvida de renovar, se va. Se pierde parte del ingreso pasivo.

**Alternativa: suscripción con cobro automático.** La documentación de Mercado Pago marca como obligatorio el correo de quien paga. Eso obliga a tratar un dato personal, a construir la cancelación y a manejar cobros fallidos. Conviene evaluarla cuando haya gente renovando a mano.

**Cómo se reconoce a quien pagó, sin cuentas:** el Worker entrega un código `TEMA-XXXX-XXXX-XXXX`, que queda en el dispositivo. Con ese código se abre el tema en otro teléfono. Quien lo pierde escribe con su número de operación.

**La prueba:** 7 días, sin tarjeta y sin pasar por Mercado Pago. Al terminar no se cobra nada: el tema se pausa.

## 3. Números (estimados)

Por cada pase de $1.000 al mes:

| | Aprox. |
|---|---|
| IVA, si va incluido en el precio | −$160 |
| Comisión de Mercado Pago (3,8 %, fuente secundaria) | −$38 |
| IA: 90 actualizaciones de ~USD 0,0023 | −$200 |
| **Queda** | **~$600** |

- El costo de IA supone ~5.000 tokens de entrada y ~700 de salida por actualización, y un dólar cercano a $950. Hay que medirlo con un tema real.
- Si una edición no trae notas del tema, no se llama a la IA y no cuesta.
- Por eso el pase es de **un** tema: con tres, la IA se comería casi toda la ganancia.
- Cada prueba cuesta a lo más ~$50. Con tope de 5 pruebas nuevas al día, el peor mes son ~$7.500.

## 4. Criterios de aceptación

- **CA-01.** Dado que alguien escribe "Festival de Viña", cuando pide ver el tema, entonces ve cuántas notas de las últimas 36 horas lo mencionan y hasta 3 titulares, **antes** de probar o pagar.
- **CA-02.** Dado un tema sin notas, cuando pide ver el tema, entonces la página le dice que hoy no hay nada y le ofrece sugerirlo gratis. No se le ofrece pagar.
- **CA-03.** Dada una prueba empezada el 2 de enero a las 15:00, cuando llega el 9 de enero a las 15:00, entonces el tema deja de actualizarse, se puede seguir leyendo por 30 días y no se cobra nada.
- **CA-04.** Dado un pago aprobado de $1.000, cuando la persona vuelve al sitio y recarga tres veces, entonces ve su tema de siempre y suma 30 días una sola vez. (Cambió al construir: el código se entrega al empezar la prueba, no al pagar).
- **CA-05.** Dado un pase al que le quedan 5 días, cuando paga otro mes, entonces le quedan 35 días.
- **CA-06.** Dado un tema sobre una persona privada ("mi ex Juan Pérez"), cuando lo escribe, entonces se rechaza con una explicación, sin crear prueba ni cobro.
- **CA-07.** Dado un tema propio, cuando otra persona abre `temas.html` o pide `GET /especiales?todos=1`, entonces ese tema no aparece.
- **CA-08.** Dado `TEMA_PROPIO` distinto de `"1"`, cuando alguien abre `temas.html`, entonces no ve prueba, precio ni botón. Dado `TEMA_PROPIO_PAGO` distinto de `"1"`, el Worker rechaza crear el pago.

## 5. Diseño

1. `tema-propio.html`: vista previa, prueba, tema, código y pago. `temas.html` la enlaza cuando está abierta. Sugerir sigue igual.
2. `POST /tema/previa`: busca el tema en las notas ya bajadas (caché corta en KV). Una llamada corta al modelo rechaza temas sobre personas privadas y da las palabras de búsqueda. Una segunda llamada descarta las notas que calzan por palabras pero son de otra cosa.
3. `POST /tema/prueba`: revisa el tope diario, crea el tema y devuelve el código.
4. `POST /donar` con `tipo: "tema"`: usa el mismo camino de pago y `contarPago`. Al aprobarse, suma 30 días.
5. En cada edición, `actualizarEspeciales` procesa también los temas propios vigentes, con las notas ya bajadas una vez y el mismo revisor. Van en tandas, después del diario.
6. `POST /tema/ver` con el código en el cuerpo, nunca en la dirección, muestra el tema.

**Lo que se guarda (tabla nueva `temas_propios` en la base D1 que ya existe):** huella del código, tema, palabras de búsqueda y vencimiento. Va separada de `especiales:config`, porque esa lista es pública y tiene un máximo de 40 temas. Sin nombre, correo ni IP. Se borra 30 días después de vencer.

**Datos personales:** un tema puede revelar algo sensible (una enfermedad, una postura política). Por eso no se une a nada que identifique a la persona. Hay que sumarlo a `privacidad.html`, que hoy dice que lo que sigues no llega al servidor: eso seguirá siendo cierto solo para los temas gratis.

**Riesgo principal:** el diario lee unos 45 medios. Un tema muy de nicho saldría vacío y la persona sentiría que pagó por nada. Lo cubren la vista previa (CA-01 y CA-02) y los 7 días de prueba.

**Por validar:** el derecho a retracto. SERNAC habla de 10 días en compras por internet, contados desde la contratación si es un servicio y antes de que se preste. Propuesta simple: devolver la plata a quien la pida en los primeros 10 días. Lo confirma el contador o alguien legal, junto con la boleta.

## 6. Preguntas para Pau

1. ~~¿$1.000 por 30 días, sin renovación automática?~~ Sí (24-12-2026).
2. Pendiente, para cuando haya publicidad: ¿ese mismo pase incluye "un mes sin publicidad"? Propuesta: sí, un solo producto es más fácil de explicar.

## 7. Tareas

1. **Vista previa y filtro** (`/tema/previa`). Se verifica con CA-01, CA-02 y CA-06.
2. **Temas propios en D1 y en las ediciones.** Depende de 1. CA-03 y CA-07; mide el costo real de IA.
3. **Página: probar, ver y código.** Depende de 2. CA-03 y CA-08, en celular y computador.
4. **Cobro de 30 días, apagado.** Depende de 2. CA-04, CA-05 y CA-08.
5. **Privacidad, condiciones y README.** Depende de 3 y 4.
6. **Pago real de $1.000 hecho por Pau y apertura.** Depende de todo lo anterior y de la boleta.
