"""Arma lo que se publica solo en el Instagram de los michis (worker/michis.js), desde piezas/*.json.
Uso: python3 michis.py salida/ [ya/] [pieza…]   (ya/ trae las fichas publicadas: lo que no cambió no se rehace)
Por pieza deja <pieza>.mp4 si trae "tomas", <pieza>-1.jpg… si trae "laminas", y la ficha <pieza>.json."""
import hashlib, json, os, re, subprocess, sys
import carrusel, voz

aqui = os.path.dirname(os.path.abspath(__file__)); PIEZAS = os.path.join(aqui, "piezas")
LECTURA = 2  # se sube cuando cambia cómo se leen o se dibujan todas, para rehacerlas
MAXIMO = 10  # imágenes por carrusel: es el límite de Meta para lo que se publica solo

def en_calendario():
    """Las piezas que usa el calendario, y en qué formato."""
    with open(os.path.join(aqui, "../../worker/michis-calendario.js"), encoding="utf-8") as f: t = f.read()
    r = {}
    for tipo, pieza in re.findall(r'tipo: "(\w+)", pieza: "([a-z0-9-]+)"', t): r.setdefault(pieza, set()).add(tipo)
    return r

def descripciones(g):
    """Lo que dice cada lámina, para quien no la ve."""
    punto = lambda t: t if t[-1] in ".?!" else t + "."
    naipe = lambda l: f" Carta: {l['carta'].replace('-', ' ')}{', invertida' if l.get('invertida') else ''}." if l.get("carta") else ""
    return [f"{g['titulo']}. {g['signo']}, {g['con']}.", *(f"{punto(l['rotulo'])} {l['texto']}{naipe(l)}".replace("\n", " ") for l in g["laminas"]),
            "¿Y tu tarot personalizado? " + " ".join(f"{q}: {que}" for q, que, _ in carrusel.DOS_GATOS) + " En michitarot.cl. Y se vienen más gatos.",
            f"{punto(g['cierre'])} {punto(g['enlace'])}"]

def armar(pieza, tipos, salida, ya):
    ruta = os.path.join(PIEZAS, pieza + ".json")
    with open(ruta, encoding="utf-8") as f: crudo = f.read()
    g = json.loads(crudo)
    # También las voces que hablan: si Pau cambia una, sus reels se rehacen solos.
    hablan = {q: voz.MICHI[q] for q in sorted({t["quien"] for t in g["tomas"]})} if "reel" in tipos else ""
    huella = hashlib.sha256(f"{crudo}{','.join(sorted(tipos))}{json.dumps(hablan)}{LECTURA}".encode()).hexdigest()
    previa = os.path.join(ya or "", pieza + ".json")
    if ya and os.path.exists(previa):
        with open(previa, encoding="utf-8") as f:
            if json.load(f).get("huella") == huella: return print(f"{pieza}: ya está")
    ficha = {"huella": huella, "reel": "reel" in tipos, "laminas": []}; sale = os.path.join(salida, pieza)
    if "carrusel" in tipos:
        ims = list(carrusel.laminas(g)); assert len(ims) <= MAXIMO, f"{pieza}: {len(ims)} imágenes"
        for i, im in enumerate(ims, 1): im.save(f"{sale}-{i}.jpg", quality=93, subsampling=0)
        ficha["laminas"] = descripciones(g); assert len(ims) == len(ficha["laminas"])
    if ficha["reel"]:
        # Aparte, porque el carrusel cambia el alto del cuadro. Instagram no acepta "edit lists" en el MP4.
        subprocess.run([sys.executable, os.path.join(aqui, "breve.py" if g.get("formato") == "breve" else "horoscopo.py"), ruta, sale + "-crudo.mp4"], check=True)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", sale + "-crudo.mp4", "-c", "copy", "-use_editlist", "0",
                        "-avoid_negative_ts", "make_zero", "-movflags", "+faststart", sale + ".mp4"], check=True)
        for x in ("-crudo.mp4", "-crudo.srt"):
            if os.path.exists(sale + x): os.remove(sale + x)
    with open(sale + ".json", "w", encoding="utf-8") as f: json.dump(ficha, f, ensure_ascii=False, indent=1)
    print(f"{pieza}: {' y '.join(sorted(tipos))}")

def main():
    salida = sys.argv[1]; ya = sys.argv[2] if len(sys.argv) > 2 else None; solo = sys.argv[3:]
    os.makedirs(salida, exist_ok=True)
    for pieza, tipos in en_calendario().items():
        if not solo or pieza in solo: armar(pieza, tipos, salida, ya)

if __name__ == "__main__":
    main()
