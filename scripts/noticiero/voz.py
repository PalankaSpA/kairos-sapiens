"""La voz de Kairos: Kokoro con acento latino, un toque chileno y pausas de verdad.

Pau: para corregir cómo suena una palabra, agrégala a pronunciacion.txt (una por línea:
como se escribe = como suena).
"""
import os, re
import numpy as np
from kokoro_onnx import Kokoro

AQUI = os.path.dirname(os.path.abspath(__file__))
MODELOS = os.environ.get("KOKORO", "modelos")
SR = 24000
# Silencios, en segundos.
PAUSA_PUNTO = 0.5        # punto seguido
PAUSA_APARTE = 1.0       # punto aparte

def leer_pronunciacion():
    pares = []
    with open(os.path.join(AQUI, "pronunciacion.txt"), encoding="utf-8") as f:
        for l in f:
            if "=" in l and not l.startswith("#"):
                a, b = l.split("=", 1)
                pares.append((a.strip(), b.strip()))
    return sorted(pares, key=lambda p: -len(p[0]))  # primero las más largas

def como_suena(texto):
    t = re.sub(r"(?<=\d)\.(?=\d{3})", "", texto)  # 6.600 -> 6600
    for a, b in leer_pronunciacion():
        t = re.sub(rf"(?<!\w){re.escape(a)}(?!\w)", b, t, flags=re.I)
    return t

def chilenizar(f):
    """Dos rasgos chilenos suaves, sobre los fonemas: la s que se aspira antes de otra
    consonante (los medios -> loh medios; "Kairos" no, para que se entienda el nombre) y la g/j de "gente" y "mujer"."""
    f = re.sub(rf"(?<!kˈaiɾo)s(?= ?[ˈˌ]?[bβdðfɡɣklʎmnɲpɾrtʧxʝʃ])(?!t(?:\W|$))", "h", f)  # "Kast" no: sonaba "Kat"
    f = re.sub(r"x(?=[ˈˌ]?[eiɛj])", "ç", f)
    return f

class Voz:
    def __init__(self, nombre="neutra", chileno=True, lang="es-419", velocidad=1.0):
        self.k = Kokoro(f"{MODELOS}/kokoro-v1.0.onnx", f"{MODELOS}/voices-v1.0.bin")
        e = self.k.get_voice_style
        self.estilo = {"neutra": lambda: 0.5 * e("ef_dora") + 0.5 * e("em_alex"),
                       "alex": lambda: e("em_alex"), "dora": lambda: e("ef_dora")}[nombre]()
        self.chileno, self.lang, self.velocidad = chileno, lang, velocidad

    def frase(self, texto):
        f = self.k.tokenizer.phonemize(como_suena(texto), self.lang)
        if self.chileno:
            f = chilenizar(f)
        a, sr = self.k.create(f, voice=self.estilo, speed=self.velocidad, is_phonemes=True)
        assert sr == SR
        fuerte = np.flatnonzero(np.abs(a) > 0.01)  # sin el silencio que trae: la pausa la ponemos acá
        return a[max(0, fuerte[0] - 480): fuerte[-1] + 1800].astype(np.float32)

def frases(texto):
    return [x.strip() for x in re.split(r"(?<=[.?!…])\s+", texto) if x.strip()]
