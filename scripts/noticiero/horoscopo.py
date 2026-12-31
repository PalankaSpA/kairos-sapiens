"""El horóscopo de los michis en video vertical: habla Michidamus y Melisa bendice (Pau, 29-12-2026).
Uso: python3 horoscopo.py guion.json salida.mp4
Los guiones salen de los textos de Michi Tarot (en ese repo: npm run guiones-video). El cielo de cada signo es su
constelación, con las estrellas en su lugar y como se ve desde Chile (el norte, abajo). Deja también el .srt.
Guion: {"fecha", "tipo": "corto", "edicion": "horoscopo", "titulo", "rotulo", "tomas": [{"quien", "texto", "signo", "astro"}]}."""
import datetime, json, os, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw
from voz import Voz, SR, frases, maullido
from noticiero import F, NEG, PIX, NOR, partir, subtitulos

AQUI = os.path.dirname(os.path.abspath(__file__))
FPS, W, H, PX = 15, 1080, 1920, 6
w, h = W // PX, H // PX
CREMA, ORO, VERDE, TINTA, LILA = (244, 238, 228), (255, 205, 96), (150, 230, 160), (12, 8, 26), (196, 176, 234)
PISO = 276  # dónde se sientan los gatos
CENTRO = (90, 98)  # el astro

# Ascensión recta (horas) y declinación (grados) de sus estrellas, y qué par une cada línea.
SIGNOS = {
    "Aries": ([(2.833, 27.3), (2.120, 23.5), (1.911, 20.8), (1.892, 19.3)], "01 12 23"),
    "Tauro": ([(4.599, 16.5), (4.478, 15.9), (4.330, 15.6), (4.382, 17.5), (4.477, 19.2), (5.438, 28.6), (5.627, 21.1), (4.011, 12.5), (3.45, 9.7)], "54 43 32 21 10 06 27 78"),
    "Géminis": ([(7.577, 31.9), (7.755, 28.0), (7.335, 22.0), (6.732, 25.1), (6.383, 22.5), (6.248, 22.5), (6.629, 16.4), (7.068, 20.6), (7.186, 30.2), (7.599, 26.9)], "08 83 34 45 19 92 27 76 89"),
    "Cáncer": ([(8.975, 11.9), (8.745, 18.2), (8.721, 21.5), (8.778, 28.8), (8.275, 9.2)], "01 12 23 14"),
    "Leo": ([(10.139, 12.0), (10.122, 16.8), (10.333, 19.8), (10.278, 23.4), (9.879, 26.0), (9.764, 23.8), (11.235, 20.5), (11.818, 14.6), (11.237, 15.4)], "01 12 23 34 45 26 67 78 80"),
    "Virgo": ([(13.420, -11.2), (12.694, -1.4), (12.927, 3.4), (13.036, 11.0), (12.332, -0.7), (11.845, 1.8), (13.578, -0.6), (13.166, -5.5), (14.027, 1.5), (14.771, 1.9)], "07 71 14 45 12 23 26 60 68 89"),
    "Libra": ([(14.848, -16.0), (15.283, -9.4), (15.592, -14.8), (15.068, -25.3), (15.617, -28.1)], "01 12 20 03 24"),
    "Escorpio": ([(16.490, -26.4), (16.091, -19.8), (16.006, -22.6), (15.981, -26.1), (16.353, -25.6), (16.598, -28.2), (16.836, -34.3), (16.864, -38.0), (16.910, -42.4), (17.203, -43.2), (17.622, -43.0), (17.793, -40.1), (17.708, -39.0), (17.560, -37.1)], "12 23 24 40 05 56 67 78 89 9A AB BC CD"),
    "Sagitario": ([(18.403, -34.4), (18.350, -29.8), (18.466, -25.4), (18.097, -30.4), (18.921, -26.3), (18.761, -27.0), (19.116, -27.7), (19.044, -29.9)], "30 01 13 12 25 51 54 46 67 75 70"),
    "Capricornio": ([(20.301, -12.5), (20.350, -14.8), (20.768, -25.3), (20.864, -26.9), (21.444, -22.4), (21.784, -16.1), (21.668, -16.7), (21.371, -16.8), (21.099, -17.2)], "01 12 23 34 45 56 67 78 81"),
    "Acuario": ([(22.096, -0.3), (21.526, -5.6), (20.795, -9.5), (22.361, -1.4), (22.480, 0.0), (22.589, -0.1), (22.877, -7.6), (22.911, -15.8), (22.281, -7.8), (23.157, -21.2)], "21 10 03 34 45 56 67 79 08"),
    "Piscis": ([(1.324, 27.3), (1.525, 15.3), (1.757, 9.2), (2.034, 2.8), (1.690, 5.5), (1.049, 7.9), (0.811, 7.6), (-0.012, 6.9), (-0.334, 5.6), (-0.534, 6.4), (-0.714, 3.3), (-0.551, 1.3), (-0.299, 1.8)], "01 12 23 34 45 56 67 78 89 9A AB BC C8"),
}

