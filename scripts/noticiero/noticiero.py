"""Arma el noticiero de Kairos (short del día o especial del domingo): guion.json -> video con voz y subtítulos.
Los shorts van en vertical (1080x1920) y el especial en horizontal (1920x1080), con el mismo guion y las mismas noticias.
Uso: python3 noticiero.py guion.json salida.mp4 [voz]
El guion lo escribe worker/noticiero.js. Las voces están en voz.py; sin elegir, se turnan."""
import datetime, io, json, os, re, subprocess, sys, textwrap, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from voz import Voz, frases, voz_del_dia, SR, VOCES, PAUSA_PUNTO, PAUSA_APARTE, parejo

import tarot
from fontTools.ttLib import TTFont

REPO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
FPS = 15
# Dónde va cada cosa. escena: x, y, ancho, alto. recorte: qué parte del fondo se usa (320x180).
# mesa: alto de la mesa. centro: dónde se sienta quien habla. grano: píxeles por celda de Kairos (el michi usa un tercio).
# texto: x, y, ancho y hasta dónde puede bajar.
VERTICAL = dict(w=1080, h=1920, escena=(0, 230, 1080, 720), recorte=(50, 0, 320, 180), mesa=130, centro=540, grano=30, cosas=1, letra=60,
                letras=(), pagina=120, texto=(80, 1000, 860, 1590))  # más abajo, los botones de Shorts y Reels tapan el texto
ANCHO = dict(w=1920, h=1080, escena=(0, 0, 1920, 1080), recorte=(0, 0, 320, 180), mesa=168, centro=450, grano=36, cosas=1.3, letra=66,
             letras=(1.24, 1.12), pagina=170, texto=(950, 130, 840, 800), pantalla=(890, 78, 1862, 842))
FONDO, CREMA, ORO, GRIS, VERDE = (18, 15, 24), (238, 231, 220), (222, 184, 110), (165, 160, 180), (120, 222, 160)
SUAVE = (176, 168, 172)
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

def kairos(boca, cerrado, grano=30):
    im = Image.new("RGBA", (16, 14)); px = im.load()
    for y, fila in enumerate(KAIROS):
        for x, c in enumerate(fila):
            if c == "." : continue
            if c == "G" and cerrado: c = "k"
            px[x, y] = COLOR[c] + (255,)
    if boca:  # 1: entreabierta, 2: abierta
        for x in ((7, 8) if boca == 1 else (6, 7, 8, 9)): px[x, 7] = COLOR["m"] + (255,)
    return im.resize((16 * grano, 14 * grano), Image.NEAREST)

# ---------- Estudio ----------
def estudio(fmt=VERTICAL):
    base = Image.open(f"{REPO}/img/fondo-pixel.png").convert("RGBA")
    dos = base.copy(); dos.alpha_composite(Image.open(f"{REPO}/img/fondo-pixel-2.png").convert("RGBA"))
    return [im.crop(fmt["recorte"]).resize(fmt["escena"][2:], Image.NEAREST).convert("RGB") for im in (base, dos)]

CANAL = "YouTube @kairosmapocho"
# Lo que muestra la mesa cuando el cierre lo nombra. Las horas son las de youtube.py.
AVISOS = {"todos los días": "Cada día, 8:00, 12:30 y 21:00", "domingo": "Domingos, 20:00", "YouTube": CANAL, "Instagram": "Instagram @kairosmapocho", "kairos.palanka.cl": "kairos.palanka.cl"}
LETREROS = ["kairos.palanka.cl", "Instagram @kairosmapocho", "Compárteme, difúndeme"]

