"""Arma el noticiero de Kairos (short del día o especial del domingo): guion.json -> video vertical 1080x1920 con voz y subtítulos.
Uso: python3 noticiero.py guion.json salida.mp4 [voz]
El guion lo escribe worker/noticiero.js. Las voces están en voz.py; sin elegir, se turnan."""
import datetime, io, json, os, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from voz import Voz, frases, voz_del_dia, SR, VOCES, PAUSA_PUNTO, PAUSA_APARTE

import tarot
from fontTools.ttLib import TTFont

REPO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
W, H, FPS = 1080, 1920, 15
FONDO, CREMA, ORO, GRIS, VERDE = (18, 15, 24), (238, 231, 220), (222, 184, 110), (165, 160, 180), (120, 222, 160)
MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
EDICIONES = {"madrugada": 0, "mediamanana": 1, "noche": 2}
DIAS = "lunes martes miércoles jueves viernes sábado domingo".split()
_letras = {}

def F(tipo, s):
    """Las letras del sitio (woff2), abiertas para dibujar."""
    if tipo not in _letras:
        t = TTFont(f"{REPO}/fonts/{tipo}.woff2"); t.flavor = None
        b = io.BytesIO(); t.save(b); _letras[tipo] = b.getvalue()
    return ImageFont.truetype(io.BytesIO(_letras[tipo]), s)

PIX, NEG, NOR = "pixelify-sans-latin-700-normal", "atkinson-hyperlegible-latin-700-normal", "atkinson-hyperlegible-latin-400-normal"

# ---------- Kairos ----------
KAIROS = ["................", ".....kkkkkk.....", "....kSSSSSSk....", "...kSsssssssk...", "...kssssssssk...",
          "...ksGssssGsk...", "...kssssssssk...", "....kssssssk....", ".....kssssk.....", "...kkSssssSkk...",
          "..kSssssssssSk..", ".kSssssssssssSk.", ".ksssssssssssssk", ".ksssssssssssssk"]
COLOR = {"k": (10, 10, 12), "S": (92, 84, 108), "s": (58, 52, 74), "G": (140, 240, 160), "m": (14, 11, 20)}

def kairos(boca, cerrado):
    im = Image.new("RGBA", (16, 14)); px = im.load()
    for y, fila in enumerate(KAIROS):
        for x, c in enumerate(fila):
            if c == "." : continue
            if c == "G" and cerrado: c = "k"
            px[x, y] = COLOR[c] + (255,)
    if boca:  # 1: entreabierta, 2: abierta
        for x in ((7, 8) if boca == 1 else (6, 7, 8, 9)): px[x, 7] = COLOR["m"] + (255,)
    return im.resize((16 * 30, 14 * 30), Image.NEAREST)

# ---------- Estudio ----------
ESC_Y, ESC_H = 230, 720
def estudio():
    base = Image.open(f"{REPO}/img/fondo-pixel.png").convert("RGBA")
    dos = base.copy(); otro = Image.open(f"{REPO}/img/fondo-pixel-2.png").convert("RGBA"); dos.alpha_composite(otro)
    sale = []
    for im in (base, dos):
        im = im.crop((50, 0, 320, 180)).resize((1080, 720), Image.NEAREST).convert("RGB")
        sale.append(im)
    return sale

def mesa(im, letrero="El noticiero de Kairos"):
    d = ImageDraw.Draw(im); y = ESC_Y + ESC_H - 130
    d.rectangle((0, y, W, y + 12), fill=(150, 98, 62)); d.rectangle((0, y + 12, W, y + 130), fill=(92, 56, 42))
    for x in range(0, W, 180): d.rectangle((x, y + 12, x + 4, y + 130), fill=(74, 44, 34))
    # la taza y el micrófono
    d.rectangle((840, y - 64, 912, y), fill=(226, 218, 204)); d.rectangle((912, y - 48, 936, y - 40), fill=(226, 218, 204))
    d.rectangle((928, y - 48, 936, y - 16), fill=(226, 218, 204)); d.rectangle((912, y - 24, 936, y - 16), fill=(226, 218, 204))
    d.rectangle((848, y - 64, 904, y - 56), fill=(66, 40, 30))
    d.rectangle((264, y - 8, 336, y), fill=(30, 26, 40)); d.rectangle((296, y - 88, 304, y - 8), fill=(30, 26, 40))
    d.rectangle((276, y - 152, 324, y - 88), fill=(120, 114, 134)); d.rectangle((276, y - 120, 324, y - 112), fill=(60, 54, 74))
    f = F(PIX, 60); d.text((W / 2, y + 72), letrero, font=f, fill=ORO, anchor="mm")