def estrellas(signo):
    """Las estrellas del signo en el dibujo (180x320), centradas en el astro."""
    ps, lineas = SIGNOS[signo]; p = np.array(ps); dec = np.radians(p[:, 1].mean())
    x, y = p[:, 0] * 15 * np.cos(dec), p[:, 1]  # desde Chile, mirando al norte: el este a la derecha y el norte abajo
    x, y = x - (x.max() + x.min()) / 2, y - (y.max() + y.min()) / 2
    k = min(148 / np.ptp(x), 78 / np.ptp(y))
    xy = [(int(CENTRO[0] + a * k), int(CENTRO[1] + b * k)) for a, b in zip(x, y)]
    return xy, [(xy[int(l[0], 16)], xy[int(l[1], 16)]) for l in lineas.split()]

# ---------- Astros en píxeles ----------
def bola(r, tonos, dibujo=None, luz=(-0.5, -0.6)):
    """Una esfera de pocos tonos (de oscuro a claro), con trama en los bordes de cada tono."""
    n = 2 * r + 1; y, x = np.mgrid[-r:r + 1, -r:r + 1] / r; d = np.hypot(x, y)
    z = np.sqrt(np.clip(1 - d ** 2, 0, 1)); v = 0.5 + 0.55 * (x * luz[0] + y * luz[1]) + 0.25 * z
    if dibujo is not None: v = v + dibujo(x, y)
    v = v + (np.indices((n, n)).sum(0) % 2 - 0.5) * 0.12
    i = np.clip((v * len(tonos)).astype(int), 0, len(tonos) - 1); t = np.array(tonos, np.uint8)
    im = np.dstack([t[i], np.where(d <= 1.01, 255, 0).astype(np.uint8)])
    return Image.fromarray(im)

def crateres(semilla, fuerza=0.22):
    c = np.random.default_rng(semilla).uniform(-0.75, 0.75, (9, 2)); r = np.random.default_rng(semilla + 1).uniform(0.09, 0.24, 9)
    return lambda x, y: -fuerza * np.any([np.hypot(x - a, y - b) < q for (a, b), q in zip(c, r)], axis=0)

def anillo(im, d, ancho, alto, color, frente):
    """Medio anillo inclinado: el de atrás se dibuja antes del planeta y el de adelante después."""
    for t in np.linspace(0, np.pi, 900):
        for r in np.linspace(0.8, 1, 9):
            if 0.88 < r < 0.91: continue
            x, y = ancho * r * np.cos(t), alto * r * np.sin(t) * (1 if frente else -1); c, s = np.cos(-0.35), np.sin(-0.35)
            d.point((im.width / 2 + x * c - y * s, im.height / 2 + x * s + y * c), fill=color)