def mesa(im, fmt, letrero="El noticiero de Kairos"):
    d = ImageDraw.Draw(im); W = fmt["w"]; _, ey, _, eh = fmt["escena"]; fin = ey + eh; y = fin - fmt["mesa"]; k, cx = fmt["cosas"], fmt["centro"]
    d.rectangle((0, y, W, y + 12), fill=(150, 98, 62)); d.rectangle((0, y + 12, W, fin), fill=(92, 56, 42))
    for x in range(0, W, 180): d.rectangle((x, y + 12, x + 4, fin), fill=(74, 44, 34))
    # la taza y el micrófono, a cada lado
    cosa = lambda x0, r, color: d.rectangle((x0 + r[0] * k, y + r[1] * k, x0 + r[2] * k, y + r[3] * k), fill=color)
    taza, mic = cx + 300, cx - 276 - 24 * (k - 1)
    for r in ((0, -64, 72, 0), (72, -48, 96, -40), (88, -48, 96, -16), (72, -24, 96, -16)): cosa(taza, r, (226, 218, 204))
    cosa(taza, (8, -64, 64, -56), (66, 40, 30))
    cosa(mic, (0, -8, 72, 0), (30, 26, 40)); cosa(mic, (32, -88, 40, -8), (30, 26, 40))
    cosa(mic, (12, -152, 60, -88), (120, 114, 134)); cosa(mic, (12, -120, 60, -112), (60, 54, 74))
    # Las direcciones y las horas van en la letra legible: en la pixel cuesta copiarlas.
    d.text((cx, (y + 14 + fin) / 2), letrero, font=F(NEG if re.search(r"[@.:]", letrero) else PIX, fmt["letra"]), fill=ORO, anchor="mm")

def partir(d, t, f, ancho):
    ls, cur = [], ""
    for p in t.split():
        if d.textlength((cur + " " + p).strip(), font=f) <= ancho: cur = (cur + " " + p).strip()
        else: ls.append(cur); cur = p
    return ls + [cur]

def paginar(partes, largo):
    """Junta frases seguidas en una misma pantalla: así el texto dura más que la frase que se está diciendo.
    Al papá de Pau no le alcanzaba el tiempo para leer (29-12-2026)."""
    antes = None
    for p in partes:
        p.pop("pagina", None)
        if p["tipo"] not in ("suelto", "que_paso", "opina"): antes = None; continue
        clave = (p["tipo"], p.get("enlace"), p.get("titular"), p.get("asoma"))
        if not antes or antes[0] != clave or sum(map(len, antes[1])) + len(p["texto"]) > (largo * 0.75 if p["tipo"] == "suelto" else largo): antes = (clave, [])
        p["pagina"], p["va"] = antes[1], len(antes[1]); antes[1].append(p["texto"])

def renglones(d, pagina, f, ancho):
    """Los renglones de una página: cada palabra con el número de su frase."""
    ls, cur = [], []
    for w in [(p, i) for i, t in enumerate(pagina) for p in t.split()]:
        if cur and d.textlength(" ".join(p for p, _ in cur + [w]), font=f) > ancho: ls.append(cur); cur = []
        cur.append(w)
    return ls + [cur]

def paneles_de(partes, fecha, fmt=VERTICAL):
    """La parte que cambia con cada frase. Si algo no cabe, achica la letra en toda esa noticia."""
    paginar(partes, fmt["pagina"])
    grupo = [p.get("enlace") or i for i, p in enumerate(partes)]; escalas = {}
    for p, g in zip(partes, grupo):
        cabe = next((e for e in fmt["letras"] + (1, 0.92, 0.84, 0.76, 0.68, 0.6) if dibujar_panel(p, fecha, e, fmt)[1] <= fmt["texto"][3]), None)
        if not cabe: raise ValueError(f"No cabe: {p['texto']}")
        escalas[g] = min(cabe, escalas.get(g, 9))
    return [dibujar_panel(p, fecha, escalas[g], fmt)[0] for p, g in zip(partes, grupo)]

