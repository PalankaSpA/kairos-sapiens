"""El tarot de los michis, al final del especial del domingo (Pau, 27-12-2026).

La carta la saca el código al azar, nunca un modelo. Lo que dice sale de los significados
revisados de Michi Tarot (cartas.json); Michidamus solo pone la entrada y la salida. No predice.
"""
import io, json, os, secrets, urllib.request
from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
FOTO = "https://michitarot.cl/mazos/base/{}.webp"
PRESENTA = "Y ahora, el tarot de los michis. Lo lee un gato. No pregunten por qué."
ENTRADAS = [
    "Miau, miau, miau. Soy Michidamus. Me despertaron para esto.",
    "Miau. Soy Michidamus. Tengo nombre de profeta y me niego a predecir.",
    "Miau, miau. Soy Michidamus. Vine porque Kairos me tiene envidia: yo sí tengo pega.",
    "Miau. Soy Michidamus. Esto es rápido, que se me enfría el sol.",
]
SALIDAS = [
    "No es el futuro: es una carta y un gato. Lo que hagas con eso es cosa tuya.",
    "Las cartas no dicen el destino. Yo tampoco, y eso que me lo piden harto.",
    "Piénsalo durante la semana. Yo lo voy a pensar durmiendo.",
]
INVITA = "¿Quieres la tuya? Pregúntame gratis en michitarot.cl. Miau."

def sortear(elegir=secrets.choice):
    with open(os.path.join(AQUI, "cartas.json"), encoding="utf-8") as f: c = elegir(json.load(f))
    lado = elegir(["derecha", "invertida"])
    vida = elegir(c[lado]["vida"])
    return {"slug": c["slug"], "carta": c["nombre"], "invertida": lado == "invertida", "entrada": elegir(ENTRADAS),
            "dice": c[lado]["dice"], "vida": "En la vida puede ser: " + vida[0].lower() + vida[1:], "salida": elegir(SALIDAS)}

def foto(m):
    """El escaneo de la carta, dada vuelta si salió invertida. None si michitarot.cl no responde: el video sale igual."""
    try:
        p = urllib.request.Request(FOTO.format(m["slug"]), headers={"User-Agent": "noticiero-kairos"})
        im = Image.open(io.BytesIO(urllib.request.urlopen(p, timeout=30).read())).convert("RGB")
    except Exception:
        return None
    im = im.resize((330, 330 * im.height // im.width), Image.LANCZOS)
    return im.rotate(180) if m["invertida"] else im

def gato(pose, grano=10):
    im = Image.open(os.path.join(AQUI, "michi", f"michi-{pose}.png")).convert("RGBA")
    return im.resize((im.width * grano, im.height * grano), Image.NEAREST)

def partes(m, frases):
    nombre = m["carta"] + (", invertida" if m["invertida"] else "")
    decir = lambda t, pose, **k: [dict(tipo="michi", texto=x, pose=pose, voz="michi", **k) for x in frases(t)]
    ps = [dict(tipo="suelto", texto=f) for f in frases(PRESENTA)]; ps[0]["nueva"] = True
    ps += decir(m["entrada"], "flojo")
    ps += decir(f"La carta de esta semana es {nombre}.", "carta", carta=nombre, nueva=True)
    ps += decir(m["dice"], "carta", carta=nombre) + decir(m["vida"], "carta", carta=nombre)
    ps += decir(m["salida"], "despedida", carta=nombre) + decir(INVITA, "despedida", carta=nombre, letreros=["michitarot.cl"])
    for i in range(len(ps) - 1):
        if ps[i].get("pose") != ps[i + 1].get("pose"): ps[i]["aparte"] = True
    ps[-1]["aparte"] = True
    return ps
