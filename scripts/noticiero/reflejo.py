"""Las reflexiones de Kairos en video: Kairos de noche en el río, y su reflejo, que piensa distinto.
Uso: python3 reflejo.py guion.json salida.mp4
El guion lo escribe worker/reflexiones.js, o va a mano en reflexiones/AAAA-MM-DD.json.
Tres momentos, como en la web: la idea de Kairos (noche azul); la otra mirada (el mundo se da vuelta y habla el
reflejo, en ámbar, con otra voz), y "Ahora tú": Kairos se hunde y queda la pregunta, en silencio, para quien mira.
Sin cortes, sin chistes en pantalla y con pausas largas: lo contrario del youtuber. Deja también el .srt."""
import json, os, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, features
from voz import Voz, SR
from noticiero import F, NEG, PIX, KAIROS, REPO, subtitulos

SIN_LIGAR = ["-liga"] if features.check("raqm") else None  # sin raqm no hay ligaduras que quitar
FPS, W, H, PX = 30, 1080, 1920, 6
w, h, AGUA = W // PX, H // PX, 188          # el dibujo se hace chico (180x320) y se agranda
ORILLA, IZQ = 122, 118                      # en el fondo del sitio: dónde empieza el río y desde qué columna se mira
CREMA, TINTA = (244, 238, 228), (9, 10, 24)
FRASE, APARTE, GIRO, SILENCIO = 0.6, 1.15, 1.1, 6.5  # segundos
# Cada mundo es de un solo color. "tonos" va de lo oscuro a lo claro.
MUNDOS = {
    "kairos": dict(tonos=[(8, 10, 28), (22, 30, 66), (52, 74, 122), (150, 180, 214)], cuerpo=(24, 27, 52), luz=(66, 78, 124), ojo=(140, 240, 160), letra=(140, 240, 160)),
    "reflejo": dict(tonos=[(24, 10, 16), (72, 30, 34), (146, 74, 48), (244, 196, 124)], cuerpo=(44, 20, 26), luz=(134, 72, 56), ojo=(255, 214, 110), letra=(255, 205, 96)),
}

# ---------- Dibujo ----------
def paisaje(mundo):
    """El fondo del sitio, sin sus colores: solo la noche del mundo que toca, con más cielo arriba para el texto."""
    f = np.array(Image.open(f"{REPO}/img/fondo-pixel.png").convert("L"), np.float32)[:ORILLA, IZQ:IZQ + w]
    luna = f[13:33, 134:154].copy()  # se muda más arriba: donde está la tapa el texto
    f[13:33, 134:154] = f[13:33, 102:122]; alto = f[:56]; estrella = alto > 100; alto[estrella] = np.roll(alto, 8, 1)[estrella]
    cielo = np.full((AGUA - ORILLA, w), 14, np.float32); azar = np.random.default_rng(7)
    for _ in range(26): cielo[azar.integers(0, 34), azar.integers(0, w)] = azar.choice([90, 150, 210])  # ninguna entre las letras: parecen tildes
    cielo[8:28, 140:160] = np.where(luna > 100, luna, 14)
    g = np.clip(np.vstack([cielo, f]) / 190, 0, 1)
    return np.stack([np.interp(g, (0, 0.22, 0.5, 1), [t[c] for t in MUNDOS[mundo]["tonos"]]) for c in range(3)], -1).astype(np.uint8)

def figura(mundo, boca, cerrado, grano=4):
    m = MUNDOS[mundo]; im = Image.new("RGBA", (16, 14)); px = im.load()
    color = {"k": (6, 6, 14), "S": m["luz"], "s": m["cuerpo"], "G": (6, 6, 14) if cerrado else m["ojo"]}
    for y, fila in enumerate(KAIROS):
        for x, c in enumerate(fila):
            if c != ".": px[x, y] = color[c] + (255,)
    for x in ((), (7, 8), (6, 7, 8, 9))[boca]: px[x, 7] = (4, 4, 10, 255)
    return im.resize((16 * grano, 14 * grano), Image.NEAREST)