def dibujar_panel(p, fecha, escala, fmt=VERTICAL):
    im = Image.new("RGB", (fmt["w"], fmt["h"]), FONDO); d = ImageDraw.Draw(im); e = lambda n: int(n * escala)
    x0, y, ancho, _ = fmt["texto"]; x = x0
    if "pantalla" not in fmt:  # en horizontal, esto va escrito en la mesa
        d.text((fmt["w"] / 2, 178), fecha, font=F(NOR, 38), fill=GRIS, anchor="mm")
        d.text((x, 1612), "Un bot por las noticias verdaderas", font=F(NEG, 34), fill=VERDE)
        d.text((x, 1656), "Hecho con IA · Palanka", font=F(NOR, 30), fill=GRIS)
    if p["tipo"] in ("pregunta", "responde"): return panel_de_pregunta(im, p, x, y, ancho, escala)
    if p["tipo"] == "michi": return panel_del_michi(im, p, x, y, ancho, escala)
    if p.get("seccion"):
        d.text((x, y), " · ".join(filter(None, (p.get("dia"), p["seccion"]))).upper(), font=F(NEG, 36), fill=VERDE); y += 54
        f = F(NEG, e(58))
        for l in partir(d, p["titular"].rstrip("."), f, ancho): d.text((x, y), l, font=f, fill=ORO); y += e(70)
        y += 26
    if p["tipo"] not in ("dia", "titular"):
        suelto, op = p["tipo"] == "suelto", p["tipo"] == "opina"
        f = F(NEG if suelto else NOR, e(78 if suelto else 54))
        ls = renglones(d, p.get("pagina") or [p["texto"]], f, ancho - (40 if op else 0)); alto = int(f.size * 1.28)
        if op:
            h = 78 + alto * len(ls) + 24
            d.rectangle((x, y, x + ancho + 20, y + h), fill=(38, 32, 38)); d.rectangle((x, y, x + 10, y + h), fill=ORO)
            d.text((x + 40, y + 20), "Kairos opina", font=F(NEG, 36), fill=ORO); y += 78; x += 40
        for l in ls:  # la frase que se está diciendo va más clara
            cx = x
            for w, i in l: d.text((cx, y), w, font=f, fill=CREMA if i == p.get("va", 0) else SUAVE); cx += d.textlength(w + " ", font=f)
            y += alto
        y += 24 if op else 14
    if p.get("medio") and p["tipo"] != "opina":
        d.text((x0, y), f"Fuente: {p['medio']}", font=F(NOR, 34), fill=GRIS); y += 44
    return im, y

def panel_de_pregunta(im, p, x, y, ancho, escala):
    """Kairos responde: la pregunta como un comentario, sin decir de quién es, y abajo la respuesta."""
    d = ImageDraw.Draw(im); responde = p["tipo"] == "responde"
    f = F(NEG, int((44 if responde else 60) * escala)); ls = partir(d, f"“{p['pregunta']}”", f, ancho - 80); alto = int(f.size * 1.25)
    h = 84 + alto * len(ls) + 26
    d.rounded_rectangle((x, y, x + ancho + 20, y + h), 24, fill=(44, 40, 58)); d.polygon([(x + 50, y + h), (x + 110, y + h), (x + 50, y + h + 36)], fill=(44, 40, 58))
    d.text((x + 40, y + 24), p["origen"], font=F(NEG, 34), fill=VERDE); y += 84
    for l in ls: d.text((x + 40, y), l, font=f, fill=ORO if responde else CREMA); y += alto
    y += 26 + 60
    if responde:
        f = F(NOR, int(58 * escala))
        for l in partir(d, p["texto"], f, ancho): d.text((x, y), l, font=f, fill=CREMA); y += int(f.size * 1.28)
    return im, y

def panel_del_michi(im, p, x, y, ancho, escala):
    d = ImageDraw.Draw(im); tope = y
    if p.get("foto"):
        im.paste(p["foto"], (x, y)); tope = y + p["foto"].height; x += p["foto"].width + 36; ancho -= p["foto"].width + 36
    if p.get("carta"):
        f = F(NEG, int(50 * escala))
        for l in partir(d, p["carta"], f, ancho): d.text((x, y), l, font=f, fill=ORO); y += int(60 * escala)
        y += 16
    f = F(NOR if p.get("carta") else NEG, int((50 if p.get("carta") else 78) * escala))
    for l in partir(d, p["texto"], f, ancho): d.text((x, y), l, font=f, fill=CREMA); y += int(f.size * 1.25)
    return im, max(y, tope)