TONOS = {
    "luna": [(70, 66, 96), (132, 128, 156), (196, 192, 206), (246, 240, 220)], "venus": [(116, 70, 50), (196, 130, 70), (240, 190, 110), (255, 236, 180)],
    "marte": [(86, 30, 38), (150, 56, 48), (208, 92, 60), (244, 156, 100)], "jupiter": [(92, 54, 50), (168, 104, 74), (222, 170, 120), (250, 226, 184)],
    "saturno": [(104, 74, 56), (172, 130, 82), (224, 186, 116), (252, 230, 170)], "urano": [(38, 84, 112), (74, 146, 166), (128, 206, 212), (206, 246, 240)],
    "neptuno": [(26, 32, 100), (44, 66, 168), (78, 120, 222), (150, 196, 252)], "mercurio": [(62, 56, 66), (112, 104, 112), (164, 154, 152), (214, 204, 194)],
}
ASTROS = {"Saturno": "saturno", "Venus": "venus", "Urano": "urano", "la Luna": "nueva", "Júpiter": "jupiter", "Marte": "marte", "Mercurio": "mercurio",
          "dos lunas llenas": "lunas", "la Vía Láctea": "galaxia", "el Sol": "sol", "un eclipse": "eclipse", "Neptuno": "neptuno"}