def partir(d, t, f, ancho):
    ls, cur = [], ""
    for p in t.split():
        if d.textlength((cur + " " + p).strip(), font=f) <= ancho: cur = (cur + " " + p).strip()
        else: ls.append(cur); cur = p
    return ls + [cur]

PISO = 1590  # más abajo, los botones de Shorts y Reels tapan el texto

def paneles_de(partes, fecha):
    """La parte que cambia con cada frase. Si algo no cabe, achica la letra en toda esa noticia."""
    grupo = [p.get("enlace") or i for i, p in enumerate(partes)]; escalas = {}
    for p, g in zip(partes, grupo):
        cabe = next((e for e in (1, 0.92, 0.84, 0.76, 0.68, 0.6) if dibujar_panel(p, fecha, e)[1] <= PISO), None)
        if not cabe: raise ValueError(f"No cabe: {p['texto']}")
        escalas[g] = min(cabe, escalas.get(g, 1))
    return [dibujar_panel(p, fecha, escalas[g])[0] for p, g in zip(partes, grupo)]

def dibujar_panel(p, fecha, escala):
    im = Image.new("RGB", (W, H), FONDO); d = ImageDraw.Draw(im); e = lambda n: int(n * escala)
    d.text((W / 2, 178), fecha, font=F(NOR, 38), fill=GRIS, anchor="mm")
    y = ESC_Y + ESC_H + 50; x = 80; ancho = 860
    d.text((80, 1612), "Un bot por las noticias verdaderas", font=F(NEG, 34), fill=VERDE)
    d.text((80, 1656), "Hecho con IA · Palanka", font=F(NOR, 30), fill=GRIS)
    if p["tipo"] == "michi": return panel_del_michi(im, p, y, escala)
    if p.get("seccion"):
        d.text((x, y), " · ".join(filter(None, (p.get("dia"), p["seccion"]))).upper(), font=F(NEG, 36), fill=VERDE); y += 54
        f = F(NEG, e(58))
        for l in partir(d, p["titular"].rstrip("."), f, ancho): d.text((x, y), l, font=f, fill=ORO); y += e(70)
        y += 26
    if p["tipo"] not in ("dia", "titular"):
        suelto, op = p["tipo"] == "suelto", p["tipo"] == "opina"
        f = F(NEG if suelto else NOR, e(78 if suelto else 54))
        ls = partir(d, p["texto"], f, ancho - (40 if op else 0)); alto = int(f.size * 1.28)
        if op:
            h = 78 + alto * len(ls) + 24
            d.rectangle((x, y, x + ancho + 20, y + h), fill=(38, 32, 38)); d.rectangle((x, y, x + 10, y + h), fill=ORO)
            d.text((x + 40, y + 20), "Kairos opina", font=F(NEG, 36), fill=ORO); y += 78; x += 40
        for l in ls: d.text((x, y), l, font=f, fill=CREMA); y += alto
        y += 24 if op else 14
    if p.get("medio") and p["tipo"] != "opina":
        d.text((80, y), f"Fuente: {p['medio']}", font=F(NOR, 34), fill=GRIS); y += 44
    return im, y

def panel_del_michi(im, p, y, escala):
    d = ImageDraw.Draw(im); x = 80; ancho = 860; tope = y
    if p.get("foto"):
        im.paste(p["foto"], (x, y)); tope = y + p["foto"].height; x += p["foto"].width + 36; ancho -= p["foto"].width + 36
    if p.get("carta"):
        f = F(NEG, int(50 * escala))
        for l in partir(d, p["carta"], f, ancho): d.text((x, y), l, font=f, fill=ORO); y += int(60 * escala)
        y += 16
    f = F(NOR if p.get("carta") else NEG, int((50 if p.get("carta") else 78) * escala))
    for l in partir(d, p["texto"], f, ancho): d.text((x, y), l, font=f, fill=CREMA); y += int(f.size * 1.25)
    return im, max(y, tope)

