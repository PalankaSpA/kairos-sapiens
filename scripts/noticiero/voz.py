"""La voz de Kairos: Kokoro con acento latino, un toque chileno y pausas de verdad.

Pau: para corregir cómo suena una palabra, agrégala a pronunciacion.txt (una por línea:
como se escribe = como suena).
"""
import os, re, subprocess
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

# Las voces que eligió Pau (27-12-2026): qué estilos se mezclan, cuántos semitonos baja y qué tan rápido habla.
VOCES = {
    "susurro": ({"ef_dora": 0.6, "af_nicole": 0.4}, -1.5, 1.0),  # la favorita de Pau
    "grave": ({"em_alex": 1}, -2.5, 1.0),
    "profunda": ({"em_alex": 0.55, "am_onyx": 0.45}, -1.5, 1.0),
    "lenta": ({"em_alex": 0.6, "am_michael": 0.2, "em_santa": 0.2}, -3, 0.92),
    "dora": ({"ef_dora": 1}, -2, 0.96),
    "mujer": ({"ef_dora": 0.6, "af_bella": 0.4}, -2, 0.95),
}

def voz_del_dia(n):
    """Se turnan: día por medio la susurrada, y entre medio las otras cinco."""
    otras = [v for v in VOCES if v != "susurro"]
    return "susurro" if n % 2 == 0 else otras[n // 2 % len(otras)]

def bajar(a, semitonos):
    """Más grave, como una cinta más lenta: baja también el cuerpo de la voz."""
    r = 2 ** (semitonos / 12)
    filtro = (f"asetrate={int(SR * r)},aresample={SR},atempo={r ** -0.8:.4f},"
              "bass=g=3:f=130,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120")
    crudo = ["-f", "f32le", "-ar", str(SR), "-ac", "1"]
    sale = subprocess.run(["ffmpeg", "-loglevel", "error", *crudo, "-i", "-", "-af", filtro, *crudo, "-"],
                          input=a.astype("<f4").tobytes(), capture_output=True, check=True).stdout
    return np.frombuffer(sale, "<f4")

class Voz:
    def __init__(self, nombre="susurro", chileno=True, lang="es-419"):
        self.k = Kokoro(f"{MODELOS}/kokoro-v1.0.onnx", f"{MODELOS}/voices-v1.0.bin")
        mezcla, self.semitonos, self.velocidad = VOCES[nombre]
        self.estilo = sum(peso * self.k.get_voice_style(v) for v, peso in mezcla.items())
        self.chileno, self.lang = chileno, lang

    def frase(self, texto):
        f = self.k.tokenizer.phonemize(como_suena(texto), self.lang)
        if self.chileno:
            f = chilenizar(f)
        a, sr = self.k.create(f, voice=self.estilo, speed=self.velocidad, is_phonemes=True)
        assert sr == SR
        fuerte = np.flatnonzero(np.abs(a) > 0.01)  # sin el silencio que trae: la pausa la ponemos acá
        return bajar(a[max(0, fuerte[0] - 480): fuerte[-1] + 1800], self.semitonos)

def frases(texto):
    return [x.strip() for x in re.split(r"(?<=[.?!…])\s+", texto) if x.strip()]
