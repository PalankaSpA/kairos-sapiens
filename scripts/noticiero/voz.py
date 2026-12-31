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
    "robot": ({"ef_dora": 0.3, "em_alex": 0.7}, -1, 0.95),  # la voz de la marca: robótica, pero que se entienda
}
# Para que Kairos no suene brasileño (Pau eligió esta muestra el 31-12-2026): vocales cerradas, como en
# español, y sin recortarle el comienzo a la frase, que se comía la L ("la gente" sonaba a "a gente").
CERRADAS = str.maketrans("ɛɔʊɪ", "eoui")
# La de Michidamus, solo para él: aguda (Pau, 27-12-2026), pero suave (Pau, 30-12-2026): con algo de
# susurro, un poco menos aguda, más lenta y sin el brillo que raspa.
# Dolores lleva además el ronroneo muy bajito de fondo mientras habla: es la única (Pau, 30-12-2026).
MICHI = {"dolores": ({"ef_dora": 0.6, "if_sara": 0.4}, 2.5, 0.84),  # lenta, suave y aguda: la 1 de sus muestras (Pau, 30-12-2026)
         "michi": ({"em_alex": 0.5, "em_santa": 0.2, "af_nicole": 0.3}, 3, 0.94),
         "maestro": ({"em_santa": 0.6, "em_alex": 0.4}, -1, 0.93),  # el gato del horóscopo chino: sereno y digno
         "drako": ({"am_puck": 0.6, "em_alex": 0.4}, 3, 1.05),  # el dragoncito: chispeante (la 2 de sus muestras; Pau, 30-12-2026)
         "melisa": ({"ef_dora": 0.75, "if_sara": 0.25}, 0.5, 0.97)}  # la que eligió Pau (30-12-2026): sin voz estadounidense, que le daba acento gringo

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
def es_ronroneo(texto): return bool(re.fullmatch(r"prr+\.", texto, re.I))

# Ronroneo y maullido en los demás gatos, cada uno a su manera (Pau, 30-12-2026). Michidamus turna sus maullidos.
MAULLA = {"dolores": ("agudo", 0), "melisa": ("suave", 2), "drako": ("agudo", 3), "maestro": ("ronco", -2)}  # cuál, y cuántos semitonos sube
RONRONEA = {"dolores": (1.6, 0), "michi": (2.0, -2), "melisa": (1.5, 0), "drako": (0.8, 3), "maestro": (1.2, -1)}  # segundos y semitonos

def afinar(a, semitonos): return filtrar(a, f"asetrate={int(SR * 2 ** (semitonos / 12))},aresample={SR}") if semitonos else a

def ronroneo(largo, semitonos):
    a = afinar(maullido("ronroneo"), semitonos)[:int(SR * largo)]; t = np.arange(len(a)) / SR
    return (a * np.clip(t / 0.25, 0, 1) * np.clip((len(a) / SR - t) / 0.35, 0, 1)).astype(np.float32)

def parejo(a, texto, tope):
    """Al mismo volumen que el resto: un maullido es una nota sostenida, y al mismo tope suena más fuerte. El ronroneo, igual."""
    return a / np.abs(a).max() * tope * (0.55 if es_maullido(texto) else 0.7 if es_ronroneo(texto) else 1)

def filtrar(a, filtro):
    crudo = ["-f", "f32le", "-ar", str(SR), "-ac", "1"]
    sale = subprocess.run(["ffmpeg", "-loglevel", "error", *crudo, "-i", "-", "-af", filtro, *crudo, "-"],
                          input=a.astype("<f4").tobytes(), capture_output=True, check=True).stdout
    return np.frombuffer(sale, "<f4")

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
        if self.nombre in MAULLA and es_maullido(texto):
            cual, sube = MAULLA[self.nombre]; return afinar(maullido(cual), sube)
        if self.nombre in RONRONEA and es_ronroneo(texto): return ronroneo(*RONRONEA[self.nombre])
        f = fonemas(self.k, texto, self.lang); kairos = self.nombre in VOCES
        if kairos: f = f.translate(CERRADAS)
        a, sr = self.k.create(f, voice=self.estilo, speed=self.velocidad, is_phonemes=True, trim=not kairos)
        assert sr == SR
        fuerte = np.flatnonzero(np.abs(a) > (0.003 if kairos else 0.01))  # sin el silencio que trae: la pausa la ponemos acá
        a = bajar(a[max(0, fuerte[0] - (1200 if kairos else 480)): fuerte[-1] + 1800], self.semitonos)
        if self.nombre == "michi": a = suavizar(a)
        return robotizar(a) if self.nombre == "robot" else a

    def corrido(self, fs, tope=0.78):
        """Lee varias frases de una vez, con las pausas que hace la voz sola: suena conversado, no a lista
        (Pau, 30-12-2026). Por frase, el audio y la pausa que hay que agregarle. Si no se puede saber dónde
        termina cada una, prueba con menos."""
        solo = [i for i, x in enumerate(fs) if es_maullido(x) or es_ronroneo(x)]
        if len(fs) == 1: return [(parejo(self.frase(fs[0]), fs[0], tope), 0.32)]
        if solo:
            i = solo[0]; return [y for g in (fs[:i], fs[i:i + 1], fs[i + 1:]) if g for y in self.corrido(g, tope)]
        fon = [fonemas(self.k, x, self.lang) for x in fs]
        if len(" ".join(fon)) <= 480:
            a = self.frase(" ".join(fs)); cortes = donde_cortar(a, [len(x) + 6 for x in fon])
            if cortes: return [(x, 0) for x in np.split(a / np.abs(a).max() * tope, cortes)[:-1]] + [(a[cortes[-1]:] / np.abs(a).max() * tope, 0.32)]
        m = (len(fs) + 1) // 2; return self.corrido(fs[:m], tope) + self.corrido(fs[m:], tope)

def silencios(a, minimo=0.12):
    """El medio de cada silencio de al menos `minimo` segundos, y cuánto dura."""
    v = SR // 100; n = len(a) // v; callado = np.abs(a[:n * v]).reshape(n, v).max(1) < 0.02 * np.abs(a).max(); sale = []; i = 0
    while i < n:
        j = i
        while j < n and callado[j]: j += 1
        if j - i >= minimo * 100 and i and j < n: sale.append(((i + j) * v // 2, (j - i) / 100))
        i = max(j, i + 1)
    return sale

def donde_cortar(a, largos):
    """Entre qué silencios va cada frase: el más largo que esté cerca de donde le toca según su largo.
    None si no calzan."""
    s = silencios(a); toca = np.cumsum(largos)[:-1] / sum(largos) * len(a) / SR; k = len(toca)
    if len(s) < k: return None
    malo = lambda c, i: abs(s[i][0] / SR - toca[c]) - 2 * min(s[i][1], 0.6)
    mejor = [[malo(0, i) for i in range(len(s))]]; de = []
    for c in range(1, k):
        fila, d = [np.inf], [0]
        for i in range(1, len(s)):
            j = int(np.argmin(mejor[-1][:i])); fila.append(mejor[-1][j] + malo(c, i)); d.append(j)
        mejor.append(fila); de.append(d)
    i = int(np.argmin(mejor[-1])); sale = [i]
    for d in reversed(de): i = d[i]; sale.append(i)
    sale = sale[::-1]
    if not np.isfinite(mejor[-1][sale[-1]]) or any(abs(s[i][0] / SR - t) > 1.5 for i, t in zip(sale, toca)): return None
    return [s[i][0] for i in sale]

def frases(texto):
    return [x.strip() for x in re.split(r"(?<=[.?!…])\s+", texto) if x.strip()]
