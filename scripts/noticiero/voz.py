"""La voz de Kairos: Kokoro con acento latino y pausas de verdad.

Sin tocar los fonemas (Pau, 28-12-2026): aspirar la s sonaba venezolano y ablandar la j sonaba a "sh".
Lo chileno va en las palabras del guion, no en el acento.

Pau: para corregir cómo suena una palabra, agrégala a pronunciacion.txt (una por línea:
como se escribe = como suena).
"""
import os, re, subprocess, wave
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
    # Las direcciones se dicen con "punto" (Pau, 27-12-2026): michitarot.cl -> michitarot punto ce ele
    t = re.sub(r"(?<!\w)[a-z0-9-]+(?:\.[a-z0-9-]+)*\.cl(?!\w)", lambda m: re.sub(r"cl$", "ce ele", m[0].replace(".", " punto "), flags=re.I), t, flags=re.I)
    for a, b in leer_pronunciacion():
        t = re.sub(rf"(?<!\w){re.escape(a)}(?!\w)", b, t, flags=re.I)
    return t

# Lo que en español no se escribe con letras y la voz sí sabe decir: la "sh" de Washington (Pau, 30-12-2026).
SONIDOS = {"wˈasinton": "wˈaʃinton"}

def fonemas(k, texto, lang):
    f = k.tokenizer.phonemize(como_suena(texto), lang)
    for a, b in SONIDOS.items():
        f = f.replace(a, b)
    return f

# Todas hablan más rápido que al principio, con las mismas pausas (Pau, 28-12-2026).
RAPIDEZ = 1.15

# Las voces que eligieron Pau y Rocío (27-12-2026) y que se turnan: qué estilos se mezclan,
# cuántos semitonos baja y qué tan rápido habla.
VOCES = {
    "susurro": ({"ef_dora": 0.6, "af_nicole": 0.4}, -1.5, 1.0),
    "grave": ({"em_alex": 1}, -2.5, 1.0),
    "profunda": ({"em_alex": 0.55, "am_onyx": 0.45}, -1.5, 1.0),
    "lenta": ({"em_alex": 0.6, "am_michael": 0.2, "em_santa": 0.2}, -3, 0.92),
    "dora": ({"ef_dora": 1}, -2, 0.96),
    "mujer": ({"ef_dora": 0.6, "af_bella": 0.4}, -2, 0.95),
    "robot": ({"ef_dora": 0.5, "em_alex": 0.5}, -1, 0.95),  # la voz de la marca: robótica, pero que se entienda
}
# La de Michidamus, solo para él: aguda (Pau, 27-12-2026), pero suave (Pau, 30-12-2026): con algo de
# susurro, un poco menos aguda, más lenta y sin el brillo que raspa.
MICHI = {"michi": ({"em_alex": 0.5, "em_santa": 0.2, "af_nicole": 0.3}, 3, 0.94),
         "maestro": ({"em_santa": 0.6, "em_alex": 0.4}, -1, 0.93),  # el gato del horóscopo chino: sereno y digno
         "drako": ({"em_santa": 0.35, "am_puck": 0.4, "em_alex": 0.25}, 1.5, 1.04),  # el dragoncito: chispeante y algo rasposo
         "melisa": ({"ef_dora": 0.8, "af_bella": 0.2}, 1, 0.95)}  # la de Melisa: cálida y sin apuro (horoscopo.py)