# ---------- Sonido ----------
def campanita(notas, paso=0.16, largo=1.3, vol=0.16):
    a = np.zeros(int(SR * (paso * len(notas) + largo)), np.float32)
    for i, hz in enumerate(notas):
        t = np.arange(int(SR * largo)) / SR
        s = (np.sin(2 * np.pi * hz * t) + 0.35 * np.sin(4 * np.pi * hz * t)) * np.exp(-4.5 * t) * vol
        j = int(i * paso * SR); a[j:j + len(s)] += s
    return a

def guion_a_partes(g):
    # La historia (opcional): Kairos sale del río de a poco.
    h = g.get("historia") or []
    ps = [dict(tipo="suelto", texto=f, aparte=True, asoma=(i + 1) / (len(h) + 1)) for i, f in enumerate(h)]
    ps += [dict(tipo="suelto", texto=f) for f in frases(g["saludo"])]; ps[-1]["aparte"] = True
    antes = None
    for n in g["noticias"]:
        n = dict(n)
        if g.get("tipo") == "corto": n.pop("dia", None)  # la fecha ya se ve arriba
        elif n.get("dia"):
            d = datetime.date.fromisoformat(n["dia"]); n["dia"] = DIAS[d.weekday()]
            if g.get("tipo") == "especial": n["voz"] = list(VOCES)[d.weekday()]  # una voz por día
        desde = len(ps)
        if n.get("dia") not in (None, antes): ps.append(dict(n, tipo="dia", texto=n["dia"].capitalize() + "."))
        # El titular se lee una vez; mientras, en pantalla va solo. Lo que sigue suma datos (worker/noticiero.js).
        ps.append(dict(n, tipo="titular", texto=n["titular"], aparte=True))
        for tipo, campo in (("que_paso", "quePaso"), ("opina", "opina")):
            fs = [dict(n, tipo=tipo, texto=f) for f in frases(n[campo])]; fs[-1]["aparte"] = True; ps += fs
        ps[desde]["nueva"] = True; antes = n.get("dia")
    if g.get("michi"): ps += tarot.partes(g["michi"], frases)
    c = [dict(tipo="suelto", texto=f) for f in frases(g["cierre"])]; c[-1]["aparte"] = True
    return ps + c

MAXIMO_S = 175  # YouTube toma como Short hasta 3 minutos
MAXIMO_ESPECIAL_S = 870  # sin verificar el teléfono del canal, YouTube acepta hasta 15 minutos

def acortar(g):
    """Saca una noticia cuando el video queda largo: la más larga que no sea la principal."""
    ns = g["noticias"]
    if len(ns) <= 3: return False
    ns.remove(max((n for n in ns if n["titular"] != g.get("principal")), key=lambda n: len(n["titular"]) + len(n["quePaso"]) + len(n["opina"])))
    return True

def capitulos(partes, tramos):
    """Los capítulos de YouTube: el segundo en que parte cada día."""
    inicio = {}
    for a, _, i in tramos: inicio.setdefault(i, a)
    return [[0, "Saludo"]] + [[int(inicio[i] / SR), p["texto"].rstrip(".")] for i, p in enumerate(partes) if p["tipo"] == "dia"] + \
        [[int(inicio[i] / SR), "El tarot de los michis"] for i, p in enumerate(partes) if p["tipo"] == "michi"][:1]

def grabar(voces, partes, dichas):
    """El audio por trozos y, para cada uno, qué parte se muestra."""
    intro = campanita([523, 659, 784]); pista = [intro]; t = len(intro); tramos = [(0, t, 0)]
    for i, p in enumerate(partes):
        if p.get("nueva"):
            c = campanita([784, 659], 0.1, 0.5, 0.09); tramos.append((t, t + len(c), i)); pista.append(c); t += len(c)
        v = voces(p.get("voz"), p["tipo"] == "michi"); clave = (v.nombre, v.velocidad, p["texto"])
        if clave not in dichas: dichas[clave] = v.frase(p["texto"])
        a = dichas[clave]; a = a / np.abs(a).max() * 0.75
        s = np.zeros(int(SR * (PAUSA_APARTE if p.get("aparte") else PAUSA_PUNTO)), np.float32)
        tramos.append((t, t + len(a) + len(s), i)); pista += [a, s]; t += len(a) + len(s)
    return pista, tramos