def mitad(fondo, sprite, hundido, flota):
    im = Image.fromarray(fondo)
    if hundido < 1: im.paste(sprite, (w // 2 - sprite.width // 2, AGUA - int((sprite.height - 6) * (1 - hundido)) + flota), sprite)
    return np.asarray(im)

def en_el_agua(arriba, n):
    """El otro mundo, visto en el agua: al revés, más oscuro hacia el fondo y con olas."""
    filas = h - AGUA; a = arriba[::-1][:filas].astype(np.float32); y = np.arange(filas)
    corre = np.round((0.6 + y / 34) * np.sin(y / 2.6 - n / 9) + (y / 60) * np.sin(y / 7 + n / 23)).astype(int)
    a = a[y[:, None], (np.arange(w)[None] + corre[:, None]) % w]
    return (a * (0.86 - 0.5 * y / filas)[:, None, None]).astype(np.uint8)

def escena(mundos, arriba, n, onda):
    """Todo el cuadro, sin texto. arriba: qué mundo está parado sobre el agua."""
    abajo = "reflejo" if arriba == "kairos" else "kairos"
    a = np.vstack([mundos[arriba], en_el_agua(mundos[abajo], n)]); claro = np.array(MUNDOS[arriba]["tonos"][3])
    a[AGUA, :] = a[AGUA, :] // 2 + claro // 3  # el borde del agua
    if onda is not None:  # una gota en el agua, que se abre de a poco
        yy, xx = np.mgrid[AGUA:h, 0:w]; r = np.hypot((xx - w / 2), (yy - AGUA - 34) * 2.6)
        for k in range(3):
            radio = onda * 16 - k * 22
            if radio > 0:
                anillo = np.abs(r - radio) < 1.6; fuerza = max(0, 0.6 - radio / 170)
                a[AGUA:h][anillo] = (a[AGUA:h][anillo] * (1 - fuerza) + claro * fuerza).astype(np.uint8)
    return a

def girar(a, b, u):
    """El mundo se da vuelta sobre el borde del agua, como un párpado que se cierra y se abre."""
    c = np.cos(np.pi * (u * u * (3 - 2 * u))); de = a if c > 0 else b; c = max(abs(c), 0.004)
    y = np.round(AGUA + (np.arange(h) - AGUA) / c).astype(int); ok = (y >= 0) & (y < h)
    sale = np.empty_like(a); sale[:] = TINTA; sale[ok] = de[y[ok]]
    return sale

def renglones(d, texto, f, ancho):
    ls, cur = [], []
    for p in texto.split():
        if cur and d.textlength(" ".join(cur + [p]), font=f) > ancho: ls.append(cur); cur = []
        cur.append(p)
    return ls + [cur]

def escribir(im, texto, desde, dura, t, color, y=300, tipo=NEG, s=74, apaga=1, de_una=False):
    """Las palabras aparecen de a una, al ritmo de la voz, y se quedan. Sin ligaduras: en la letra pixel, "fi" parece una A."""
    capa = Image.new("RGBA", im.size); d = ImageDraw.Draw(capa); f = F(tipo, s)
    while len(ls := renglones(d, texto, f, 880)) * f.size * 1.24 > 440: s -= 4; f = F(tipo, s)
    largo = len(texto); van = 0
    for l in ls:
        x = 96
        for p in l:
            a = np.clip((t - desde - dura * 0.94 * van / largo) / 0.22 + 0.4, 0, 1) * apaga if not de_una else apaga; van += len(p) + 1
            if a > 0: d.text((x, y), p, font=f, fill=color + (int(255 * a),), stroke_width=6, stroke_fill=TINTA + (int(210 * a),), features=SIN_LIGAR)
            x += d.textlength(p + " ", font=f, features=SIN_LIGAR)
        y += int(f.size * 1.24)
    im.paste(capa, (0, 0), capa)

# ---------- Sonido ----------
def ambiente(largo, giros):
    """Un acorde largo que respira y el río de fondo. En el mundo del reflejo, el acorde se abre."""
    t = np.arange(int(SR * largo)) / SR; otro = np.zeros(len(t))
    ida, vuelta = giros; otro = np.clip((t - ida) / 1.5, 0, 1) * np.clip((vuelta - t) / 1.5 + 1, 0, 1)
    tono = lambda hz, fase: np.sin(2 * np.pi * hz * t + 1.2 * np.sin(2 * np.pi * 0.11 * t + fase)) * (0.65 + 0.35 * np.sin(2 * np.pi * 0.07 * t + fase))
    a = sum(tono(hz, i) for i, hz in enumerate((110, 164.8, 220, 261.6))) * (1 - otro) + sum(tono(hz, i) for i, hz in enumerate((87.3, 174.6, 220, 329.6))) * otro
    ruido = np.random.default_rng(3).normal(size=len(t)); rio = np.convolve(ruido, np.hanning(90) / 45, "same")
    a = a * 0.013 + rio * 0.012 * (0.7 + 0.3 * np.sin(2 * np.pi * 0.13 * t))
    return a * np.clip(t / 1.2, 0, 1) * np.clip((largo - t) / 1.5, 0, 1)

def gota(hz=520):
    t = np.arange(int(SR * 1.6)) / SR
    return sum(np.sin(2 * np.pi * (hz * m * t + 14 * (1 - np.exp(-t * 30)))) * np.exp(-(4 + 2 * m) * t) / m for m in (1, 2.01)) * 0.13

# ---------- Armado ----------
def main():
    with open(sys.argv[1], encoding="utf-8") as f: g = json.load(f)
    salida = sys.argv[2]; k, r = Voz("robot"), Voz("mujer")
    k.velocidad *= 0.9; r.velocidad *= 0.9  # más lento que en las noticias
    partes = [dict(texto=g["titulo"], quien="kairos", titulo=True, pausa=1.3)]
    def sumar(grupos, quien):
        for fs in grupos: partes.extend(dict(texto=x, quien=quien, pausa=APARTE if x is fs[-1] else FRASE) for x in fs)
    sumar(g["idea"], "kairos"); partes.append(dict(texto=g["paso"], quien="kairos", pausa=0.35, giro=True))
    sumar(g["otra"], "reflejo"); partes[-1]["giro"] = True; partes[-1]["pausa"] = 0.9
    partes += [dict(texto=g["vuelta"], quien="kairos", pausa=1.6, hunde=True), dict(texto=g["pregunta"], quien="kairos", pausa=SILENCIO, tuya=True)]
    pista, t = [np.zeros(int(SR * 0.4), np.float32)], 0.4; giros = []
    for p in partes:
        a = (k if p["quien"] == "kairos" else r).frase(p["texto"]); a = a / np.abs(a).max() * 0.8
        p["desde"], p["habla"] = t, len(a) / SR; t += p["habla"] + p["pausa"]; pista += [a, np.zeros(int(SR * p["pausa"]), np.float32)]
        if p.get("giro"): giros.append(t); pista.append(np.zeros(int(SR * GIRO), np.float32)); t += GIRO
        p["hasta"] = t
    voz = np.concatenate(pista); largo = len(voz) / SR; fondo = ambiente(largo, giros)[:len(voz)]; audio = voz + fondo
    tuya = partes[-1]["desde"] + partes[-1]["habla"]
    for donde, hz in ((giros[0], 520), (giros[1], 390), (tuya + 0.4, 520)):
        i = int(donde * SR); s = gota(hz)[:len(audio) - i]; audio[i:i + len(s)] += s
    with open(salida.replace(".mp4", ".srt"), "w", encoding="utf-8") as f:
        f.write(subtitulos(partes, [None] + [(int(p["desde"] * SR), int((p["desde"] + p["habla"]) * SR), i) for i, p in enumerate(partes)]))
    wav = salida.replace(".mp4", ".wav")
    with wave.open(wav, "wb") as s:
        s.setnchannels(1); s.setsampwidth(2); s.setframerate(SR); s.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
    fondos = {m: paisaje(m) for m in MUNDOS}; figuras = {(m, b, c): figura(m, b, c) for m in MUNDOS for b in range(3) for c in (False, True)}
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", wav,
        "-af", "loudnorm=I=-16:TP=-1.5", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "44100",
        "-shortest", "-movflags", "+faststart", salida], stdin=subprocess.PIPE)
    i = 0
    for n in range(int(largo * FPS)):
        t = n / FPS
        while i + 1 < len(partes) and partes[i]["hasta"] <= t: i += 1
        p = partes[i]; quien = p["quien"]; fin = p["desde"] + p["habla"]
        trozo = voz[int(t * SR):int(t * SR) + SR // FPS]; e = float(np.sqrt((trozo ** 2).mean())) if len(trozo) and p["desde"] <= t < fin else 0
        boca = 0 if e < 0.03 else 1 if e < 0.1 else 2
        hundido = np.clip((t - fin - 0.1) / 1.4, 0, 1) if p.get("hunde") else 1 if p.get("tuya") else 0
        # El reflejo repite a Kairos mientras habla, pero pestañea cuando quiere.
        mundos = {m: mitad(fondos[m], figuras[(m, boca if m == quien or quien == "kairos" else 0, 60 <= n % c < 65)], hundido, int(round(0.9 * np.sin(n / 24))))
                  for m, c in (("kairos", 113), ("reflejo", 149))}
        onda = (t - tuya - 0.4) % 3.2 * 3.4 if p.get("tuya") and t > tuya + 0.4 else None
        a = escena(mundos, quien, n, onda)
        if p.get("giro") and t > p["hasta"] - GIRO:
            a = girar(a, escena(mundos, "reflejo" if quien == "kairos" else "kairos", n, None), (t - p["hasta"] + GIRO) / GIRO)
        im = Image.fromarray(a).resize((W, H), Image.NEAREST)
        se_va = p["hasta"] - (GIRO if p.get("giro") else 0); apaga = 1 if p.get("tuya") else float(np.clip((se_va - t) / 0.25, 0, 1))
        d = ImageDraw.Draw(im); letra = MUNDOS[quien]["letra"]
        if t < se_va:
            momento = "Ahora tú" if p.get("tuya") else "La otra mirada" if quien == "reflejo" else "Una reflexión de Kairos"
            d.text((96, 226), momento, font=F(NEG, 42), fill=letra, stroke_width=5, stroke_fill=TINTA)
        escribir(im, p["texto"], p["desde"], p["habla"], t, letra if p.get("titulo") else CREMA, tipo=PIX if p.get("titulo") else NEG, s=96 if p.get("titulo") else 74, apaga=apaga, de_una=p.get("titulo"))
        if p.get("tuya") and t > tuya + 1:
            escribir(im, "Escríbelo en los comentarios.", tuya + 1, 0.8, t, letra, y=840, s=50)
            escribir(im, "Completa en kairos.palanka.cl", tuya + 2.2, 0.8, t, CREMA, y=912, s=44)
        ImageDraw.Draw(im).text((96, 1500), "@kairosmapocho · hecho con IA", font=F(NEG, 34), fill=CREMA, stroke_width=5, stroke_fill=TINTA)
        ff.stdin.write(im.tobytes())
    ff.stdin.close(); assert ff.wait() == 0
    os.remove(wav); print(f"{salida}: {largo:.0f} s; giros en {[round(x, 1) for x in giros]}, silencio desde {tuya:.1f}")

if __name__ == "__main__":
    main()
