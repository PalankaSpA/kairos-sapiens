"""Genera los íconos de Kairos (pestaña, celular, app) desde su avatar pixel.

Uso: python3 scripts/iconos.py
Lee img/kairos-avatar.png (1080 px, celdas de 45 px = 24×24 píxeles) y escribe en icons/.
"""
from PIL import Image

CELDA = 45
fuente = Image.open("img/kairos-avatar.png").convert("RGB")
n = fuente.width // CELDA
# Un pixel por celda, tomado del centro, para que escale sin borrones.
avatar = Image.new("RGB", (n, n))
for y in range(n):
    for x in range(n):
        avatar.putpixel((x, y), fuente.getpixel((x * CELDA + CELDA // 2, y * CELDA + CELDA // 2)))


def escalar(img, lado):
    return img.resize((lado, lado), Image.NEAREST)


# Pestaña: recorte ajustado a la sombra (16×16) para que se lea chico.
cerca = avatar.crop((4, 4, 20, 20))
escalar(cerca, 32).save("icons/favicon-32.png")
escalar(cerca, 64).save("icons/favicon-64.png")
# Celular y app: el avatar completo, con su margen (sirve también como maskable).
escalar(avatar, 192).save("icons/kairos-icon-192.png")
escalar(avatar, 528).crop((8, 8, 520, 520)).save("icons/kairos-icon-512.png")
escalar(avatar, 528).crop((8, 8, 520, 520)).save("icons/kairos-icon-maskable-512.png")
# 180 no es múltiplo de 24: 7 px por celda y el borde con el mismo fondo.
apple = Image.new("RGB", (180, 180), avatar.getpixel((0, 0)))
apple.paste(escalar(avatar, 168), (6, 6))
apple.save("icons/kairos-apple-touch-icon.png")
