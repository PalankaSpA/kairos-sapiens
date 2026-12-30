"""Kairos youtuber: shorts de humor donde Kairos hace los videos típicos de un youtuber, desde el Mapocho.
Uso: python3 youtuber.py guion.json salida.mp4
A pantalla completa, con cortes, acercamientos y subtítulos grandes. Usa la voz de la marca (voz.py) y el
fondo del sitio. La música y los efectos los genera el código: no hay nada con licencia.
Guion: {"titulo", "rotulo", "tomas": [{"texto", "camara", "cara", "cosa", "golpe", "pausa", ...}]}.
En "texto", *así* va en dorado. Una toma también puede ser una "escena" dibujada (escenas.py), con otra "voz" y con franjas de
"cine", o un "clip" de un video nuestro que ya salió (carpeta clips), con su propio sonido y sin texto.
"tele" es un trozo corto de una grabación real, {"clip", "fuente", "leyenda", "cuenta"}: se ve en la tele dibujada, con su
fuente, mientras Kairos mira callado. "cuenta" es el segundo desde el que corre el reloj de nadie contesta."""
import json, os, re, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw
from voz import Voz, SR
from noticiero import F, NEG, PIX, NOR, KAIROS, COLOR, REPO
from escenas import cuadro

FPS, W, H = 30, 1080, 1920
CREMA, ORO, VERDE, TINTA = (244, 238, 228), (255, 205, 96), (140, 240, 160), (12, 9, 16)
AGUA = 141  # a qué altura del fondo le llega el agua a Kairos
# Dónde mira la cámara: centro x, borde de arriba y alto, en píxeles del fondo (320x180). El último, cuánto se corre Kairos.
CAMARAS = {"cerca": (118, 88, 84, 0), "medio": (150, 75, 106, 0), "cerro": (52, 30, 136, 130), "torre": (228, 30, 136, -190),
           "puente": (246, 84, 92, -60), "agua": (100, 104, 72, 0), "cara": (128, 101, 62, 0),
           "tele": (150, 64, 106, 0)}  # deja sitio arriba para la grabación real

# ---------- Cosas en píxeles ----------
PALETA = {"k": (16, 13, 22), "w": (240, 234, 222), "g": (150, 146, 164), "d": (92, 88, 108), "o": (240, 168, 60), "y": (255, 214, 110), "r": (214, 78, 72),
          "b": (150, 98, 62), "B": (104, 64, 44), "v": (94, 200, 130), "V": (44, 120, 84), "p": (196, 176, 214), "a": (96, 160, 220)}
