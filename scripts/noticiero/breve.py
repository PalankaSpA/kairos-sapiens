"""Los reels breves de los michis: de 8 a 15 segundos, un solo chiste y el gato en primer plano (Pau, 30-12-2026:
"Subamos los signos por separado con su especial breve"; el de los doce signos juntos se veía 6 segundos en promedio).
Uso: python3 breve.py guion.json salida.mp4
Sin saludo ni cierre: el primer cuadro ya trae el tema, la frase y el gato, y el final calza con el principio.
Guion: {"formato": "breve", "titular", "comparte", "signo"?, "con"?, "tomas": [{"quien", "texto", "pose"?, "papel"?, "estado"?}]}."""
import json, os, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw
from voz import Voz, SR, frases
from noticiero import F, NEG, partir
from horoscopo import (AQUI, FPS, W, H, PISO, CREMA, ORO, TINTA, LILA, COLOR, SIGNOS, ASTROS, GATOS,
                       astro, cajita, cielo, fondo, gato, papelito)

MAXIMO = 16  # segundos: más que eso ya no es breve
BORDE = dict(stroke_width=8, stroke_fill=TINTA)

def poses(g): return {t.get("pose") or GATOS[t["quien"]][0] for t in g["tomas"]}

def cabe(d, texto, ancho, alto, grande, chica):
    """La letra más grande con que el texto cabe en su caja."""
    for s in range(grande, chica - 1, -4):
        f = F(NEG, s); ls = partir(d, texto, f, ancho)
        if len(ls) * s * 1.2 <= alto and all(d.textlength(l, font=f) <= ancho for l in ls): return f, s, ls
    raise ValueError(f"No cabe: {texto}")

def letras(im, g, p):
    d = ImageDraw.Draw(im); papel = bool(p.get("estado"))
    if g.get("signo"):
        f, s, _ = cabe(d, g["signo"], 940, 230, 190, 130)
        d.text((W // 2, 270), g["signo"], font=f, fill=ORO, anchor="mm", **BORDE)
        d.text((W // 2, 398), f"2027 con {g['con']}", font=F(NEG, 52), fill=LILA, anchor="mm", **BORDE)
    else:
        f, s, ls = cabe(d, g["titular"], 940, 230, 96, 64); y = 300 - len(ls) * s * 0.6
        for l in ls: d.text((W // 2, y), l, font=f, fill=ORO, anchor="ma", **BORDE); y += s * 1.2
    f, s, ls = cabe(d, p["texto"], 940, 100 if papel else 340, 78, 54); y = 800 if papel else 460
    for l in ls: d.text((W // 2, y), l, font=f, fill=COLOR.get(p["quien"], CREMA), anchor="ma", **BORDE); y += s * 1.2
    d.text((60, 1690), "michitarot.cl", font=F(NEG, 44), fill=ORO, **BORDE)
    d.text((60, 1746), g.get("comparte", "") + (" · " if g.get("comparte") else "") + "Hecho con IA", font=F(NEG, 34), fill=CREMA, **BORDE)

def main():
    with open(sys.argv[1], encoding="utf-8") as f: g = json.load(f)
    salida = sys.argv[2]; voces = {q: Voz(q) for q in {t["quien"] for t in g["tomas"]}}
    partes = [dict(t, texto=x, toma=j, ultima=x is fs[-1]) for j, t in enumerate(g["tomas"]) for fs in [frases(t["texto"])] for x in fs]
    leidas = [x for t in g["tomas"] for x in voces[t["quien"]].corrido(frases(t["texto"]))]
    pista, tramos, t = [], [], 0
    for i, (p, (a, pausa)) in enumerate(zip(partes, leidas, strict=True)):
        s = np.zeros(int(SR * (g["tomas"][p["toma"]].get("espera", 0.35) if p["ultima"] else min(pausa, 0.2))), np.float32)
        pista += [a, s]; tramos.append((t, t + len(a) + len(s), i)); t += len(a) + len(s)
    voz = np.concatenate(pista); dura = len(voz) / SR; assert dura <= MAXIMO, f"dura {dura:.1f} s"
    wav = salida.replace(".mp4", ".wav"); audio = voz + cajita(dura)[:len(voz)]
    with wave.open(wav, "wb") as q:
        q.setnchannels(1); q.setsampwidth(2); q.setframerate(SR); q.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
    base = cielo(); cosa = astro(ASTROS[g["con"]]).resize((66, 66), Image.NEAREST) if g.get("con") else None
    gatos = {(q, c): gato(q, c).resize((144, 144), Image.NEAREST) for q in poses(g) for c in (False, True)}
    textos = []
    for p in partes: capa = Image.new("RGBA", (W, H)); letras(capa, g, p); textos.append(capa)
    vista = {j: (min(a for a, _, i in tramos if partes[i]["toma"] == j), max(b for _, b, i in tramos if partes[i]["toma"] == j)) for j in range(len(g["tomas"]))}
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
        "-i", "-", "-i", wav, "-af", "loudnorm=I=-16:TP=-1.5", "-r", "30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-shortest", "-movflags", "+faststart", salida], stdin=subprocess.PIPE)
    k = 0
    for n in range(int(dura * FPS)):
        m = int(n * SR / FPS)
        while k + 1 < len(tramos) and tramos[k][1] <= m: k += 1
        i = tramos[k][2]; p = partes[i]; a, b = vista[p["toma"]]; va = (m - a) / SR; trozo = voz[m:m + SR // FPS]; habla = float(np.sqrt((trozo ** 2).mean())) > 0.04
        im = fondo(base, g.get("signo") if g.get("signo") in SIGNOS else None, None, n, 9, p["quien"] == "melisa")
        if cosa: im.paste(cosa, (114, 134 + int(round(2 * np.sin(n / 9)))), cosa)
        # El gato entra con un saltito en cada cambio, menos al principio: el primer cuadro es la portada.
        salto = [-9, -4, 2][int(va * FPS)] if p["toma"] and va * FPS < 3 else 0
        s = gatos[(p.get("pose") or GATOS[p["quien"]][0], n % 47 in (20, 21))]
        im.paste(s, (0 if cosa else 18, PISO - 144 + salto - 2 * (habla and n // 2 % 2)), s)
        im = im.resize((W, H), Image.NEAREST)
        if p.get("estado"): papelito(im, p, va, (m - a) / (b - a))
        im.paste(textos[i], (0, 0), textos[i]); ff.stdin.write(im.tobytes())
    ff.stdin.close(); assert ff.wait() == 0
    os.remove(wav); print(f"{salida}: {dura:.1f} s")

if __name__ == "__main__":
    main()
