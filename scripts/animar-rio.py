"""Segundo cuadro del Mapocho verde (Pau, 23-12-2026: "que cambie el brillo del río").
Toma img/fondo-pixel.png y corre los brillos del agua unos píxeles, para alternar los
dos cuadros en la portada. Uso: python3 scripts/animar-rio.py"""
from pathlib import Path
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
BRILLO = (150, 214, 160)
AGUA = {(60, 150, 110), (34, 110, 84), (20, 72, 60), BRILLO}
im = Image.open(RAIZ / "img/fondo-pixel.png").convert("RGB")
W, H = im.size
a = im.load()
out = im.copy()
b = out.load()
for y in range(int(H * 0.71), int(H * 0.90) + 1):
    fila = [a[x, y] for x in range(W)]
    corrida = 3 if y % 2 else -2  # unas filas para un lado, otras para el otro
    for x in range(W):
        if fila[x] == BRILLO:
            # donde estaba el brillo queda el agua del lado
            vecino = next((fila[x + d] for d in (-1, 1, -2, 2, -3, 3) if 0 <= x + d < W and fila[x + d] in AGUA and fila[x + d] != BRILLO), fila[x])
            b[x, y] = vecino
    for x in range(W):
        if fila[x] == BRILLO:
            nx = x + corrida
            if 0 <= nx < W and fila[nx] in AGUA:
                b[nx, y] = BRILLO
out.save(RAIZ / "img/fondo-pixel-2.png")
print("listo")
