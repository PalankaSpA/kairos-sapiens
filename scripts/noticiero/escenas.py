"""Escenas dibujadas para Kairos youtuber: lo que Kairos dice que hace y no hace.
Se dibujan en 90x160 y se agrandan 12 veces, para que todo quede del mismo píxel."""
import math
from PIL import Image, ImageDraw

A, L = 90, 160
NEGRO, ROJO, ROJO2, CREMA, ORO = (12, 9, 16), (214, 60, 56), (150, 34, 44), (244, 238, 228), (255, 205, 96)
PIEL, LUZ, VERDE = (58, 52, 74), (92, 84, 108), (140, 240, 160)
PALOMA = [["..g....g...", ".ggg..ggg..", "..gggggg...", "...gggggoo.", "....ggg....", "...r..r...."],
          ["...........", "...gggg....", "..gggggg...", ".ggggggoo..", "ggg.ggg....", "g..r..r...."]]

def dibujo(filas, color):
    im = Image.new("RGBA", (max(map(len, filas)), len(filas))); px = im.load()
    for y, f in enumerate(filas):
        for x, c in enumerate(f):
            if c != ".": px[x, y] = color[c] + (255,)
    return im

def vista(fondo, x, y=0):
    return fondo.crop((int(x), int(y), int(x) + A, int(y) + L)).convert("RGB")