COSAS = {
    "carro": ["kk............", ".kk...........", "..kgkgkgkgkgkg", "..gkgkgkgkgkg.", "..kgkgkgkgkgk.", "...kgkgkgkgk..", "...kkkkkkkkk..", "...k.......k..", "..kkkkkkkkkk..", "...kk.....kk..", "...kk.....kk.."],
    "pato": ["....vvv.....", "...vvkvv....", "...vvvvvoo..", "...vvvvv....", "....www.....", ".b..bbbbb...", ".bbbbBBbbb..", "..bbBBBbbb..", "...bbbbbb..."],
    "lechuga": ["....vv..vvv...", "..vvwvvvvwvv..", ".vvVvvwwvvVvv.", ".vwvvkvvkvvwv.", "vvvVvkvvkvVvvv", "vVvvvvvvvvvvVv", "vvwvvvkkvvvwvv", ".vvVvvvvvvVvv.", ".VvvwvvvvwvvV.", "..VVvvwwvvVV..", "....VVwwVV...."],
    "paloma": ["...ggg.....", "..ggrgg....", "..ggggoo...", "..vpvg.....", ".ggggggg...", ".gddddgggg.", "..gdddggggg", "...gggg....", "....r.r...."],
    "aro": ["...yyyyyy...", "..ywwwwwwy..", ".ywy....ywy.", "ywy......ywy", "ywy......ywy", "ywy......ywy", "ywy......ywy", ".ywy....ywy.", "..ywwwwwwy..", "...yyyyyy...", ".....kk.....", ".....kk.....", ".....kk.....", ".....kk....."],
    "placa": ["bbbbbbbbbbbb", "bBbbbbbbbbBb", "bbbbkkbbbbbb", "bbbbkkkbbbbb", "bbbbkkkkbbbb", "bbbbkkkbbbbb", "bbbbkkbbbbbb", "bbbbbbbbbbbb", "bBkkkkkkkkBb", "bbbbbbbbbbbb"],
    "impresora": ["...wwwwwwww...", "...wggggggw...", "...wwwwwwww...", ".dddddddddddd.", "dggggggggggggd", "dgggggggggrgvd", "dggggggggggggd", "dkkkkkkkkkkkkd", ".dwwwwwwwwwwd.", "..wggggggggw..", "..wwwwwwwwww..", "..wgggggwwww..", "..wwwwwwwwww.."],
    "cafe": ["...g...g....", "....g...g...", "...g...g....", "............", ".wwwwwwwww..", ".wBBBBBBBwww", ".wwwwwwwww.w", ".wwwwwwwww.w", ".wwwwwwwwww.", "..wwwwwww...", "...wwwww...."],
    "reloj": [".rr......rr.", "rrkkkkkkkkrr", ".kwwwwwwwwk.", "kwwwwkwwwwwk", "kwwwwkwwwwwk", "kwwwwkkkwwwk", "kwwwwwwwwwwk", ".kwwwwwwwwk.", "..kkkkkkkk..", ".kk......kk."],
    "papel": ["wwwwwwwww..", "wggggggwww.", "wwwwwwwwwww", "wgggggggggw", "wwwwwwwwwww", "wggggggggww", "wwwwwwwwwww", "wgggggggggw", "wwwwwwwwwww", "wgggggwwwww", "wwwwwwwwwww", "wwwwwwrrrww", "wwwwwwwwwww"],
}

def pixeles(filas, color, grano):
    ancho = max(map(len, filas)); im = Image.new("RGBA", (ancho, len(filas))); px = im.load()
    for y, f in enumerate(filas):
        for x, c in enumerate(f):
            if c != ".": px[x, y] = color[c] + (255,)
    return im.resize((ancho * grano, len(filas) * grano), Image.NEAREST)

def kairos(cara, boca, cerrado, grano):
    """Kairos con gestos: normal, sorpresa, sospecha, pena, lentes o copa (serio)."""
    im = Image.new("RGBA", (16, 14)); px = im.load(); ojo, negro = COLOR["G"] + (255,), COLOR["k"] + (255,)
    for y, fila in enumerate(KAIROS):
        for x, c in enumerate(fila):
            if c != ".": px[x, y] = COLOR["s" if c == "G" else c] + (255,)
    for i, x in enumerate((5, 10)):
        if cara == "lentes": continue
        if cerrado: px[x, 5] = negro; continue
        px[x, 5] = ojo
        if cara == "sorpresa": px[x, 4] = ojo
        if cara == "sospecha": px[x, 4] = negro; px[x + (1 if i == 0 else -1), 4] = negro
        if cara == "pena": px[x + (-1 if i == 0 else 1), 4] = negro; px[x, 6] = (120, 190, 240, 255)
    if cara == "lentes":
        for x in range(4, 12): px[x, 4] = negro
        for x in (4, 5, 6, 9, 10, 11): px[x, 5] = negro
        px[5, 5] = px[10, 5] = (110, 110, 140, 255)
    if boca:
        for x in ((7, 8) if boca == 1 else (6, 7, 8, 9)): px[x, 7] = COLOR["m"] + (255,)
        if boca == 2 and cara == "sorpresa": px[7, 8] = px[8, 8] = COLOR["m"] + (255,)
    return im.resize((16 * grano, 14 * grano), Image.NEAREST)

