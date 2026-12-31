"""Carruseles del horóscopo para el Instagram de los michis (Pau, 30-12-2026), con el mismo dibujo de los videos.
Uso: python3 carrusel.py guion.json carpeta/   (deja 1.png, 2.png… de 1080x1350)
Guion: {"titulo", "signo", "con", "numero", "cartas", "gato", "laminas": [{"quien", "rotulo", "texto", "carta", "invertida"}], "cierre", "enlace"}.
Un salto de línea en "texto" parte un renglón nuevo. Todos cierran con los dos gatos y el "síguenos" (Pau, 30-12-2026)."""
import json, os, sys
from PIL import Image, ImageDraw
import horoscopo as z
from noticiero import F, NEG, PIX, NOR, partir

W, H, PX = 1080, 1350, 6
z.h = H // PX; PISO = z.h - 5
borde = dict(stroke_width=6, stroke_fill=z.TINTA)

def sentar(im, nombre, x=6):
    s = z.gato(nombre, False).resize((96, 96), Image.NEAREST); im.paste(s, (x, PISO - 96), s)

DOS_GATOS = (("Michidamus", "Saca una carta y te contesta de frente, con sarcasmo. Gratis, tres veces al día.", z.ORO),
             ("Melisa", "Saca tres cartas y mira tu signo y tu número de vida. Una gratis a la semana.", z.VERDE))

def cabe(d, texto, ancho, alto, s, minimo=42):
    while s >= minimo:
        f = F(NEG, s); ls = [l for t in texto.split("\n") for l in partir(d, t, f, ancho)]
        if len(ls) * s * 1.3 <= alto: return f, ls, int(s * 1.3)
        s -= 2
    raise ValueError(f"No cabe: {texto}")

def pie(d, i, total, sigue):
    """A la derecha del gato: la marca, y en qué lámina va."""
    d.text((W - 60, H - 118), "michitarot.cl", font=F(NEG, 46), fill=z.ORO, anchor="rm", **borde)
    d.text((W - 60, H - 64), "Hecho con IA · Palanka", font=F(NOR, 30), fill=z.CREMA, anchor="rm", **borde)
    for k in range(total):
        x = W - 60 - (total - 1 - k) * 34 - 16
        d.rectangle((x, H - 190, x + 16, H - 174), fill=z.ORO if k == i else (112, 94, 150), outline=z.TINTA, width=2)
    if sigue: d.text((W - 60, H - 240), "Desliza", font=F(NEG, 44), fill=z.CREMA, anchor="rm", **borde)

def laminas(g):
    base = z.cielo(); signo = g["signo"]; total = len(g["laminas"]) + 3; gato = g.get("gato", "michi")
    cosa = z.figura(g, 54); naipes = [z.carta(c, 470 if len(g["cartas"]) == 1 else 430, inv) for c, inv in g["cartas"]] if g.get("cartas") else []
    cuadro = lambda s=None, c=None, brilla=False: z.fondo(base, s, c, 0, 9, brilla)
    grande = lambda im: (lambda q: (q, ImageDraw.Draw(q)))(im.resize((W, H), Image.NEAREST))
    z.CENTRO = (90, 88) if signo in z.SIGNOS else (112, 99)  # las ruedas van más abajo, para no tapar el título
    im = cuadro(signo, cosa); sentar(im, z.GATOS[gato][0]); im, d = grande(im)
    d.text((W // 2, 74), g["titulo"], font=F(NEG, 42), fill=z.LILA, anchor="mm", **borde)
    d.text((W // 2, 162), signo, font=F(NEG, 128 if len(signo) < 13 else 104), fill=z.ORO, anchor="mm", **borde)
    d.text((W // 2, 256), ("con " if signo in z.SIGNOS else "") + g["con"], font=F(NEG, 46), fill=z.CREMA, anchor="mm", **borde)
    x = W // 2 + 130 - sum(c.width + 30 for c in naipes) // 2 + 15
    for c in naipes: im.paste(c, (x, 320)); x += c.width + 30
    pie(d, 0, total, True); yield im
    for i, l in enumerate(g["laminas"], 1):
        mel = l["quien"] == "melisa"; im = cuadro(brilla=mel)
        if i == 1 and g.get("con") in z.ASTROS: im.paste(cosa, (z.w - 104, 98), cosa)
        sentar(im, z.GATOS[l["quien"]][1 if mel or i % 2 == 0 else 0]); im, d = grande(im)
        d.rectangle((60, 60, W - 60, 730), fill=(24, 16, 44), outline=z.VERDE if mel else z.ORO, width=6)
        d.text((108, 132), l["rotulo"], font=F(NEG, 44), fill=z.VERDE if mel else z.ORO, anchor="lm")
        f, ls, salto = cabe(d, l["texto"], W - 216, 490, 66); y = 200 + (490 - len(ls) * salto) // 2
        for t in ls: d.text((108, y), t, font=f, fill=z.CREMA); y += salto
        if l.get("carta"): c = z.carta(l["carta"], 350, l.get("invertida")); im.paste(c, (W - 100 - c.width, 772))
        pie(d, i, total, False); yield im
    im = cuadro(); sentar(im, "michi-flojo", -4); sentar(im, "melisa-quieta", 88); im, d = grande(im)
    d.rectangle((60, 40, W - 60, 756), fill=(24, 16, 44), outline=z.ORO, width=6)
    d.text((108, 104), "¿Y tu tarot personalizado?", font=F(NEG, 58), fill=z.CREMA, anchor="lm"); y = 172
    for quien, que, color in DOS_GATOS:
        d.text((108, y), quien, font=F(NEG, 52), fill=color); y += 66
        for t in partir(d, que, F(NEG, 42), W - 216): d.text((108, y), t, font=F(NEG, 42), fill=z.CREMA); y += 52
        y += 24
    d.text((108, 706), "En michitarot.cl. Y se vienen más gatos.", font=F(NEG, 44), fill=z.ORO, anchor="lm"); yield im
    im = cuadro(); sentar(im, g.get("pose") or z.GATOS[gato][0]); im, d = grande(im)
    f, ls, salto = cabe(d, g["cierre"], W - 160, 420, 84); y = 130
    for t in ls: d.text((W // 2, y), t, font=f, fill=z.ORO, anchor="ma", **borde); y += salto
    f, ls, salto = cabe(d, g["enlace"], W - 160, 200, 50, 36); y += 36
    for t in ls: d.text((W // 2, y), t, font=f, fill=z.CREMA, anchor="ma", **borde); y += salto
    pie(d, total - 1, total, False); yield im

def main():
    with open(sys.argv[1], encoding="utf-8") as f: g = json.load(f)
    os.makedirs(sys.argv[2], exist_ok=True)
    for i, im in enumerate(laminas(g), 1): im.save(os.path.join(sys.argv[2], f"{i}.png"), optimize=True)
    print(f"{sys.argv[2]}: {i} láminas")

if __name__ == "__main__":
    main()
