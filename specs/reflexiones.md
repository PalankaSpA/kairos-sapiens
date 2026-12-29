# Spec: las reflexiones de Kairos

**Pedido (Pau, 29-12-2026):** "Una sección de reflexiones. Pueden ser fruto de algo que alguien dijo o solo la línea editorial de nuestro Noticiario." Y el foco: "que esto sea un lugar donde la gente desarrolle su opinión, pensamiento crítico, en un espacio de reflexión. Kairos es solo un facilitador."

## 1. Qué es

Textos cortos (2 minutos de lectura) en `reflexiones/`, uno por página. Cada uno trae la idea de Kairos, **la otra mirada** (la mejor razón de quien no estaría de acuerdo) y **ahora tú**: preguntas para quien lee. Desde ahí se conversa con Kairos o se deja la opinión en el libro de visitas. La última se ve en la portada.

Queda fuera por ahora: comentarios propios en cada reflexión, y llevarlas a video o Instagram.

## 2. Criterios de aceptación

- CA-01. Dado un miércoles con al menos 5 noticias en la semana, cuando sale la edición de la madrugada, entonces se publica una reflexión con el enlace a las noticias en que se basa.
- CA-02. Dado que ya salió la de esta semana, cuando sale otra edición, entonces no se escribe otra. Si el miércoles falló, se intenta el jueves y el viernes.
- CA-03. Dado un texto del modelo con una cifra o una cita que no está en sus fuentes, entonces no se publica: se pide una vez más y, si vuelve a fallar, esa edición queda sin reflexión.
- CA-04. Dada una frase que pega Pau, cuando aprieta "Que Kairos lo piense", entonces ve un borrador que puede corregir, y nada se publica hasta que aprieta "Publicar".
- CA-05. Dada una frase con un correo, un teléfono, un enlace o señales de riesgo, entonces no se escribe nada.
- CA-06. Dado que el Worker no contesta, cuando corren las páginas, entonces no se borra ninguna reflexión publicada.

## 3. Diseño

- `worker/reflexiones.js` escribe, revisa y guarda en KV (`reflexiones:lista`). `GET /reflexiones` las entrega.
- `reflexiones/escritas.json`: las escritas a mano. Con fecha futura, salen ese día.
- `scripts/paginas.mjs` junta las dos y escribe las páginas, el índice, `ultima.json` (para la portada) y el sitemap.
- Usa el modelo de siempre. Una o dos llamadas por reflexión, con tope de 6 al día.

**Datos personales:** las conversaciones con Kairos no se guardan y nunca son la fuente. De una frase se guarda solo lo que Pau publica; la página le recuerda no poner nombres de gente que no lo sabe.

**Riesgo:** la de la semana sale sin que nadie la lea antes, igual que el Diario. El revisor frena cifras y citas inventadas, no una mala idea. Se quita con un botón en `diario-admin.html`.