# ---------- Sonido ----------
def seg(s): return np.arange(int(SR * s)) / SR
def golpe():  # el "bum" del remate
    t = seg(0.9); return np.sin(2 * np.pi * (46 * t + 9 * (1 - np.exp(-t * 14)))) * np.exp(-4.5 * t) * 0.6
def corte():  # un "plop" corto al cambiar de toma
    t = seg(0.09); return np.sin(2 * np.pi * (420 * t + 2600 * t ** 2)) * np.exp(-34 * t) * 0.14
def triste():  # tres notas para abajo
    return np.concatenate([np.sign(np.sin(2 * np.pi * hz * seg(d))) * np.exp(-2.5 * seg(d)) * 0.06 for hz, d in ((311, .2), (293, .2), (277, .55))])
def brillo():
    t = seg(0.5); return sum(np.sin(2 * np.pi * hz * t) * np.exp(-7 * t) * 0.07 for hz in (1046, 1318, 1568))
EFECTOS = {"golpe": golpe, "triste": triste, "brillo": brillo}

def musica(largo, animo):
    """Un arpegio de consola vieja, muy bajito. Alegre para los videos de youtuber, lento para los tristes."""
    paso = 0.15 if animo != "triste" else 0.42
    vueltas = ([(262, 330, 392, 523), (220, 262, 330, 440), (175, 220, 262, 349), (196, 247, 294, 392)] if animo != "triste"
               else [(220, 262, 330, 262), (175, 220, 262, 220), (147, 175, 220, 175), (165, 208, 247, 208)])
    a = np.zeros(int(SR * largo) + SR, np.float32); n = 0
    while n * paso < largo:
        acorde = vueltas[n // 8 % 4]; t = seg(paso * (0.9 if animo != "triste" else 1.8)); i = int(n * paso * SR)
        s = np.sign(np.sin(2 * np.pi * acorde[n % 4] * t)) * np.exp(-9 * t if animo != "triste" else -3 * t) * 0.022
        if n % 4 == 0: s = s + np.sin(2 * np.pi * acorde[0] / 2 * t) * np.exp(-5 * t) * 0.07
        s = s[:len(a) - i]; a[i:i + len(s)] += s; n += 1
    return a[:int(SR * largo)]

def epica(largo):
    """Tambores y bajos de tráiler, para las escenas de cine."""
    a = np.zeros(int(SR * largo) + SR, np.float32); n = 0
    while n * 0.3 < largo:
        i = int(n * 0.3 * SR); t = seg(0.5); fuerte = 0.34 if n % 4 == 0 else 0.15
        a[i:i + len(t)] += np.sin(2 * np.pi * (52 * t + 5 * (1 - np.exp(-t * 20)))) * np.exp(-9 * t) * fuerte; n += 1
    t = np.arange(len(a)) / SR; nota = np.array([110, 110, 131, 98])[(t // 1.2).astype(int) % 4]
    return (a + sum(np.sin(2 * np.pi * np.cumsum(nota * m) / SR) / m for m in (1, 2, 3, 4)) * 0.035)[:int(SR * largo)]

CLIPS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "clips")
def sonido_clip(archivo):
    return np.frombuffer(subprocess.run(["ffmpeg", "-loglevel", "error", "-i", f"{CLIPS}/{archivo}", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-"], capture_output=True, check=True).stdout, "<f4")
def cuadros_clip(archivo, W=W, H=H):
    crudo = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", f"{CLIPS}/{archivo}", "-vf", f"fps={FPS},scale={W}:{H}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(crudo, np.uint8).reshape(-1, H, W, 3)

# ---------- Subtítulos ----------
def trozos(texto):
    """La frase, partida solo si es muy larga. Cada palabra lleva si va en dorado."""
    palabras, oro = [], False
    for p in texto.split():
        if p.startswith("*"): oro = True
        palabras.append((p.replace("*", ""), oro))
        if re.search(r"\*[.,:;?!…]*$", p): oro = False
    # Al papá de Pau no le alcanzaba el tiempo para leer (29-12-2026): antes iban de a tres o cuatro palabras y duraban
    # menos de un segundo. Ahora va la frase completa, y solo se parte la que no cabe en tres renglones.
    sale, cur = [], []
    largo = lambda t: len(" ".join(x for x, _ in t))
    for i, p in enumerate(palabras):
        cur.append(p); quedan = largo(palabras[i + 1:])
        if quedan and re.search(r"[.,:;?!…]$", p[0]) and largo(cur) >= 24 and quedan >= 24 and largo(cur) + quedan > PAGINA: sale.append(cur); cur = []
        elif quedan >= 18 and largo(cur) + 12 > PAGINA: sale.append(cur); cur = []
    return sale + ([cur] if cur else [])

PAGINA = 66  # letras que caben a la vez
def subtitulo(im, trozo, y, escala):
    """La frase en uno, dos o tres renglones, centrados en `y`."""
    d = ImageDraw.Draw(im); s = int(88 * escala)
    while True:
        f = F(NEG, s); lineas, cur = [], []
        for p in trozo:
            if cur and d.textlength(" ".join(x for x, _ in cur + [p]), font=f) > 900: lineas.append(cur); cur = []
            cur.append(p)
        lineas.append(cur)
        if len(lineas) <= 3 and all(d.textlength(" ".join(x for x, _ in l), font=f) <= 920 for l in lineas): break
        s -= 4
    alto = int(s * 1.16); y -= alto * (len(lineas) - 1) / 2
    for l in lineas:
        x = (W - d.textlength(" ".join(p for p, _ in l), font=f)) / 2
        for p, oro in l:
            d.text((x, y), p, font=f, fill=ORO if oro else CREMA, anchor="lm", stroke_width=10, stroke_fill=TINTA); x += d.textlength(p + " ", font=f)
        y += alto

def rotulo(im, texto, y=300):
    """El título del video en el primer cuadro: se entiende sin sonido."""
    d = ImageDraw.Draw(im); lineas = texto.split("\n"); tipo = NEG if re.search(r"\d", texto) else PIX; f = F(tipo, 118)  # la pixel no se entiende en números
    while max(d.textlength(l, font=f) for l in lineas) > 860: f = F(tipo, f.size - 4)
    alto = int(f.size * 1.06); ancho = max(d.textlength(l, font=f) for l in lineas)
    d.rectangle(((W - ancho) / 2 - 34, y - 20, (W + ancho) / 2 + 34, y + alto * len(lineas) + 26), fill=TINTA)
    for i, l in enumerate(lineas): d.text((W / 2, y + alto * i + alto / 2), l, font=f, fill=ORO, anchor="mm")

def pantalla(im, v, flota):
    """Kairos reacciona: una tele dibujada con el medio y el titular. Nunca se usan imágenes ni audio del video."""
    d = ImageDraw.Draw(im); x, y, x2 = 110, 246 + flota, 970; f = F(NEG, 54); lineas, cur = [], ""
    for p in v["titular"].split():
        if d.textlength(f"{cur} {p}", font=f) < 780: cur = f"{cur} {p}".strip()
        else: lineas.append(cur); cur = p
    lineas.append(cur); y2 = y + 126 + 64 * len(lineas) + 24
    d.rectangle((x - 26, y - 26, x2 + 26, y2 + 26), fill=TINTA); d.rectangle((x - 14, y - 14, x2 + 14, y2 + 14), fill=(104, 64, 44)); d.rectangle((x, y, x2, y2), fill=(28, 34, 58))
    d.rectangle((x, y, x2, y + 92), fill=(190, 52, 48)); d.polygon([(x + 36, y + 24), (x + 36, y + 68), (x + 74, y + 46)], fill=CREMA)
    d.text((x + 100, y + 46), v["medio"], font=F(NEG, 48), fill=CREMA, anchor="lm")
    for i, l in enumerate(lineas): d.text((x + 48, y + 116 + 64 * i), l, font=f, fill=CREMA)

TELE = (60, 330, 960, 540)  # dónde va la grabación real: x, y, ancho y alto
def tele(im, cuadro, t, dentro):
    x, y, a, h = TELE; d = ImageDraw.Draw(im)
    d.rectangle((x - 26, y - 106, x + a + 26, y + h + 26), fill=TINTA); d.rectangle((x - 14, y - 94, x + a + 14, y + h + 14), fill=(104, 64, 44)); d.rectangle((x, y - 80, x + a, y), fill=(190, 52, 48))
    d.text((x + 24, y - 40), f"Video real: {t['fuente']}", font=F(NEG, 40), fill=CREMA, anchor="lm"); im.paste(Image.fromarray(cuadro), (x, y))
    lineas = t.get("leyenda", "").split("\n") if t.get("cuenta") is None or dentro < t["cuenta"] else []
    for i, l in enumerate(lineas): d.text((W / 2, 1490 + i * 70), l, font=F(NEG, 56), fill=CREMA, anchor="mm", stroke_width=9, stroke_fill=TINTA)
    if t.get("cuenta") is not None and dentro >= t["cuenta"]:
        d.text((W / 2, 1510), f"{int(dentro - t['cuenta'])} s sin respuesta", font=F(NEG, 84), fill=ORO, anchor="mm", stroke_width=11, stroke_fill=TINTA)

# ---------- Armado ----------
def main():
    with open(sys.argv[1], encoding="utf-8") as f: g = json.load(f)
    salida = sys.argv[2]; tomas = g["tomas"]; pista, t = [], 0
    voces = {v: Voz(v) for v in {p.get("voz", g.get("voz", "robot")) for p in tomas}}; clips = {p["clip"]: cuadros_clip(p["clip"]) for p in tomas if p.get("clip")}
    clips.update({p["tele"]["clip"]: cuadros_clip(p["tele"]["clip"], TELE[2], TELE[3]) for p in tomas if p.get("tele")})
    for i, p in enumerate(tomas):
        grabado = p.get("clip") or p.get("tele", {}).get("clip")
        a = sonido_clip(grabado) if grabado else voces[p.get("voz", g.get("voz", "robot"))].frase(p["texto"].replace("*", "")); a = a / np.abs(a).max() * 0.8
        pausa = p.get("pausa", 0.16)
        if not grabado: pausa = max(pausa, max(1.2, len(p["texto"]) / 14) - len(a) / SR)  # que se alcance a leer
        s = np.zeros(int(SR * pausa), np.float32)
        p["desde"], p["habla"], p["hasta"] = t, t + len(a), t + len(a) + len(s); pista += [a, s]; t = p["hasta"]
        if grabado: p["sub"] = []; continue
        ts = trozos(p["texto"]); largos = [len(" ".join(x for x, _ in tr)) + 3 for tr in ts]; c = np.cumsum([0] + largos) / sum(largos)
        p["sub"] = [(p["desde"] + len(a) * c[k], tr) for k, tr in enumerate(ts)]
    solo_voz = np.concatenate(pista); fondo_musical = musica(len(solo_voz) / SR, g.get("animo"))[:len(solo_voz)].copy()
    for i, p in enumerate(tomas):  # el clip trae su sonido, y las escenas de cine van con tambores
        if p.get("clip") or p.get("tele"): fondo_musical[p["desde"]:p["hasta"]] = 0
        if p.get("cine") and not (i and tomas[i - 1].get("cine")):
            fin = next((q["desde"] for q in tomas[i:] if not q.get("cine")), len(solo_voz)); fondo_musical[p["desde"]:fin] = epica((fin - p["desde"]) / SR + 0.1)[:fin - p["desde"]]
    audio = solo_voz + fondo_musical
    def poner(s, donde):
        s = s[:len(audio) - donde]; audio[donde:donde + len(s)] += s
    for i, p in enumerate(tomas):
        if i: poner(corte(), p["desde"])
        if p.get("efecto"): poner(EFECTOS[p["efecto"]](), p["habla"] - int(SR * 0.05) if p["efecto"] != "brillo" else p["desde"])
    wav = salida.replace(".mp4", ".wav")
    with wave.open(wav, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
    base = Image.open(f"{REPO}/img/fondo-pixel.png").convert("RGBA"); dos = base.copy(); dos.alpha_composite(Image.open(f"{REPO}/img/fondo-pixel-2.png").convert("RGBA"))
    fondos = []
    for b in (base, dos):  # el río sigue hacia abajo: el fondo original termina en negro y el video es alto
        b = b.convert("RGB"); largo = Image.new("RGB", (320, 240)); largo.paste(b); agua = b.crop((0, 130, 320, 158))
        for j, y in enumerate((158, 186, 214)): largo.paste(agua if j % 2 else agua.transpose(Image.FLIP_TOP_BOTTOM), (0, y))
        fondos.append(largo)
    if g.get("animo") == "triste": fondos = [Image.blend(b, b.convert("L").convert("RGB"), 0.75) for b in fondos]
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", wav,
        "-af", "loudnorm=I=-14:TP=-1.5", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "44100",
        "-shortest", "-movflags", "+faststart", salida], stdin=subprocess.PIPE)
    k = 0
    for n in range(int(len(audio) / SR * FPS)):
        m = int(n * SR / FPS)
        while k + 1 < len(tomas) and tomas[k]["hasta"] <= m: k += 1
        p = tomas[k]; dentro = (m - p["desde"]) / SR; avance = (m - p["desde"]) / (p["hasta"] - p["desde"])
        cx, arriba, alto, corre = CAMARAS[p.get("camara", "medio")]
        dibujada = p.get("clip") or p.get("escena")
        remate = p.get("efecto") == "golpe" and m > p["habla"] - SR * 0.05  # en el remate, la cámara salta más cerca
        zoom = (1 + 0.05 * avance) * (1.16 if remate else 1) * (1 + 0.05 * max(0, 1 - dentro / 0.12))
        h = alto / zoom; w = h * W / H; ancla = min(AGUA - 14, arriba + alto * 0.55); y0 = ancla - (ancla - arriba) / zoom
        if g.get("animo") == "triste" and not remate: y0 += 0.25 * np.sin(n / 21)  # cámara en mano
        x0 = min(max(0, cx - w / 2), 320 - w); y0 = min(max(0, y0), 240 - h)
        fondo = fondos[n // 20 % 2]; im = fondo.resize((W, H), Image.NEAREST, box=(x0, y0, x0 + w, y0 + h)); px = H / h
        agua = int((AGUA - y0) * px); trozo = solo_voz[m:m + SR // FPS]; e = float(np.sqrt((trozo ** 2).mean())) if m < p["habla"] and len(trozo) else 0
        texto_y = min(1480, agua + 170) if agua < 1360 else agua - int(14 * max(18, px * 2.05)) - 40; cosa = p.get("cosa"); flota = int(8 * np.sin(n / 9))
        if p.get("clip"): im = Image.fromarray(clips[p["clip"]][min(int(dentro * FPS), len(clips[p["clip"]]) - 1)])
        if p.get("escena"):
            habla = 0 if e < 0.03 or p.get("voz") else 1 if e < 0.1 else 2
            im = cuadro(p["escena"], fondo, lambda cara, grano: kairos(cara, habla, n % 97 < 4, grano), dentro, n, p.get("cine")); texto_y = 1480 if not p.get("cine") else 1560
        if p.get("kairos", True) and not dibujada:
            grano = max(18, int(p.get("grano", px * 2.05)))
            sp = kairos(p.get("cara", "normal"), 0 if e < 0.03 or p.get("tele") else 1 if e < 0.1 else 2, n % 97 < 4, grano)
            sale = 1 if k else min(1, 0.55 + dentro * 3)  # aparece desde el agua
            x = W // 2 - sp.width // 2 + corre; y = agua - int(sp.height * 0.86 * sale) + flota
            nivel = agua + (0 if sale == 1 else 0)
            frente = im.crop((0, nivel, W, H)); im.paste(sp, (x, y), sp); im.paste(frente, (0, nivel))
            d = ImageDraw.Draw(im); q = max(6, grano // 4)
            for j, o in enumerate((0, 26, 60)):  # las ondas alrededor
                a = sp.width // 2 + o + int(10 * np.sin(n / 9 + j)); d.rectangle((W // 2 + corre - a, nivel + j * 2 * q, W // 2 + corre + a, nivel + j * 2 * q + q), fill=(120, 214, 150) if g.get("animo") != "triste" else (150, 170, 160)) if j == 0 else [
                    d.rectangle((W // 2 + corre + sg * a - 40, nivel + j * 2 * q, W // 2 + corre + sg * a + 40, nivel + j * 2 * q + q), fill=(94, 190, 128) if g.get("animo") != "triste" else (130, 150, 140)) for sg in (-1, 1)]
        if p.get("tele"): c = clips[p["tele"]["clip"]]; tele(im, c[min(int(dentro * FPS), len(c) - 1)], p["tele"], dentro)
        if p.get("video"): pantalla(im, p["video"] if isinstance(p["video"], dict) else g["video"], flota // 3)
        if cosa:
            c = pixeles(COSAS[cosa["que"]], PALETA, cosa.get("grano", 30)); salto = int(60 * max(0, 1 - dentro / 0.15))
            cx_, cy_ = cosa.get("x", 800) - c.width // 2, cosa.get("y", 800) - c.height // 2 + flota // 2 + salto
            im.paste(c, (cx_, cy_), c)
            if cosa.get("letra"):
                d = ImageDraw.Draw(im); d.text((cosa.get("x", 800), cy_ + c.height + 34), cosa["letra"], font=F(PIX, 54), fill=CREMA, anchor="mm", stroke_width=8, stroke_fill=TINTA)
        for desde, tr in p["sub"]:
            if m >= desde: actual, a_desde = tr, desde
        if p["sub"]: subtitulo(im, actual, texto_y, 1 + 0.09 * max(0, 1 - (m - a_desde) / SR / 0.09))
        if k < g.get("rotulo_hasta", 1): rotulo(im, g["rotulo"])
        elif p.get("rotulo"): rotulo(im, p["rotulo"])
        if p.get("fuente"):  # un dato real siempre muestra de dónde sale
            d = ImageDraw.Draw(im); d.text((60, 236), f"Fuente: {p['fuente']}", font=F(NEG, 42), fill=ORO, anchor="lm", stroke_width=7, stroke_fill=TINTA)
        if p.get("cine") and dentro < 0.1: im = Image.blend(im, Image.new("RGB", im.size, CREMA), 0.8 * (1 - dentro / 0.1))  # destello al cortar
        if not p.get("clip"): d = ImageDraw.Draw(im); d.text((60, 178), "@kairosmapocho" + ("" if p.get("tele") else " · hecho con IA"), font=F(NEG, 34), fill=CREMA, anchor="lm", stroke_width=5, stroke_fill=TINTA)
        ff.stdin.write(im.tobytes())
    ff.stdin.close(); assert ff.wait() == 0
    os.remove(wav); print(f"{salida}: {len(audio) / SR:.0f} s")

if __name__ == "__main__":
    main()