def capa(d, x, y, n, fuerza):
    """La capa roja: flamea hacia la izquierda, o cuelga si no hay viento."""
    for i in range(30):
        if fuerza: ola = int(3 * math.sin(n / 3 + i / 4) * i / 30); d.line((x - i, y + ola + i // 5, x - i, y + ola + 15 + i // 3), fill=ROJO if (i + n // 3) % 9 > 2 else ROJO2)
        elif i < 24: d.line((x - i // 5, y + i, x + 27 + i // 5, y + i), fill=ROJO2 if i > 20 or i % 7 == 6 else ROJO)

def puno(d, x0, y0, x1, y1):
    d.line((x0, y0, x1, y1), fill=NEGRO, width=9); d.line((x0, y0, x1, y1), fill=PIEL, width=6)
    d.rectangle((x1 - 5, y1 - 5, x1 + 5, y1 + 4), fill=NEGRO); d.rectangle((x1 - 4, y1 - 4, x1 + 4, y1 + 3), fill=LUZ)

def vuelo(fondo, k, t, n):
    im = vista(fondo, min(225, 20 + t * 62), 6); d = ImageDraw.Draw(im); x, y = 26 + int(t * 5), 52 + int(5 * math.sin(n / 7))
    for i in range(9):  # viento
        lx = 90 - (n * 5 + i * 37) % 130; ly = 22 + i * 11; d.line((lx, ly, lx + 14, ly), fill=(196, 176, 214))
    capa(d, x + 10, y + 20, n, 1); im.paste(k("lentes", 3), (x, y), k("lentes", 3)); puno(d, x + 38, y + 32, x + 53, y + 10)
    return im

def hilo(fondo, k, t, n):
    """El mismo vuelo, visto de más lejos: un hilo y una paloma que no da más."""
    im = vista(fondo, 78 + t * 5, 6); d = ImageDraw.Draw(im); baja = int(t * 5 + 3 * math.sin(n / 5)); mece = int(5 * math.sin(n / 14)); y = 66 + baja; px, py = 45, 24 + baja // 2
    d.line((px, py + 9, 45 + mece, y + 2), fill=CREMA); capa(d, 32 + mece, y + 17, n, 0)
    s = k("pena", 2); im.paste(s, (29 + mece, y), s)
    p = dibujo(PALOMA[n // 3 % 2], {"g": (176, 172, 190), "o": (240, 168, 60), "r": (214, 78, 72)}).resize((22, 12), Image.NEAREST); im.paste(p, (px - 11, py - 3), p)
    for i in range(3):  # suda
        g = (n * 2 + i * 9) % 26; d.rectangle((px + 12 + i * 3, py + g // 2, px + 12 + i * 3, py + g // 2 + 1), fill=(120, 190, 240))
    return im

def inflacion(fondo, k, t, n):
    im = Image.new("RGB", (A, L), (62, 18, 40)); d = ImageDraw.Draw(im)
    for i in range(12):  # rayos
        a = i * math.pi / 6 + n / 40; d.polygon([(52, 68)] + [(52 + 190 * math.cos(a + s), 68 + 190 * math.sin(a + s)) for s in (-.13, .13)], fill=(104, 28, 48))
    ciclo = (t % 0.62) / 0.62; pega = 0.45 < ciclo < 0.75; tira = int(8 * pega); tiem = (n % 2) * 2 * pega
    fx, fy = 47 + tira // 2 + tiem, 28
    flecha = [(0, 62), (9, 44), (18, 52), (27, 26), (20, 23), (37, 6), (42, 30), (35, 28), (22, 66), (11, 58), (5, 70)]
    d.polygon([(fx + a, fy + b) for a, b in flecha], fill=ROJO, outline=NEGRO)
    for ox in (26, 33): d.rectangle((fx + ox, fy + 19, fx + ox + 3, fy + 22), fill=CREMA); d.point((fx + ox + 1, fy + 21), fill=NEGRO)
    d.line((fx + 25, fy + 16, fx + 29, fy + 18), fill=NEGRO); d.line((fx + 33, fy + 18, fx + 37, fy + 16), fill=NEGRO)
    s = k("sospecha", 3); x = -4 + tira; capa(d, x + 10, 86, n, 1); im.paste(s, (x, 68), s); puno(d, x + 38, 100, x + 40 + (14 if pega else 0), 96 - (12 if pega else 0))
    if pega:
        cx, cy = x + 56, 80; d.polygon([(cx + (15 if i % 2 else 7) * math.cos(i * math.pi / 8), cy + (15 if i % 2 else 7) * math.sin(i * math.pi / 8)) for i in range(16)], fill=ORO, outline=NEGRO)
    return im

def micro(fondo, k, t, n):
    av = min(1, t / 1.9); im = vista(fondo, 95 + av * 60, 26); d = ImageDraw.Draw(im)
    b = Image.new("RGBA", (54, 34)); e = ImageDraw.Draw(b); e.rectangle((1, 6, 52, 27), fill=ROJO, outline=NEGRO); e.rectangle((2, 20, 51, 22), fill=CREMA)
    for i in range(3): e.rectangle((4 + i * 10, 9, 11 + i * 10, 16), fill=(150, 200, 226), outline=NEGRO)
    e.rectangle((34, 8, 51, 20), fill=(150, 200, 226), outline=NEGRO); s = k("sorpresa", 1).crop((2, 0, 14, 11)); b.paste(s, (37, 9), s)
    for c in (11, 41): e.ellipse((c - 5, 22, c + 5, 32), fill=NEGRO); e.ellipse((c - 2, 25, c + 2, 29), fill=(150, 146, 164))
    e.rectangle((51, 22, 53, 24), fill=ORO)
    b = b.rotate(24 - 48 * av, expand=True, resample=Image.NEAREST); x = int(-30 + av * 74); y = int(84 - 62 * math.sin(math.pi * (0.12 + av * 0.76)))
    for i in range(6):  # humo y agua verde
        d.rectangle((x - 5 - i * 5, y + 20 + (i * 7 + n) % 9 + i * 2, x - 2 - i * 5, y + 23 + (i * 7 + n) % 9 + i * 2), fill=VERDE if i % 2 else (176, 172, 190))
    im.paste(b, (x, y), b); return im

def torre(fondo, k, t, n):
    im = vista(fondo, 108, 8); d = ImageDraw.Draw(im); tiem = (n // 2 % 2); sube = int(min(1, t / 0.7) * 10); base = 74 - sube; x = 60 + tiem
    d.polygon([(x - 7, base), (x - 7, 26 - sube), (x - 4, 20 - sube), (x + 5, 20 - sube), (x + 8, 26 - sube), (x + 8, base)], fill=(36, 30, 50), outline=NEGRO); d.line((x, 14 - sube, x, 20 - sube), fill=NEGRO)
    for i in range(30):
        if (i * 7 + n // 12) % 3: d.point((x - 5 + i * 5 % 12, 28 - sube + i * 11 % 44), fill=ORO)
    for i in range(7): d.rectangle((x - 8 + i * 3, base + 2 + (n + i * 5) % 16, x - 7 + i * 3, base + 3 + (n + i * 5) % 16), fill=(120, 100, 90))  # tierra que cae
    s = k("lentes", 3); puno(d, 57, 104, x, base + 5); im.paste(s, (14, 78), s)
    d.rectangle((0, 118, A, L), fill=(24, 48, 38)); return im

def disertacion(fondo, k, t, n):
    """Una disertación en grupo: cuatro personas inventadas, sin parecido con nadie, que se miran entre ellas."""
    im = Image.new("RGB", (A, L), (40, 62, 104)); d = ImageDraw.Draw(im); d.rectangle((0, 112, A, L), fill=(74, 52, 44)); d.rectangle((0, 110, A, 112), fill=(28, 40, 70))
    d.rectangle((16, 27, 74, 54), fill=NEGRO); d.rectangle((17, 28, 73, 53), fill=CREMA)  # la cartulina, pegada chueca
    for x in range(20, 71): d.line((x, 41 + int(2 * math.sin(x / 4)), x, 48 + int(2 * math.sin(x / 4))), fill=(94, 200, 130))
    d.polygon([(22, 38), (31, 30), (40, 38)], fill=(120, 96, 80)); d.polygon([(34, 38), (45, 31), (56, 38)], fill=(150, 120, 98)); d.rectangle((60, 31, 65, 36), fill=ORO)
    turno = int(t / 0.55); mira = [(1, 1, -1, -1), (-1, 1, 1, -1), (1, -1, -1, 1), (0, 0, 0, 0)][turno % 4]
    for i, (x, y, piel, pelo) in enumerate(((12, 68, (222, 178, 146), (54, 40, 36)), (34, 64, (196, 148, 116), (32, 28, 34)), (56, 66, (232, 194, 164), (120, 110, 112)), (78, 70, (206, 160, 128), (84, 56, 40)))):
        y += 1 if (n + i * 11) % 60 < 6 else 0
        d.rectangle((x - 10, y + 17, x + 10, 116), fill=NEGRO); d.rectangle((x - 9, y + 18, x + 9, 116), fill=(44, 50, 72)); d.polygon([(x - 3, y + 17), (x + 3, y + 17), (x, y + 25)], fill=CREMA)
        if i in (0, 2): d.rectangle((x - 10, y - 1, x + 10, y + 24), fill=NEGRO); d.rectangle((x - 9, y, x + 9, y + 23), fill=pelo)  # pelo largo
        d.rectangle((x - 8, y - 1, x + 8, y + 17), fill=NEGRO); d.rectangle((x - 7, y, x + 7, y + 16), fill=piel); d.rectangle((x - 7, y, x + 7, y + 3), fill=pelo)
        for ox in (-5, 2): d.rectangle((x + ox, y + 7, x + ox + 3, y + 9), fill=(250, 250, 250)); px = x + ox + 1 + mira[i]; d.rectangle((px, y + 7, px + 1, y + 9), fill=NEGRO)
        d.line((x - 2, y + 13, x + 2, y + 13), fill=(110, 60, 56))
        if (n + i * 17) % 50 < 34: g = (n + i * 17) % 50 // 3; d.rectangle((x + 8, y + 3 + g, x + 8, y + 4 + g), fill=(120, 190, 240))  # la gota de sudor
    d.rectangle((26, 94, 64, 124), fill=NEGRO); d.rectangle((27, 95, 63, 124), fill=(150, 98, 62)); d.rectangle((27, 95, 63, 98), fill=(180, 124, 84)); d.line((45, 86, 45, 94), fill=NEGRO); d.rectangle((44, 84, 46, 87), fill=(150, 146, 164))
    return im

ESCENAS = {"disertacion": disertacion, "vuelo": vuelo, "hilo": hilo, "inflacion": inflacion, "micro": micro, "torre": torre}

def cuadro(cual, fondo, kairos, t, n, cine):
    im = ESCENAS[cual](fondo, kairos, t, n)
    if cine: d = ImageDraw.Draw(im); d.rectangle((0, 0, A, 12), fill=NEGRO); d.rectangle((0, 140, A, L), fill=NEGRO)
    return im.resize((A * 12, L * 12), Image.NEAREST)