def astro(cual):
    im = Image.new("RGBA", (121, 121)); d = ImageDraw.Draw(im); y, x = np.mgrid[-60:61, -60:61]; r = np.hypot(x, y); ang = np.arctan2(y, x)
    poner = lambda b, dx=0, dy=0: im.paste(b, (60 - b.width // 2 + dx, 60 - b.height // 2 + dy), b)
    def pintar(donde, color): a = np.array(im); a[donde] = color; im.paste(Image.fromarray(a))
    if cual == "saturno":
        anillo(im, d, 50, 13, (188, 150, 104, 255), False); poner(bola(24, TONOS[cual], lambda x, y: 0.1 * np.sin(y * 14))); anillo(im, d, 50, 13, (240, 208, 150, 255), True)
    elif cual == "urano":
        anillo(im, d, 40, 5, (120, 160, 180, 255), False); poner(bola(24, TONOS[cual])); anillo(im, d, 40, 5, (190, 230, 236, 255), True)
    elif cual == "jupiter":
        poner(bola(33, TONOS[cual], lambda x, y: 0.17 * np.sin(y * 13 + 0.5 * np.sin(x * 5))))
        for a, b, c in ((13, 6, (150, 60, 46, 255)), (9, 4, (206, 98, 70, 255))): d.ellipse((74 - a // 2, 72 - b // 2, 74 + a // 2, 72 + b // 2), fill=c)
    elif cual == "marte":
        poner(bola(27, TONOS[cual], crateres(5))); pintar((r < 27) & (y < -22), (244, 236, 230, 255))
    elif cual == "venus": poner(bola(28, TONOS[cual], lambda x, y: 0.12 * np.sin(y * 9 + 2.5 * x)))
    elif cual == "neptuno":
        poner(bola(28, TONOS[cual], lambda x, y: 0.1 * np.sin(y * 11 + x))); d.ellipse((48, 60, 60, 65), fill=(30, 40, 116, 255))
    elif cual == "mercurio": poner(bola(24, TONOS[cual], crateres(11)))
    elif cual == "nueva":  # la luna nueva no se ve: apenas su borde
        pintar(r <= 28, (22, 16, 44, 255)); pintar((r <= 28) & (r > 27), (92, 84, 128, 255)); pintar((r <= 28) & (r > 26.4) & (x > 8), (206, 200, 226, 255))
    elif cual == "lunas": poner(bola(22, TONOS["luna"], crateres(2, 0.3), (-0.2, -0.2)), -25, 6); poner(bola(22, TONOS["luna"], crateres(2, 0.3), (-0.2, -0.2)), 25, -8)
    elif cual == "sol":
        rayos = (r > 30) & (r < np.where(np.round(ang / (np.pi / 8)) % 2 == 0, 46, 39)) & (np.abs(((ang / (np.pi / 8) + 0.5) % 1) - 0.5) < 0.17)
        pintar(rayos, ORO + (255,)); poner(bola(26, [(236, 140, 50), (250, 178, 66), (255, 210, 100), (255, 240, 178)], luz=(-0.2, -0.2)))
    elif cual == "eclipse":
        pintar((r < 41) & ((x + y) % 2 == 0) & (r > 34), (140, 70, 60, 255)); pintar(r <= 33, (255, 170, 70, 255)); pintar(r <= 31.5, (255, 240, 190, 255)); pintar(r <= 27.5, (14, 9, 28, 255))
    elif cual == "galaxia":
        az = np.random.default_rng(4); t = az.uniform(-1, 1, 1700); s = az.normal(0, 1, 1700) * (5 + 6 * np.exp(-(t * 3) ** 2))
        for a, b, q in zip(t * 58, s, az.random(1700)):
            px, py = int(60 + a * 0.9 - b * 0.45), int(60 - a * 0.45 - b * 0.9)
            c = (255, 240, 200) if abs(a) < 13 and q > 0.4 else (176, 150, 226) if q > 0.35 else (104, 80, 168)
            if 0 <= px < 121 and 0 <= py < 121 and not (abs(b) < 1.6 and q > 0.25): im.putpixel((px, py), c + (255,))
    return im

# ---------- Horóscopo chino ----------
# La cara de cada animal, por la mitad (la otra es su reflejo). Dibujos propios.
ANIMALES = {"Cabra": ("""
...kk.......|..khhk......|..khhk......|..kHhk......|...khhk.....|...kHhhk...k|....khhkkkkW|....kkhkWWWW|.kkk.kkWWWWW
kWWWkkWWWWWW|kWppWkWWWWWW|.kWppWWWWWWW|..kkWWekWWWW|....kWekWWWW|....kWWWWWWW|....kSWWWWWW|.....kWWWWWW|.....kSWWWWW
......kWWWWW|......kWWpWW|......kWWWpp|......kSWWWk|.......kSWWW|........kkWW|.........kWW|.........kSW|..........kS|..........kk""",
    dict(k=TINTA, h=(150, 108, 70), H=(206, 160, 104), W=(246, 236, 220), S=(206, 186, 176), p=(236, 150, 160), e=(255, 190, 70)))}
ORDEN = ["Rata", "Buey", "Tigre", "Conejo", "Dragón", "Serpiente", "Caballo", "Cabra", "Mono", "Gallo", "Perro", "Cerdo"]
ROJO = (232, 78, 62)

def animal(cual, R=54):
    """El animal al centro de la rueda de los doce; el punto rojo es su lugar en la carrera."""
    dibujo, colores = ANIMALES[cual]; filas = [f + f[::-1] for f in dibujo.strip().replace("\n", "|").split("|")]
    im = Image.new("RGBA", (121, 121)); d = ImageDraw.Draw(im)
    d.ellipse((60 - R, 60 - R, 60 + R, 60 + R), fill=(40, 20, 52), outline=(150, 100, 60), width=4); d.ellipse((61 - R, 61 - R, 59 + R, 59 + R), outline=ORO)
    for i, o in enumerate(ORDEN):
        a = np.pi * (i / 6 - 0.5); x, y = 60 + (R - 2) * np.cos(a), 60 + (R - 2) * np.sin(a); r = 5 if o == cual else 2
        d.ellipse((x - r, y - r, x + r, y + r), fill=ROJO if o == cual else ORO, outline=TINTA)
    cara = Image.new("RGBA", (len(filas[0]), len(filas)))
    for y, f in enumerate(filas):
        for x, c in enumerate(f):
            if c != ".": cara.putpixel((x, y), colores[c] + (255,))
    cara = cara.resize((cara.width * (R // 18), cara.height * (R // 18)), Image.NEAREST); im.paste(cara, (61 - cara.width // 2, 62 - cara.height // 2), cara)
    return im

def numero(n, R=54):
    """Un número grande dentro de un círculo de estrellas, para la numerología."""
    im = Image.new("RGBA", (121, 121)); d = ImageDraw.Draw(im); d.ellipse((62 - R, 62 - R, 58 + R, 58 + R), fill=(40, 20, 52), outline=LILA, width=2)
    for i in range(int(n)):
        a = 2 * np.pi * (i / int(n) - 0.25); x, y = int(60 + (R - 2) * np.cos(a)), int(60 + (R - 2) * np.sin(a))
        d.rectangle((x - 1, y - 3, x + 1, y + 3), fill=ORO); d.rectangle((x - 3, y - 1, x + 3, y + 1), fill=ORO)
    m = Image.new("L", (121, 121)); ImageDraw.Draw(m).text((60, 60), str(n), font=F(NEG, int(R * 1.22)), fill=255, anchor="mm")
    im.paste(ORO + (255,), (0, 0), m.point(lambda v: 255 * (v > 110))); return im

def figura(p, R=38):
    """Lo que flota en el cielo: el astro del signo, el animal del horóscopo chino o un número."""
    if p.get("numero"): return numero(p["numero"], R)
    if p.get("signo") in ANIMALES: return animal(p["signo"], R)
    return astro(ASTROS[p["con"]]) if p.get("con") in ASTROS else None

def carta(cual, alto, invertida=False):
    im = Image.open(os.path.join(AQUI, "piezas", cual + ".webp")).convert("RGB")
    if invertida: im = im.rotate(180)
    im = im.resize((round(im.width * alto / im.height), alto), Image.LANCZOS)
    marco = Image.new("RGB", (im.width + 16, im.height + 16), ORO); marco.paste(im, (8, 8)); return marco

# ---------- El cuadro ----------
def cielo():
    """La orilla del Mapocho de noche, la misma de Michi Tarot, con más cielo arriba."""
    o = Image.open(os.path.join(AQUI, "gatos", "orilla.png")).convert("RGB"); im = Image.new("RGB", (w, h)); y0 = h - 20 - o.height
    arriba = np.linspace((14, 8, 34), np.array(o)[34].mean(0), y0 + 30).astype(np.uint8); az = np.random.default_rng(9)
    a = np.array(im); a[:y0 + 30] = arriba[:, None]; a[y0 + 30:y0 + o.height] = np.array(o)[30:]; a[y0 + o.height:] = np.array(o)[-1, w // 2]
    for _ in range(70): a[az.integers(0, y0 + 40), az.integers(0, w)] = az.choice([(110, 96, 160), (170, 160, 210), (240, 236, 250)])
    return a

def casita(n):
    """La casita rosada de Dolores, la misma de su página: la pared sigue hacia arriba y el piso hacia abajo."""
    c = Image.open(os.path.join(AQUI, "gatos", "casita.png")).convert("RGBA")
    if n // 10 % 2: otro = Image.open(os.path.join(AQUI, "gatos", "casita-2.png")).convert("RGBA"); c.alpha_composite(otro)
    c = np.array(c.convert("RGB")); c = np.hstack([c[:, 11:60], c[:, 68:109]])  # sin una franja del medio, para que quepan la radio y el neón
    c = c.repeat(2, 0).repeat(2, 1); y0 = PISO + 10 - len(c); a = np.zeros((h, w, 3), np.uint8)
    a[:y0] = c[:16][np.arange(-y0, 0) % 16] * np.linspace(0.35, 1, y0)[:, None, None]; a[y0:PISO + 10] = c
    a[PISO + 10:] = c[-26:-22, 60:61].repeat(20, 0)[:h - PISO - 10] * np.linspace(0.9, 0.4, h - PISO - 10)[:, None, None]
    return a

def fondo(base, signo, cosa, n, k, brilla):
    """El cielo del signo: su constelación, el astro que le toca y, cuando bendice Melisa, los pétalos de Matico."""
    im = Image.fromarray(base); d = ImageDraw.Draw(im)
    az = np.random.default_rng(3)
    for i in range(14):  # unas pocas parpadean
        if (n // 8 + i) % 5 == 0: d.point((int(az.integers(0, w)), int(az.integers(0, 130))), fill=(255, 250, 230))
    if cosa and signo not in SIGNOS: im.paste(cosa, (CENTRO[0] - 60, CENTRO[1] - 51 + int(round(1.5 * np.sin(n / 14)))), cosa)
    elif signo in SIGNOS:
        xy, lineas = estrellas(signo)
        for j, (a, b) in enumerate(lineas):  # las líneas se dibujan de a una
            u = min(1, max(0, k * 1.6 - j * 0.35))
            if u: d.line((a, (a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u)), fill=(104, 88, 160))
        for j, (x, y) in enumerate(xy):
            c = ORO if (n // 6 + j) % 9 else (255, 255, 255)
            d.rectangle((x, y - 1, x, y + 1), fill=c); d.rectangle((x - 1, y, x + 1, y), fill=c)
        if cosa: im.paste(cosa, (CENTRO[0] - 60, CENTRO[1] - 60 + int(round(1.5 * np.sin(n / 14)))), cosa)
    if brilla:
        for i in range(26):
            v = 0.5 + 0.5 * az.random(); x = az.integers(0, w) + 5 * np.sin(n / 11 + i); y = (az.integers(0, h) + n * v) % h
            d.rectangle((x, y, x + 1, y + i % 2), fill=[(246, 170, 190), ORO, (250, 236, 220), (190, 160, 240)][i % 4])
    return im

GATOS = {"michi": ("michi-flojo", "michi-ceja", "michi-despedida"), "melisa": ("melisa-quieta", "melisa-tibia"), "maestro": ("maestro-quieto", "maestro-picado"),
         "drako": ("drako-quieto", "drako-contento", "drako-carta"),
         "dolores": ("dolores-quieta", "dolores-radio", "dolores-carta")}
COLOR = {"dolores": (255, 176, 200), "melisa": VERDE, "drako": (255, 184, 112)}
def gato(nombre, cerrado):
    ruta = os.path.join(AQUI, "gatos", nombre + ("-parpadeo" if cerrado else "") + ".png")
    if not os.path.exists(ruta): ruta = os.path.join(AQUI, "gatos", nombre + ".png")
    return Image.open(ruta).convert("RGBA")

def letras(im, p, rotulo):
    """Arriba, el signo (en la letra legible: en la pixel, la C parece una O); al medio, lo que se está diciendo."""
    d = ImageDraw.Draw(im); borde = dict(stroke_width=6, stroke_fill=TINTA); medio = W // 2
    if p.get("signo"):
        d.text((medio, 196), rotulo, font=F(NEG, 40), fill=LILA, anchor="mm", **borde)
        d.text((medio, 278), p["signo"], font=F(NEG, 120 if len(p["signo"]) < 13 else 92), fill=ORO, anchor="mm", **borde)
        if p.get("con"): d.text((medio, 366), ("con " if p["signo"] in SIGNOS else "") + p["con"], font=F(NEG, 46), fill=CREMA, anchor="mm", **borde)
        if p.get("carta"): c = carta(p["carta"], 370, p.get("invertida")); im.paste(c, (medio - c.width // 2, 404))
    else:
        f = F(NEG if any(c.isdigit() for c in rotulo) else PIX, 128)  # en la letra pixel, el 2027 parece otro año
        for i, l in enumerate(partir(d, rotulo, f, 900)): d.text((medio, 420 + i * 132), l, font=f, fill=ORO, anchor="mm", **borde)
    s = 62
    while True:
        f = F(NEG, s); ls = partir(d, p["texto"], f, 900)
        if len(ls) * s * 1.24 <= 320: break
        s -= 4
        if s < 44: raise ValueError(f"No cabe: {p['texto']}")
    y = 1100 - len(ls) * int(s * 1.24)
    for l in ls: d.text((medio, y), l, font=f, fill=COLOR.get(p["quien"], CREMA), anchor="ma", **borde); y += int(s * 1.24)
    d.text((60, 1716), "michitarot.cl", font=F(NEG, 48), fill=ORO, **borde)
    d.text((60, 1778), "Hecho con IA · Palanka", font=F(NOR, 32), fill=CREMA, **borde)

# ---------- El papelito de Drako (Pau, 30-12-2026) ----------
def papelito(im, p, k, u):
    """El papel donde se escribe lo que uno quiere soltar. "escribe": aparece letra a letra; "arde": se quema desde
    abajo; "ceniza": lo que queda. k, segundos desde que parte la toma; u, qué parte de la toma va (0 a 1)."""
    x, y, a, b = 210, 440, 660, 320; que = p["estado"]
    if que == "ceniza":
        c = Image.open(os.path.join(AQUI, "gatos", "ceniza.png")).convert("RGBA").resize((240, 60), Image.NEAREST); im.paste(c, (W // 2 - 120, y + b - 60), c); return
    hoja = Image.new("RGBA", (a, b), (246, 236, 212, 255)); d = ImageDraw.Draw(hoja)
    d.rectangle((0, 0, a - 1, b - 1), outline=(150, 110, 70, 255), width=8)
    for r in range(100, b - 30, 72): d.line((44, r, a - 44, r), fill=(214, 196, 164, 255), width=4)
    f = F(NEG, 58); t = p["papel"]; ls = partir(d, t, f, a - 110); van = int(k * 13) if que == "escribe" else len(t); fila = 34
    for l in ls: d.text((54, fila), l[:max(0, van)], font=f, fill=(70, 48, 92, 255)); van -= len(l) + 1; fila += 72
    if que == "arde":
        q = min(1, max(0, (u - 0.1) / 0.8)); corte = b * (1 - q); m = np.array(hoja); az = np.random.default_rng(5)
        borde = corte + np.repeat(az.integers(-3, 4, a // 12 + 1), 12)[:a] * 6; filas = np.arange(b)[:, None]
        if q: m[filas > borde - 14] = (92, 52, 36, 255); m[filas > borde] = 0
        hoja = Image.fromarray(m); im.paste(hoja, (x, y), hoja)
        if 0 < q < 1:
            ll = Image.open(os.path.join(AQUI, "gatos", "llamas.png")).convert("RGBA"); s = int(k * 9) % 4 * 23
            ll = ll.crop((s, 0, s + 88, 12)).resize((704, 96), Image.NEAREST); im.paste(ll, (x - 22, int(y + corte) - 66), ll)
    else: im.paste(hoja, (x, y), hoja)

# ---------- Sonido ----------
def cajita(largo):
    """Una cajita de música muy bajito: notas sueltas de una escala, sin melodía de nadie."""
    a = np.zeros(int(SR * (largo + 3)), np.float32); az = np.random.default_rng(12); t = np.arange(int(SR * 2.4)) / SR
    for i, donde in enumerate(np.arange(0, largo, 0.42)):
        if az.random() < 0.28: continue
        hz = az.choice([440, 523.3, 587.3, 659.3, 784, 880]) * (0.5 if i % 4 == 0 else 1); j = int(donde * SR)
        a[j:j + len(t)] += ((np.sin(2 * np.pi * hz * t) + 0.3 * np.sin(2 * np.pi * hz * 3.01 * t) * np.exp(-6 * t)) * np.exp(-2.4 * t) * 0.03).astype(np.float32)
    a = a[:round(SR * largo)]; k = np.arange(len(a)) / SR
    return a * np.clip((largo - k) / 1.5, 0, 1)

def main():
    with open(sys.argv[1], encoding="utf-8") as f: g = json.load(f)
    salida = sys.argv[2]; voces = {q: Voz(q) for q in {t["quien"] for t in g["tomas"]}}
    # Los lunes se turnan los tres maullidos; el especial va con el principal.
    dia = datetime.date.fromisoformat(g["fecha"])
    for v in voces.values(): v.turno = dia.toordinal() // 7 % 3 if dia.weekday() == 0 else 0
    partes = [dict(t, texto=x, ultima=x is fs[-1], toma=j) for j, t in enumerate(g["tomas"]) for fs in [frases(t["texto"])] for x in fs]
    pista, tramos, t = [np.zeros(SR // 4, np.float32)], [(0, SR // 4, 0)], SR // 4
    leidas = [x for toma in g["tomas"] for x in voces[toma["quien"]].corrido(frases(toma["texto"]))]
    for i, (p, (a, pausa)) in enumerate(zip(partes, leidas, strict=True)):
        s = np.zeros(int(SR * (0.75 if p["ultima"] else pausa)), np.float32)
        pista += [a, s]; tramos.append((t, t + len(a) + len(s), i)); t += len(a) + len(s)
    voz = np.concatenate(pista); audio = voz + cajita(len(voz) / SR)[:len(voz)]
    prr = maullido("ronroneo"); u = SR // 2; vuelta = np.concatenate([prr[u:-u], prr[-u:] * np.linspace(1, 0, u) + prr[:u] * np.linspace(0, 1, u)])
    for a, b, i in tramos:  # Dolores ronronea bajito mientras habla
        if partes[i]["quien"] == "dolores": audio[a:b] += 0.07 * vuelta[np.arange(a, b) % len(vuelta)]
    wav = salida.replace(".mp4", ".wav")
    with wave.open(wav, "wb") as q:
        q.setnchannels(1); q.setsampwidth(2); q.setframerate(SR); q.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
    with open(salida.replace(".mp4", ".srt"), "w", encoding="utf-8") as f: f.write(subtitulos(partes, tramos))
    base = cielo(); casa = [casita(0), casita(10)] if g.get("lugar") == "casita" else None; cosas = [figura(p) for p in partes]
    gatos = {(q, c): gato(q, c) for qs in GATOS.values() for q in qs for c in (False, True)}
    textos = []
    for p in partes:
        capa = Image.new("RGBA", (W, H)); letras(capa, p, g["rotulo"]); textos.append(capa)
    desde = {}  # cuándo entra cada signo: ahí se dibuja su constelación
    for a, _, i in tramos: desde.setdefault(partes[i].get("signo"), a)
    vista = {j: (min(a for a, _, i in tramos if partes[i]["toma"] == j), max(b for _, b, i in tramos if partes[i]["toma"] == j)) for j in range(len(g["tomas"]))}
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
        "-i", "-", "-i", wav, "-af", "loudnorm=I=-16:TP=-1.5", "-r", "30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-shortest", "-movflags", "+faststart", salida], stdin=subprocess.PIPE)
    k = 0
    for n in range(int(len(voz) / SR * FPS)):
        m = int(n * SR / FPS)
        while k + 1 < len(tramos) and tramos[k][1] <= m: k += 1
        i = tramos[k][2]; p = partes[i]; trozo = voz[m:m + SR // FPS]; habla = float(np.sqrt((trozo ** 2).mean())) > 0.04
        im = fondo(base, p.get("signo"), cosas[i], n, (m - desde[p.get("signo")]) / SR, p["quien"] == "melisa") if not casa else Image.fromarray(casa[n // 10 % 2])
        nombre = p.get("pose") or GATOS[p["quien"]][1 if p["quien"] == "melisa" or i % 2 else 0]
        s = gatos[(nombre, n % 47 in (0, 1))].resize((96, 96), Image.NEAREST); im.paste(s, (42, PISO - 96 - (habla and n // 2 % 2)), s)
        im = im.resize((W, H), Image.NEAREST); im.paste(textos[i], (0, 0), textos[i])
        if p.get("estado"): a, b = vista[p["toma"]]; papelito(im, p, (m - a) / SR, (m - a) / (b - a))
        ff.stdin.write(im.tobytes())
    ff.stdin.close(); assert ff.wait() == 0
    os.remove(wav); print(f"{salida}: {len(voz) / SR:.0f} s")

if __name__ == "__main__":
    main()