def voz_del_dia(n):
    """Video por medio va la robótica, la voz de la marca (Pau, 27-12-2026); entre medio, las otras seis."""
    otras = [v for v in VOCES if v != "robot"]
    return "robot" if n % 2 == 0 else otras[n // 2 % len(otras)]

def robotizar(a):
    """Eco cortísimo y un zumbido suave: suena a máquina sin tapar las consonantes."""
    eco = a.copy()
    for ms, cuanto in ((7, 0.55), (14, 0.35)):
        d = int(SR * ms / 1000); eco[d:] += cuanto * a[:-d]
    zumbido = np.sin(2 * np.pi * 55 * np.arange(len(a)) / SR).astype(np.float32)
    return eco * (0.8 + 0.2 * zumbido)

def bajar(a, semitonos):
    """Más grave, como una cinta más lenta: baja también el cuerpo de la voz."""
    r = 2 ** (semitonos / 12)
    filtro = (f"asetrate={int(SR * r)},aresample={SR},atempo={r ** -0.8:.4f},"
              "bass=g=3:f=130,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120")
    return filtrar(a, filtro)

MAULLIDOS = ("suave", "agudo", "ronco")  # el suave es el principal y los otros se turnan con él (Pau, 30-12-2026)

def maullido(nombre):
    with wave.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "maullido", f"{nombre}.wav"), "rb") as w:
        assert w.getframerate() == SR and w.getnchannels() == 1
        return np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32) / 32768

def es_maullido(texto): return bool(re.fullmatch(r"miau(, miau)*\.", texto, re.I))

def parejo(a, texto, tope):
    """Al mismo volumen que el resto: un maullido es una nota sostenida, y al mismo tope suena más fuerte."""
    return a / np.abs(a).max() * tope * (0.55 if es_maullido(texto) else 1)

def filtrar(a, filtro):
    crudo = ["-f", "f32le", "-ar", str(SR), "-ac", "1"]
    sale = subprocess.run(["ffmpeg", "-loglevel", "error", *crudo, "-i", "-", "-af", filtro, *crudo, "-"],
                          input=a.astype("<f4").tobytes(), capture_output=True, check=True).stdout
    return np.frombuffer(sale, "<f4")

def raspar(a):
    """Un poco de carraspera: la voz tiembla rápido y desparejo, como con humo en la garganta."""
    az = np.random.default_rng(7); n = len(a); paso = SR // 75
    g = np.interp(np.arange(n), np.arange(0, n + paso, paso), az.uniform(0.55, 1, n // paso + 2)[:len(np.arange(0, n + paso, paso))])
    return (np.tanh(a * g * 2.2) / 2.2 * 1.25).astype(np.float32)

def suavizar(a): return filtrar(a, "treble=g=-6:f=3800,equalizer=f=2800:t=q:w=1:g=-3")

_kokoro = None

class Voz:
    def __init__(self, nombre="susurro", lang="es-419"):
        global _kokoro
        _kokoro = _kokoro or Kokoro(f"{MODELOS}/kokoro-v1.0.onnx", f"{MODELOS}/voices-v1.0.bin")
        self.k, self.nombre = _kokoro, nombre
        mezcla, self.semitonos, self.velocidad = {**VOCES, **MICHI}[nombre]
        self.estilo = sum(peso * self.k.get_voice_style(v) for v, peso in mezcla.items())
        self.lang = lang; self.turno = 0  # con qué maullido parte
        if nombre in VOCES: self.velocidad *= RAPIDEZ

    def maullar(self, veces):
        """Maullidos de gatos de verdad (maullido/LEEME.md): parte el de este video y siguen los otros."""
        sale = []
        for i in range(veces):
            sale += [maullido(MAULLIDOS[(self.turno + i) % 3]), np.zeros(int(SR * 0.22), np.float32)]
        return np.concatenate(sale[:-1])

    def frase(self, texto):
        if self.nombre == "michi" and es_maullido(texto):
            return self.maullar(texto.lower().count("miau"))
        f = fonemas(self.k, texto, self.lang)
        a, sr = self.k.create(f, voice=self.estilo, speed=self.velocidad, is_phonemes=True)
        assert sr == SR
        fuerte = np.flatnonzero(np.abs(a) > 0.01)  # sin el silencio que trae: la pausa la ponemos acá
        a = bajar(a[max(0, fuerte[0] - 480): fuerte[-1] + 1800], self.semitonos)
        if self.nombre == "michi": a = suavizar(a)
        if self.nombre == "drako": a = raspar(a)
        return robotizar(a) if self.nombre == "robot" else a

def frases(texto):
    return [x.strip() for x in re.split(r"(?<=[.?!…])\s+", texto) if x.strip()]