def main():
    with open(sys.argv[1], encoding="utf-8") as f: g = json.load(f)
    salida = sys.argv[2]; dia = datetime.date.fromisoformat(g["fecha"])
    fija = sys.argv[3] if len(sys.argv) > 3 else ""
    # Tres shorts al día: así en cada uno toca otra voz.
    voz = fija or "robot" if g.get("tipo") == "especial" else fija or voz_del_dia(dia.toordinal() * 3 + EDICIONES.get(g.get("edicion"), 0)); hechas = {}
    def voces(nombre, michi=False):  # Michidamus siempre habla con la suya
        nombre = nombre if michi else fija or nombre or voz
        if nombre not in hechas: hechas[nombre] = Voz(nombre)
        return hechas[nombre]
    especial = g.get("tipo") == "especial"; carta = None
    if especial:
        g.setdefault("michi", tarot.sortear()); carta = tarot.foto(g["michi"])
    maximo = MAXIMO_ESPECIAL_S if especial else MAXIMO_S; fecha = f"{DIAS[dia.weekday()]} {dia.day} de {MESES[dia.month - 1]}"
    apurada = especial; dichas = {}
    while True:
        partes = guion_a_partes(g); pista, tramos = grabar(voces, partes, dichas)
        if sum(map(len, pista)) / SR <= maximo: break
        if not apurada: apurada = True; voces(None).velocidad *= 1.08; continue  # primero, hablar un poco más rápido
        if not acortar(g): break
    if especial: g["capitulos"] = capitulos(partes, tramos)
    with open(sys.argv[1], "w", encoding="utf-8") as f: json.dump(g, f, ensure_ascii=False, indent=1)
    audio = np.concatenate(pista); wav = salida.replace(".mp4", ".wav")
    with wave.open(wav, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
    for p in partes:
        if p.get("carta"): p["foto"] = carta
    gatos = {q: tarot.gato(q) for q in ("flojo", "carta", "carta-parpadeo", "despedida")} if g.get("michi") else {}
    paneles = paneles_de(partes, fecha); fondos = estudio()
    sprites = {(b, c): kairos(b, c) for b in range(3) for c in (False, True)}; cache = {}
    habla = np.zeros(len(audio), bool)
    for (a, b, i) in tramos[1:]: habla[a:b] = True
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
        "-i", "-", "-i", wav, "-af", "loudnorm=I=-16:TP=-1.5", "-r", "30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-shortest", "-movflags", "+faststart", salida], stdin=subprocess.PIPE)
    k = 0
    for n in range(int(len(audio) / SR * FPS)):
        m = int(n * SR / FPS)
        while k + 1 < len(tramos) and tramos[k][1] <= m: k += 1
        trozo = audio[m:m + SR // FPS]; e = float(np.sqrt((trozo ** 2).mean())) if habla[m] else 0
        clave = (tramos[k][2], 0 if e < 0.03 else 1 if e < 0.1 else 2, n % 53 in (0, 1), (n // 10) % 2, (n // 20) % 2)
        if clave not in cache:
            if len(cache) > 60: cache.clear()
            i, boca, cerrado, rio, sube = clave
            asoma = partes[i].get("asoma", 1)
            im = paneles[i].copy(); escena = fondos[rio].copy()
            michi = partes[i].get("pose")
            if michi: sp = gatos["carta-parpadeo" if michi == "carta" and cerrado else michi]
            else: sp = sprites[(boca, cerrado)]
            escena.paste(sp, (W // 2 - 240, ESC_H - 130 - (460 if michi else 390) - sube * 6 + int((1 - asoma) * 330)), sp)
            if asoma < 1: escena = escena.point(lambda c: int(c * (0.3 + 0.7 * asoma)))
            im.paste(escena, (0, ESC_Y)); mesa(im, *(["El tarot de los michis"] if michi else []))
            cache[clave] = im.tobytes()
        ff.stdin.write(cache[clave])
    ff.stdin.close(); assert ff.wait() == 0
    os.remove(wav)
    print(f"{salida}: {len(audio) / SR:.0f} s, voz {voz}")

if __name__ == "__main__":
    main()
