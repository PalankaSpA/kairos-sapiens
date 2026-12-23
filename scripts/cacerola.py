"""Dibuja la cacerola pixel (boceto de Claude, 23-12-2026; lo retoca Pau).

Uso: python3 scripts/cacerola.py
Escribe img/cacerola.png (24x24, se agranda con image-rendering: pixelated),
icons/cacerola-192.png y -512 (con fondo: el aviso y la app) e icons/cacerola-badge.png
(silueta blanca, la que Android pone en la barra de arriba).
"""
from PIL import Image

P={'k':'#0b0a0f','g':'#8d93a8','l':'#c9cede','w':'#f2f4fb','d':'#5a5f75','m':'#d4b273','n':'#8a6238','y':'#f0d28c','.':None}
G=["........................",
"......y.......y.........",
".......y..y..y.....kkk..",
"..........y.......knmmk.",
".....yy...y..yy..knmmmk.",
".................knmmk..",
"................knmkk...",
"...............knmk.....",
"..............knmk......",
".............knmk.......",
"..kkkkkkkkkkkkkkkkkkk...",
".klwwlllllllllllllgggk..",
".kddddddddddddddddddddk.",
"kkkgllgggggggggggggdkkkk",
"kdkglwgggggggggggdgdkddk",
"k.kglwggggggggggddgdk..k",
"kdkglggggggggggggdgdkddk",
"kkkglggggggggggggggdkkkk",
"..kglggggggggggggggdk...",
"..kglggggggggggggggdk...",
"..kgggggggggggggggddk...",
"...kddddddddddddddkk....",
"....kkkkkkkkkkkkkk......",
"........................"]

cacerola = Image.new("RGBA", (24, 24), (0, 0, 0, 0))
silueta = cacerola.copy()
for y, fila in enumerate(G):
    for x, c in enumerate(fila):
        if P[c]:
            cacerola.putpixel((x, y), tuple(int(P[c][i:i + 2], 16) for i in (1, 3, 5)) + (255,))
            silueta.putpixel((x, y), (255, 255, 255, 255))
cacerola.save("img/cacerola.png")
silueta.resize((96, 96), Image.NEAREST).save("icons/cacerola-badge.png")
fondo = Image.new("RGBA", (32, 32), "#241c36")
fondo.alpha_composite(cacerola, (4, 4))
for lado in (192, 512):
    fondo.convert("RGB").resize((lado, lado), Image.NEAREST).save(f"icons/cacerola-{lado}.png")
