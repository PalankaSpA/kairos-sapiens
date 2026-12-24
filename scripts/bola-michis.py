"""Escena de los michis leyendo la bola de cristal (Pau, 23-12-2026), para la sección
"No hay horóscopo: hay gatos" de la portada. Pixel art de 128x72, escalado x5.
Los gatos son los sprites de Michi Tarot (img/gatos/, copiados de michi-tarot/public).
Dos cuadros (Pau, 23-12-2026: animación sencilla): en el segundo los gatos cierran los
ojos, la bola gira y las chispas cambian. Uso: python3 scripts/bola-michis.py"""
import math, random
from pathlib import Path
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
W, H, ESCALA = 128, 72, 5
def dibujar(cuadro):
    random.seed(7)
    img = Image.new("RGBA", (W, H))
    px = img.load()

    # Fondo: noche morada, más oscura arriba.
    for y in range(H):
        t = y / H
        c = (int(18 + 22 * t), int(12 + 10 * t), int(34 + 26 * t), 255)
        for x in range(W):
            px[x, y] = c
    # Estrellas
    for _ in range(38):
        x, y = random.randrange(W), random.randrange(0, 40)
        px[x, y] = random.choice([(240, 210, 140, 255), (190, 170, 230, 255), (120, 105, 160, 255)])
    # Luna menguante
    for y in range(2, 14):
        for x in range(52, 66):
            if (x - 59) ** 2 + (y - 8) ** 2 <= 30 and (x - 62) ** 2 + (y - 6) ** 2 > 22:
                px[x, y] = (240, 210, 140, 255)

    # Halo de la bola
    cx, cy, r = 64, 43, 11
    for y in range(H):
        for x in range(W):
            d = math.hypot(x - cx, y - cy)
            if r < d < 30:
                a = (1 - (d - r) / 19) ** 2 * 0.55
                R, G, B, _ = px[x, y]
                px[x, y] = (int(R + (170 - R) * a), int(G + (130 - G) * a), int(B + (230 - B) * a), 255)

    # Mesa con mantel
    for y in range(56, H):
        for x in range(W):
            px[x, y] = (54, 30, 70, 255) if y < 58 else (38, 22, 52, 255)
    for x in range(0, W, 6):  # flecos dorados
        px[x, 58] = (201, 169, 110, 255)
        px[x + 1 if x + 1 < W else x, 59] = (150, 120, 70, 255)
    for x in range(W):
        px[x, 56] = (88, 54, 110, 255)

    # Gatos (antes de la bola, para que la bola quede adelante)
    def poner(ruta, x, y, espejo=False):
        g = Image.open(ruta).convert("RGBA")
        if espejo:
            g = g.transpose(Image.FLIP_LEFT_RIGHT)
        img.alpha_composite(g, (x, y))

    poner(RAIZ / ("img/gatos/michidamus-parpadeo.png" if cuadro == 2 else "img/gatos/michidamus.png"), 2, 12)
    poner(RAIZ / ("img/gatos/melisa-ojos-cerrados.png" if cuadro == 2 else "img/gatos/melisa.png"), 78, 12, espejo=True)

    # Pedestal
    for y in range(52, 57):
        w = 6 + (y - 52)
        for x in range(cx - w, cx + w + 1):
            px[x, y] = (120, 90, 50, 255) if y > 52 else (201, 169, 110, 255)
        px[cx - w, y] = px[cx + w, y] = (20, 12, 28, 255)
    # Bola de cristal
    for y in range(cy - r - 1, cy + r + 2):
        for x in range(cx - r - 1, cx + r + 2):
            d = math.hypot(x - cx, y - cy)
            if d <= r:
                t = d / r
                # remolino adentro: el "futuro" (que Michidamus se niega a leer)
                ang = math.atan2(y - cy, x - cx) + d * 0.45 + (1.3 if cuadro == 2 else 0)
                brillo = 0.5 + 0.5 * math.sin(ang * 2)
                base = (int(70 + 80 * brillo * (1 - t)), int(60 + 120 * brillo * (1 - t)), int(150 + 90 * (1 - t)), 255)
                px[x, y] = base
            elif d <= r + 1:
                px[x, y] = (20, 12, 28, 255)
    # Reflejo
    for (x, y) in [(cx - 5, cy - 6), (cx - 4, cy - 6), (cx - 6, cy - 5), (cx - 5, cy - 5), (cx - 6, cy - 4)]:
        px[x, y] = (245, 240, 255, 255)
    # Chispas
    chispas = [(cx - 15, cy - 12), (cx + 14, cy - 14), (cx + 17, cy - 3), (cx - 18, cy - 2), (cx + 9, cy - 21)]
    if cuadro == 2:
        chispas = [(cx - 12, cy - 16), (cx + 16, cy - 9), (cx + 12, cy + 2), (cx - 19, cy - 7), (cx - 6, cy - 22)]
    for (x, y) in chispas:
        for dx, dy in [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)]:
            px[x + dx, y + dy] = (240, 210, 140, 255) if (dx, dy) == (0, 0) else (190, 160, 230, 255)

    nombre = "img/michis-bola.png" if cuadro == 1 else "img/michis-bola-2.png"
    img.resize((W * ESCALA, H * ESCALA), Image.NEAREST).convert("RGB").save(RAIZ / nombre)
    print("listo:", nombre)


for cuadro in (1, 2):
    dibujar(cuadro)