def cuadro(panel, escena, sprite, fmt, fecha, asoma=1, sube=0, michi=False, letrero=None):
    """Un cuadro completo: el estudio, quien habla, la mesa y el texto."""
    ex, ey, _, eh = fmt["escena"]; g = fmt["grano"]; escena = escena.copy()
    alto = sprite.height - (20 * g // 30 if michi else g)  # la mesa le tapa el borde de abajo
    escena.paste(sprite, (fmt["centro"] - sprite.width // 2, eh - fmt["mesa"] - alto - sube * 6 + int((1 - asoma) * 11 * g)), sprite)
    if asoma < 1: escena = escena.point(lambda c: int(c * (0.3 + 0.7 * asoma)))
    im = panel.copy(); im.paste(escena, (ex, ey)); mesa(im, fmt, letrero or ("El tarot de los michis" if michi else "El noticiero de Kairos"))
    if "pantalla" in fmt:
        x, y, x2, y2 = fmt["pantalla"]; d = ImageDraw.Draw(im)
        d.rectangle((x - 12, y - 12, x2 + 12, y2 + 12), fill=(10, 10, 12)); d.rectangle((x - 6, y - 6, x2 + 6, y2 + 6), fill=(92, 84, 108))
        im.paste(panel.crop((x, y, x2, y2)), (x, y)); my = fmt["h"] - fmt["mesa"] / 2 + 7
        d.text((x2, my - 24), "Un bot por las noticias verdaderas", font=F(NEG, 38), fill=CREMA, anchor="rm")
        d.text((x2, my + 26), f"{fecha} · Hecho con IA · Palanka", font=F(NOR, 32), fill=(222, 205, 190), anchor="rm")
    return im

# ---------- Sonido ----------
def campanita(notas, paso=0.16, largo=1.3, vol=0.16):
    a = np.zeros(int(SR * (paso * len(notas) + largo)), np.float32)
    for i, hz in enumerate(notas):
        t = np.arange(int(SR * largo)) / SR
        s = (np.sin(2 * np.pi * hz * t) + 0.35 * np.sin(4 * np.pi * hz * t)) * np.exp(-4.5 * t) * vol
        j = int(i * paso * SR); a[j:j + len(s)] += s
    return a

RESPONDE = "Kairos responde"
def partes_de_preguntas(preguntas):
    """La sección de preguntas de la gente. Sin preguntas no sale. Cada una se lee con otra voz y contesta Kairos."""
    ps = [dict(tipo="suelto", texto=f, letreros=[RESPONDE]) for f in frases("Ahora, Kairos responde. Como un youtuber, pero sin silla gamer.")]
    ps[0]["nueva"] = ps[-1]["aparte"] = True
    for i, q in enumerate(preguntas):
        k = dict(pregunta=q["pregunta"], origen=q["origen"], enlace=f"pregunta-{i}", letreros=[RESPONDE])
        ps.append(dict(k, tipo="pregunta", texto=q["pregunta"], voz=["mujer", "profunda", "dora"][i % 3], nueva=True, aparte=True))
        fs = [dict(k, tipo="responde", texto=f) for f in frases(q["responde"])]; fs[-1]["aparte"] = True; ps += fs
    fs = [dict(tipo="suelto", texto=f, letreros=[RESPONDE]) for f in frases("¿Quieres preguntarme algo? Déjalo en los comentarios. Contesto los domingos, y no digo quién preguntó.")]
    fs[-1]["aparte"] = True
    return ps + fs

def guion_a_partes(g):
    # La historia (opcional): Kairos sale del río de a poco.
    h = g.get("historia") or []
    ps = [dict(tipo="suelto", texto=f, aparte=True, asoma=(i + 1) / (len(h) + 1)) for i, f in enumerate(h)]
    if g.get("saludo"): ps += [dict(tipo="suelto", texto=f) for f in frases(g["saludo"])]; ps[-1]["aparte"] = True
    antes = None
    for n in g["noticias"]:
        n = dict(n)
        if g.get("tipo") in ("corto", "diario"): n.pop("dia", None)  # la fecha ya se ve en pantalla
        elif n.get("dia"):
            d = datetime.date.fromisoformat(n["dia"]); n["dia"] = DIAS[d.weekday()]
            if g.get("tipo") == "especial": n["voz"] = list(VOCES)[d.weekday()]  # una voz por día
        desde = len(ps)
        if n.get("dia") not in (None, antes): ps.append(dict(n, tipo="dia", texto=n["dia"].capitalize() + "."))
        # El titular se lee una vez; mientras, en pantalla va solo. Lo que sigue suma datos (worker/noticiero.js).
        ps.append(dict(n, tipo="titular", texto=n["titular"], aparte=True))
        for tipo, campo in (("que_paso", "quePaso"), ("opina", "opina")):
            if not n.get(campo): continue  # una cuña es solo el titular y la opinión
            fs = [dict(n, tipo=tipo, texto=f) for f in frases(n[campo])]; fs[-1]["aparte"] = True; ps += fs
        if g.get("edicion") == "buena":
            for p in ps[desde:]: p["letreros"] = ["Una buena noticia"]
        ps[desde]["nueva"] = True; antes = n.get("dia")
    if g.get("preguntas"): ps += partes_de_preguntas(g["preguntas"])
    if g.get("michi"): ps += tarot.partes(g["michi"], frases)
    c = [dict(tipo="suelto", texto=f) for f in frases(g["cierre"])]; c[-1]["aparte"] = True
    # Al decir la dirección, la mesa la muestra; después, Instagram y el remate (Pau, 27-12-2026).
    desde = next((i for i, p in enumerate(c) if LETREROS[0] in p["texto"]), len(c) - 1); resto = c[desde + 1:]
    c[desde]["letreros"] = LETREROS if not resto else LETREROS[:1]
    for p in resto: p["letreros"] = LETREROS[1:2]
    if resto: resto[-1]["letreros"] = LETREROS[1:] if len(resto) == 1 else LETREROS[2:]
    # Una frase que nombra redes u horarios muestra cada uno en el orden en que los dice.
    for p in c:
        dichos = sorted((k for k in AVISOS if k in p["texto"]), key=p["texto"].index)
        if dichos and dichos != [LETREROS[0]]: p["letreros"] = [AVISOS[k] for k in dichos]
    return ps + c

MAXIMO_S = 175  # YouTube toma como Short hasta 3 minutos
MAXIMO_DIARIO_S = 182  # el noticiero de cada noche: tres minutos (Pau, 29-12-2026), en horizontal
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
    return [[0, "Saludo"]] + [[int(inicio[i] / SR), p["texto"].rstrip(".")] for i, p in enumerate(partes) if p["tipo"] == ("dia" if any(q["tipo"] == "dia" for q in partes) else "titular")] + \
        [[int(inicio[i] / SR), RESPONDE] for i, p in enumerate(partes) if p["tipo"] == "pregunta"][:1] + \
        [[int(inicio[i] / SR), "El tarot de los michis"] for i, p in enumerate(partes) if p["tipo"] == "michi"][:1]

def grabar(voces, partes, dichas):
    """El audio por trozos y, para cada uno, qué parte se muestra."""
    intro = campanita([523, 659, 784]); pista = [intro]; t = len(intro); tramos = [(0, t, 0)]
    for i, p in enumerate(partes):
        if p.get("nueva"):
            c = campanita([784, 659], 0.1, 0.5, 0.09); tramos.append((t, t + len(c), i)); pista.append(c); t += len(c)
        v = voces(p.get("voz"), p["tipo"] == "michi"); clave = (v.nombre, v.velocidad, p["texto"])
        if clave not in dichas: dichas[clave] = v.frase(p["texto"])
        a = parejo(dichas[clave], p["texto"], 0.75)
        s = np.zeros(int(SR * (PAUSA_APARTE if p.get("aparte") else PAUSA_PUNTO)), np.float32)
        tramos.append((t, t + len(a) + len(s), i)); pista += [a, s]; t += len(a) + len(s)
    return pista, tramos

def subtitulos(partes, tramos):
    """El texto exacto en formato SRT. Los automáticos de YouTube escriben lo que oyen ("cairos.palanka.cl")."""
    hora = lambda s: f"{int(s // 3600):02d}:{int(s // 60 % 60):02d}:{int(s % 60):02d},{int(s * 1000 % 1000):03d}"
    sale = []
    for a, b, i in {t[2]: t for t in tramos[1:]}.values():  # el último tramo de cada parte es la voz; el otro, la campanita
        trozos = textwrap.wrap(partes[i]["texto"], 76); largo = sum(map(len, trozos)); t = a / SR
        for x in trozos:
            hasta = t + (b - a) / SR * len(x) / largo
            sale.append((t, hasta, "\n".join(textwrap.wrap(x, 40)))); t = hasta
    return "\n".join(f"{n}\n{hora(a)} --> {hora(b)}\n{x}\n" for n, (a, b, x) in enumerate(sale, 1))

def main():
    with open(sys.argv[1], encoding="utf-8") as f: g = json.load(f)
    salida = sys.argv[2]; dia = datetime.date.fromisoformat(g["fecha"])
    fija = sys.argv[3] if len(sys.argv) > 3 else ""
    # Tres shorts al día: así en cada uno toca otra voz.
    voz = fija or "robot" if g.get("tipo") in ("especial", "diario") else fija or voz_del_dia(dia.toordinal() * 3 + EDICIONES.get(g.get("edicion"), 0)); hechas = {}
    def voces(nombre, michi=False):  # Michidamus siempre habla con la suya
        nombre = nombre if michi else fija or nombre or voz
        if nombre not in hechas: hechas[nombre] = Voz(nombre)
        return hechas[nombre]
    especial = g.get("tipo") == "especial"; diario = g.get("tipo") == "diario"; carta = None; fmt = ANCHO if especial or diario else VERTICAL
    if especial:
        g.setdefault("michi", tarot.sortear()); carta = tarot.foto(g["michi"])
    maximo = MAXIMO_ESPECIAL_S if especial else MAXIMO_DIARIO_S if diario else MAXIMO_S; fecha = f"{DIAS[dia.weekday()]} {dia.day} de {MESES[dia.month - 1]}"
    apurada = especial or diario; dichas = {}
    while True:
        partes = guion_a_partes(g); pista, tramos = grabar(voces, partes, dichas)
        if sum(map(len, pista)) / SR <= maximo: break
        if not apurada: apurada = True; voces(None).velocidad *= 1.08; continue  # primero, hablar un poco más rápido
        if not acortar(g): break
    if especial or diario: g["capitulos"] = capitulos(partes, tramos)
    with open(sys.argv[1], "w", encoding="utf-8") as f: json.dump(g, f, ensure_ascii=False, indent=1)
    with open(salida.replace(".mp4", ".srt"), "w", encoding="utf-8") as f: f.write(subtitulos(partes, tramos))
    audio = np.concatenate(pista); wav = salida.replace(".mp4", ".wav")
    with wave.open(wav, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
    for p in partes:
        if p.get("carta"): p["foto"] = carta
    gatos = {q: tarot.gato(q, fmt["grano"] // 3) for q in ("flojo", "carta", "carta-parpadeo", "despedida")} if g.get("michi") else {}
    paneles = paneles_de(partes, fecha, fmt); fondos = estudio(fmt)
    sprites = {(b, c): kairos(b, c, fmt["grano"]) for b in range(3) for c in (False, True)}; cache = {}
    habla = np.zeros(len(audio), bool)
    for (a, b, i) in tramos[1:]: habla[a:b] = True
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{fmt['w']}x{fmt['h']}", "-r", str(FPS),
        "-i", "-", "-i", wav, "-af", "loudnorm=I=-16:TP=-1.5", "-r", "30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-shortest", "-movflags", "+faststart", salida], stdin=subprocess.PIPE)
    k = 0
    for n in range(int(len(audio) / SR * FPS)):
        m = int(n * SR / FPS)
        while k + 1 < len(tramos) and tramos[k][1] <= m: k += 1
        trozo = audio[m:m + SR // FPS]; e = float(np.sqrt((trozo ** 2).mean())) if habla[m] else 0
        a, b, i = tramos[k]; ls = partes[i].get("letreros") or [None]
        clave = (i, ls[min(len(ls) - 1, max(0, m - a) * len(ls) // (b - a))], 0 if e < 0.03 or partes[i]["tipo"] == "pregunta" else 1 if e < 0.1 else 2, n % 53 in (0, 1), (n // 10) % 2, (n // 20) % 2)
        if clave not in cache:
            if len(cache) > 60: cache.clear()
            i, letrero, boca, cerrado, rio, sube = clave
            michi = partes[i].get("pose")
            if michi: sp = gatos["carta-parpadeo" if michi == "carta" and cerrado else michi]
            else: sp = sprites[(boca, cerrado)]
            im = cuadro(paneles[i], fondos[rio], sp, fmt, fecha, partes[i].get("asoma", 1), sube, bool(michi), letrero)
            cache[clave] = im.tobytes()
        ff.stdin.write(cache[clave])
    ff.stdin.close(); assert ff.wait() == 0
    os.remove(wav)
    print(f"{salida}: {len(audio) / SR:.0f} s, voz {voz}")

if __name__ == "__main__":
    main()
