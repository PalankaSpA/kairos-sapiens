"""Fondo de Kairos: Santiago al atardecer con el Mapocho verde.

La misma escena en dos estilos, con el mismo encuadre:
  img/fondo-clasico.webp  estilizado y suave (estética clásica)
  img/fondo-pixel.png     pixel art de 320x180 (estética pixel; se escala con
                          image-rendering: pixelated)

Uso: python3 scripts/fondo-santiago.py
Todo sale de coordenadas de 0 a 1 y de una semilla fija: si se cambia algo,
cambia igual en las dos versiones. Boceto hecho con código, para que Pau lo
retoque.
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

RAIZ = Path(__file__).resolve().parent.parent
ANCHO, ALTO = 16, 9  # proporción

# Paleta compartida (atardecer de invierno, tonos de la página)
CIELO = [(20, 16, 34), (52, 32, 66), (118, 58, 86), (214, 120, 84), (240, 178, 110)]
CORDILLERA_LEJOS = (120, 96, 140)
CORDILLERA_CERCA = (78, 62, 100)
NIEVE = (246, 206, 196)
NIEVE_SOMBRA = (196, 160, 176)
CIUDAD_LEJOS = (58, 44, 74)
CIUDAD = (36, 28, 48)
VENTANA = (255, 196, 112)
CERRO = (30, 46, 40)
CERRO_LUZ = (52, 74, 58)
VIRGEN = (236, 232, 220)
ARBOL = (24, 52, 38)
ARBOL_LUZ = (44, 86, 56)
MURO = (92, 76, 70)
MURO_SOMBRA = (60, 50, 50)
RIO = [(60, 150, 110), (34, 110, 84), (20, 72, 60)]
RIO_BRILLO = (150, 214, 160)
PUENTE = (70, 56, 60)
PRIMER_PLANO = (14, 12, 20)


def perfil(semilla, n, base, amplitud, rugosidad):
    """Alturas (0..1 desde arriba) de una línea de cerros, por desplazamiento de punto medio."""
    r = random.Random(semilla)
    pts = [base + r.uniform(-amplitud, amplitud) for _ in range(2)]
    amp = amplitud
    while len(pts) < n:
        nuevos = []
        for a, b in zip(pts, pts[1:]):
            nuevos += [a, (a + b) / 2 + r.uniform(-amp, amp)]
        nuevos.append(pts[-1])
        pts = nuevos
        amp *= rugosidad
    return pts[:n]


def edificios():
    r = random.Random(7)
    lejos, cerca = [], []
    x = 0.30
    while x < 1.0:
        w = r.uniform(0.012, 0.03)
        lejos.append((x, w, r.uniform(0.04, 0.10)))
        x += w * r.uniform(0.7, 1.0)
    x = 0.34
    while x < 1.0:
        w = r.uniform(0.016, 0.038)
        cerca.append((x, w, r.uniform(0.03, 0.08)))
        x += w * r.uniform(0.9, 1.2)
    return lejos, cerca


def arboles():
    r = random.Random(11)
    out = []
    x = -0.02
    while x < 1.03:
        out.append((x, r.uniform(0.016, 0.03)))
        x += r.uniform(0.018, 0.034)
    return out


class Lienzo:
    def __init__(self, w, h, pixel):
        self.w, self.h, self.pixel = w, h, pixel
        self.img = Image.new("RGB", (w, h))
        self.d = ImageDraw.Draw(self.img)

    def p(self, x, y):
        return (round(x * self.w), round(y * self.h))

    def poly(self, pts, color):
        self.d.polygon([self.p(x, y) for x, y in pts], fill=color)

    def rect(self, x0, y0, x1, y1, color):
        a, b = self.p(x0, y0), self.p(x1, y1)
        self.d.rectangle([a[0], a[1], max(a[0], b[0] - 1), max(a[1], b[1] - 1)], fill=color)

    def elipse(self, cx, cy, rx, ry, color):
        self.d.ellipse([*self.p(cx - rx, cy - ry), *self.p(cx + rx, cy + ry)], fill=color)


BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def mezcla(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def degradado(c, y0, y1, colores, x0=0.0, x1=1.0):
    """Degradado vertical: suave en el clásico, en bandas con trama en el pixel."""
    a, b = c.p(x0, y0), c.p(x1, y1)
    alto = max(1, b[1] - a[1])
    for py in range(a[1], b[1]):
        t = (py - a[1]) / alto * (len(colores) - 1)
        i = min(int(t), len(colores) - 2)
        f = t - i
        if c.pixel:
            for px in range(a[0], b[0]):
                umbral = (BAYER[py % 4][px % 4] + 0.5) / 16
                c.img.putpixel((px, py), colores[i + 1] if f > umbral else colores[i])
        else:
            c.d.line([(a[0], py), (b[0], py)], fill=mezcla(colores[i], colores[i + 1], f))


def escena(c):
    r = random.Random(3)
    horizonte = 0.62

    # Cielo y estrellas
    degradado(c, 0, horizonte, CIELO)
    for _ in range(40):
        x, y = r.random(), r.random() * 0.22
        s = 0.0016 if not c.pixel else 0
        c.rect(x, y, x + max(s, 1 / c.w), y + max(s * 16 / 9, 1 / c.h), (230, 220, 240))
    # Luna
    c.elipse(0.82, 0.13, 0.022, 0.022 * 16 / 9, (246, 232, 210))
    c.elipse(0.828, 0.122, 0.02, 0.02 * 16 / 9, CIELO[1])

    # Cordillera de los Andes, con nieve
    for semilla, base, amp, color, conNieve in [
        (21, 0.36, 0.07, CORDILLERA_LEJOS, True),
        (34, 0.45, 0.05, CORDILLERA_CERCA, False),
    ]:
        alturas = perfil(semilla, 65, base, amp, 0.55)
        pts = [(i / 64, h) for i, h in enumerate(alturas)]
        c.poly(pts + [(1, horizonte), (0, horizonte)], color)
        if conNieve:
            nieve = base - 0.01
            for i in range(64):
                (xa, ya), (xb, yb) = pts[i], pts[i + 1]
                if min(ya, yb) < nieve:
                    yc = min(nieve, max(ya, yb) + 0.012)
                    c.poly([(xa, ya), (xb, yb), (xb, max(yb, yc)), (xa, max(ya, yc))],
                           NIEVE if yb >= ya else NIEVE_SOMBRA)

    # Ciudad lejana y cercana, con ventanas encendidas
    lejos, cerca = edificios()
    for x, w, h in lejos:
        c.rect(x, horizonte - 0.02 - h, x + w, horizonte, CIUDAD_LEJOS)
    # Gran Torre Santiago: alta y afinándose arriba
    tx = 0.70
    c.poly([(tx, horizonte), (tx, 0.25), (tx + 0.006, 0.215), (tx + 0.024, 0.215),
            (tx + 0.03, 0.25), (tx + 0.03, horizonte)], CIUDAD)
    c.rect(tx + 0.013, 0.19, tx + 0.017, 0.215, CIUDAD)
    # Torre Entel con su antena
    ex = 0.53
    c.rect(ex, 0.40, ex + 0.012, horizonte, CIUDAD)
    c.rect(ex - 0.004, 0.40, ex + 0.016, 0.415, CIUDAD)
    c.rect(ex + 0.005, 0.33, ex + 0.007, 0.40, CIUDAD)
    for x, w, h in cerca:
        c.rect(x, horizonte - h, x + w, horizonte, CIUDAD)
    rv = random.Random(5)
    paso_x, paso_y = 0.006, 0.012
    for x, w, h in cerca + [(tx, 0.03, horizonte - 0.25), (ex, 0.012, horizonte - 0.42)]:
        y = horizonte - h + paso_y
        while y < horizonte - paso_y:
            xx = x + 0.003
            while xx < x + w - 0.004:
                if rv.random() < 0.28:
                    c.rect(xx, y, xx + 0.0025, y + 0.005, VENTANA)
                xx += paso_x
            y += paso_y

    # Cerro San Cristóbal con la Virgen
    cerro = [(0.0, 0.40), (0.06, 0.36), (0.14, 0.30), (0.19, 0.275), (0.22, 0.27),
             (0.26, 0.29), (0.33, 0.37), (0.40, 0.46), (0.46, 0.56), (0.48, horizonte),
             (0.0, horizonte)]
    c.poly(cerro, CERRO)
    c.poly([(0.19, 0.275), (0.22, 0.27), (0.26, 0.29), (0.33, 0.37), (0.36, 0.41),
            (0.30, 0.36), (0.24, 0.30)], CERRO_LUZ)
    c.rect(0.2035, 0.225, 0.2085, 0.27, VIRGEN)  # pedestal y figura
    c.rect(0.199, 0.262, 0.213, 0.272, VIRGEN)
    c.elipse(0.206, 0.22, 0.004, 0.007, VIRGEN)

    # Parque Forestal: árboles en la orilla
    orilla = 0.66
    c.rect(0, horizonte, 1, orilla + 0.02, ARBOL)
    for x, rad in arboles():
        c.elipse(x, orilla - rad * 0.6, rad, rad * 1.4, ARBOL)
        c.elipse(x - rad * 0.3, orilla - rad * 1.0, rad * 0.5, rad * 0.6, ARBOL_LUZ)

    # Muros del canal y el Mapocho verde
    c.rect(0, orilla + 0.02, 1, 0.71, MURO)
    c.rect(0, 0.70, 1, 0.71, MURO_SOMBRA)
    degradado(c, 0.71, 0.90, RIO)
    rb = random.Random(9)
    for _ in range(70):
        y = rb.uniform(0.72, 0.89)
        x = rb.random()
        largo = rb.uniform(0.01, 0.05) * (0.5 + (y - 0.71) * 3)
        c.rect(x, y, x + largo, y + max(1 / c.h, 0.003), RIO_BRILLO if rb.random() < 0.5 else RIO[0])
    # Reflejo de la Gran Torre en el agua
    for i in range(10):
        y = 0.72 + i * 0.016
        c.rect(tx + 0.004 + (i % 3) * 0.002, y, tx + 0.026 - (i % 2) * 0.004, y + 0.005, (90, 170, 130))

    # Puente de fierro con arcos (sobre el río, a la derecha)
    px0, px1, py = 0.56, 0.98, 0.70
    c.rect(px0, py - 0.012, px1, py + 0.006, PUENTE)
    for i in range(4):
        a = px0 + (px1 - px0) * i / 4
        b = a + (px1 - px0) / 4
        m = (a + b) / 2
        arco = [(a, py + 0.006)] + [
            (m + (b - a) / 2 * math.cos(math.pi - k * math.pi / 12),
             py + 0.006 + 0.05 * math.sin(k * math.pi / 12)) for k in range(13)
        ] + [(b, py + 0.006)]
        # pilar
        c.rect(b - 0.006, py, b + 0.006, 0.80, PUENTE)
        # baranda (palitos)
        for k in range(8):
            xx = a + (b - a) * k / 8
            c.rect(xx, py - 0.026, xx + 0.002, py - 0.012, PUENTE)
        c.poly([(a, py + 0.006), (b, py + 0.006)] + arco[::-1], PUENTE)
        c.poly(arco, RIO[0] if False else PUENTE)
    c.rect(px0, py - 0.028, px1, py - 0.024, PUENTE)
    # el hueco bajo los arcos deja ver el agua
    for i in range(4):
        a = px0 + (px1 - px0) * i / 4 + 0.008
        b = px0 + (px1 - px0) * (i + 1) / 4 - 0.008
        m = (a + b) / 2
        hueco = [(m + (b - a) / 2 * math.cos(math.pi - k * math.pi / 16),
                  0.79 - 0.07 * math.sin(k * math.pi / 16)) for k in range(17)]
        c.poly(hueco + [(b, 0.80), (a, 0.80)], RIO[1])

    # Orilla de abajo, oscura (donde va el texto)
    degradado(c, 0.90, 1.0, [RIO[2], PRIMER_PLANO, PRIMER_PLANO])


def main():
    # Pixel: se dibuja directo en 320x180, sin suavizado
    px = Lienzo(320, 180, pixel=True)
    escena(px)
    px.img.save(RAIZ / "img" / "fondo-pixel.png")

    # Clásico: se dibuja al doble y se reduce (bordes suaves), con un velo de bruma
    k = Lienzo(3840, 2160, pixel=False)
    escena(k)
    img = k.img.resize((1920, 1080), Image.LANCZOS)
    bruma = img.filter(ImageFilter.GaussianBlur(3))
    img = Image.blend(img, bruma, 0.25)
    img.save(RAIZ / "img" / "fondo-clasico.webp", quality=82)


if __name__ == "__main__":
    main()
