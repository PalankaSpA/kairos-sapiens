"""Pruebas sin modelo ni red: python3 scripts/noticiero/prueba.py"""
import datetime, re, sys
import noticiero as n, tarot, voz, youtube
import numpy as np

assert voz.como_suena("Van 6.600 en Puerto Montt") == "Van 6600 en Puerto mon"
assert voz.como_suena("La ONU y el TAG en EE.UU.") == "La onu y el tag en Estados Unidos"  # Pau, 30-12-2026
assert voz.como_suena("Ven a kairos.palanka.cl. O a michitarot.cl.") == "Ven a káiros punto palanka punto ce ele. O a michi tarot punto ce ele."
assert {voz.voz_del_dia(i) for i in range(12)} == set(voz.VOCES) and voz.voz_del_dia(4) == "robot"
assert voz.es_maullido("Miau, miau, miau.") and voz.es_maullido("Miau.") and not voz.es_maullido("Miau dijo el gato.")
assert all(voz.SR * 0.4 < len(voz.maullido(m)) < voz.SR * 1.5 for m in voz.MAULLIDOS)
assert voz.frases("Hola. ¿Y tú? Bien.") == ["Hola.", "¿Y tú?", "Bien."]

# Lo más largo que deja pasar worker/noticiero.js tiene que caber en pantalla
largo = lambda k: ("palabras medianas para probar " * 20)[:k]
b = dict(seccion="Curiosidades", medio="Radio Universidad de Chile", titular=largo(110), quePaso=largo(240), opina=largo(260), enlace="https://x.cl/1")
g = dict(fecha="2027-01-03", saludo="Hola. Soy yo.", noticias=[b], cierre="Chao.")
partes = n.guion_a_partes(g)
assert [p["tipo"] for p in partes] == ["suelto", "suelto", "titular", "que_paso", "opina", "suelto"]
assert [p["texto"] for p in partes].count(b["titular"]) == 1 and partes[2]["nueva"]  # el titular se lee una sola vez
lunes = {**b, "dia": "2026-12-28", "titular": "Principal.", "quePaso": largo(150), "opina": largo(150)}
con = n.guion_a_partes({**g, "noticias": [lunes, {**lunes, "dia": "2026-12-29"}]})
assert [p["texto"] for p in con if p["tipo"] == "dia"] == ["Lunes.", "Martes."]
assert len(n.paneles_de(con, "domingo")) == len(con)
c = dict(principal="p", noticias=[dict(titular=t, dia=d, quePaso=q, opina="") for t, d, q in (("p", "1", "xxxx"), ("a", "1", "x"), ("b", "2", "xxx"), ("c", "3", "xx"), ("d", "4", "x"))])
while n.acortar(c): pass
assert [x["titular"] for x in c["noticias"]] == ["p", "a", "d"]
assert "Principal" in youtube.ficha({**g, "principal": "Principal."})["snippet"]["title"]
assert len(n.paneles_de(partes, "domingo")) == len(partes)
# El especial va en horizontal, con lo mismo: nada se sale de la pantalla del estudio
for fmt in (n.VERTICAL, n.ANCHO):
    im = n.cuadro(n.paneles_de(con, "domingo", fmt)[1], n.estudio(fmt)[0], n.kairos(0, False, fmt["grano"]), fmt, "domingo")
    assert im.size == (fmt["w"], fmt["h"])
assert len(n.paneles_de(partes + con, "domingo", n.ANCHO)) == len(partes + con)

utc = datetime.timezone.utc
f = youtube.ficha(g, datetime.datetime(2027, 1, 3, 15, tzinfo=utc))
assert f["status"] == {"privacyStatus": "private", "selfDeclaredMadeForKids": False, "publishAt": "2027-01-03T23:00:00Z"}
assert len(f["snippet"]["title"]) <= 100 and "https://x.cl/1" in f["snippet"]["description"]
assert youtube.ficha({**g, "fecha": "2027-07-04"}, datetime.datetime(2027, 7, 4, 15, tzinfo=utc))["status"]["publishAt"] == "2027-07-05T00:00:00Z"  # invierno
assert youtube.ficha(g, datetime.datetime(2027, 1, 4, 0, tzinfo=utc))["status"]["publishAt"] == "2027-01-04T00:20:00Z"  # atrasado, mismo día en Chile
assert "publishAt" not in youtube.ficha(g, datetime.datetime(2027, 1, 4, 12, tzinfo=utc))["status"]  # guion viejo

# Con historia, Kairos asoma de a poco y después sigue el saludo
hs = n.guion_a_partes({**g, "historia": ["Uno.", "Dos."]})
assert [p.get("asoma", 1) for p in hs[:3]] == [1 / 3, 2 / 3, 1] and hs[0]["texto"] == "Uno."

# El tarot de los michis: toda carta, derecha o invertida, cabe en pantalla; solo va en el especial
import json, os
from PIL import Image
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "cartas.json"), encoding="utf-8") as f: cartas = json.load(f)
assert len({c["slug"] for c in cartas}) == 78
largas = sorted(((max(len(x) for x in voz.frases(c[l]["dice"]) + c[l]["vida"]), i, l) for i, c in enumerate(cartas) for l in ("derecha", "invertida")), reverse=True)[:6]
for _, i, l in largas:
    m = {**tarot.sortear(), "carta": cartas[i]["nombre"], "invertida": l == "invertida", "dice": cartas[i][l]["dice"], "vida": "En la vida puede ser: " + max(cartas[i][l]["vida"], key=len)}
    pm = tarot.partes(m, voz.frases)
    for p in pm:
        if p.get("carta"): p["foto"] = Image.new("RGB", (330, 564))
    assert all(len(n.paneles_de(pm, "domingo", fmt)) == len(pm) for fmt in (n.VERTICAL, n.ANCHO))
assert [p["tipo"] for p in n.guion_a_partes({**g, "michi": m})].count("michi") == len([p for p in pm if p["tipo"] == "michi"])

# Un short: sin nombrar el día, título con la noticia y su propia hora
corto = {**g, "tipo": "corto", "edicion": "noche", "principal": "Pasó algo.", "noticias": [lunes, b]}
assert not any(p["tipo"] == "dia" for p in n.guion_a_partes(corto))
fc = youtube.ficha(corto, datetime.datetime(2027, 1, 3, 23, 50, tzinfo=utc))
assert fc["snippet"]["title"] == f"Domingo 3 de enero, {youtube.CUALES[corto['edicion']]} | Pasó algo" and fc["status"]["publishAt"] == "2027-01-04T00:30:00Z"

fm = youtube.ficha({**corto, "edicion": "madrugada"}, datetime.datetime(2027, 1, 3, 9, 50, tzinfo=utc))
assert fm["snippet"]["title"] == "Pasó algo | Noticias con Kairos" and fm["status"]["publishAt"] == "2027-01-03T11:00:00Z"
assert youtube.ficha({**corto, "edicion": "madrugada", "principal": "a" * 90 + "."})["snippet"]["title"] == "a" * 90
assert "kairos.palanka.cl" in fc["snippet"]["description"] and "los domingos a las 20:00: https://www.youtube.com/@kairosmapocho" in fc["snippet"]["description"]

# Al despedirse, la mesa muestra la dirección, Instagram y el remate
letreros = lambda cierre: [p.get("letreros") for p in n.guion_a_partes({**g, "cierre": cierre})[-3:]]
assert letreros("Ven a kairos.palanka.cl. Soy una IA. Chao.") == [n.LETREROS[:1], n.LETREROS[1:2], n.LETREROS[2:]]
assert letreros("Hola. Ven a kairos.palanka.cl. Chao.") == [None, n.LETREROS[:1], n.LETREROS[1:]]
assert letreros("Soy Kairos. Ven a kairos.palanka.cl. Y a mi canal de YouTube.") == [None, n.LETREROS[:1], [n.CANAL]]
assert letreros("Soy Kairos. El domingo, en YouTube. Ando en Instagram y en kairos.palanka.cl.") == [None, [n.AVISOS["domingo"], n.CANAL], [n.LETREROS[1], n.LETREROS[0]]]
assert all(f"{h}:{m:02d}" in n.AVISOS["todos los días"] for q, (h, m) in youtube.HORAS.items() if q in ("madrugada", "youtuber", "diario"))  # las buenas noticias salen mientras haya en la carpeta
assert letreros("Uno. Dos. Chao.") == [None, None, n.LETREROS]

# Los subtítulos llevan el texto exacto, una vez, sin la campanita
sub = n.subtitulos([dict(texto="Ven a kairos.palanka.cl.", nueva=True), dict(texto=largo(200))], [(0, 9, 0), (0, voz.SR, 0), (voz.SR, 3 * voz.SR, 0), (3 * voz.SR, 9 * voz.SR, 1)])
assert sub.startswith("1\n00:00:01,000 --> 00:00:03,000\nVen a kairos.palanka.cl.\n") and sub.count("kairos") == 1 and "00:00:09,000" in sub

# Una cuña: el titular y la opinión, sin saludo
assert [p["tipo"] for p in n.guion_a_partes({**corto, "saludo": "", "noticias": [{**b, "quePaso": ""}]})] == ["titular", "opina", "suelto"]

# Las frases seguidas comparten pantalla, y la que se dice va marcada: así alcanza a leerse
pg = [dict(tipo="opina", enlace="a", texto=t) for t in ("Uno.", "Dos.", "x" * 118)] + [dict(tipo="titular", texto="T.")]
n.paginar(pg, 120)
assert [p.get("pagina") for p in pg] == [["Uno.", "Dos."], ["Uno.", "Dos."], ["x" * 118], None] and [p["va"] for p in pg[:3]] == [0, 1, 0]
# El noticiero del día: horizontal, sin nombrar el día, con sus noticias como capítulos, a las 21:00
nd = {**g, "tipo": "diario", "edicion": "diario", "principal": "Pasó algo.", "noticias": [lunes, b, b]}
pd = n.guion_a_partes(nd)
assert not any(p["tipo"] == "dia" for p in pd) and len(n.capitulos(pd, [(i * 10 * voz.SR, 0, i) for i in range(len(pd))])) == 4
fd = youtube.ficha(nd, datetime.datetime(2027, 1, 3, 23, 10, tzinfo=utc))
assert fd["snippet"]["title"] == "Domingo 3 de enero, el noticiero del día | Pasó algo" and fd["status"]["publishAt"] == "2027-01-04T00:00:00Z"

# Una buena noticia: la mesa lo dice, y sale a las 17:00 en Chile
bn = {**corto, "edicion": "buena", "noticias": [b]}
assert n.guion_a_partes(bn)[1 if bn["saludo"] == "" else 2]["letreros"] == ["Una buena noticia"]
fb = youtube.ficha(bn, datetime.datetime(2027, 1, 3, 19, 10, tzinfo=utc))
assert fb["snippet"]["title"] == "Pasó algo | Una buena noticia" and fb["status"]["publishAt"] == "2027-01-03T20:00:00Z"

# El especial: nombra cada día una vez, con una voz por día, capítulos y una descripción que cabe
semana = {**g, "tipo": "especial", "noticias": [{**lunes, "dia": f"2026-12-{d}", "enlace": "https://x.cl/" + "n" * 150} for d in (28, 28, 29, 29, 30) for _ in range(9)]}
ps = n.guion_a_partes(semana)
assert [p["texto"] for p in ps if p["tipo"] == "dia"] == ["Lunes.", "Martes.", "Miércoles."]
assert len({p["voz"] for p in ps if p.get("voz")}) == 3
cap = n.capitulos(ps, [(i * 10 * voz.SR, 0, i) for i in range(len(ps))])
assert [c[1] for c in cap] == ["Saludo", "Lunes", "Martes", "Miércoles"] and cap[0][0] == 0 < cap[1][0]
fe = youtube.ficha({**semana, "capitulos": cap})["snippet"]
assert re.match(r"[A-Z]\w+ \d+ de \w+, el resumen de la semana \| ", fe["title"])
largo = youtube.ficha({**corto, "cuna": True, "principal": "Un titular larguísimo que no cabe " * 4})["snippet"]["title"]
assert len(largo) <= 100 and largo.startswith("Un titular") and largo.endswith("… | Kairos opina")
assert len(fe["description"].encode()) <= 5000 and "0:20 Lunes" in fe["description"] and len(fe["title"]) <= 100
assert youtube.ficha(g, datetime.datetime(2027, 1, 3, 15, tzinfo=utc), programar=False)["status"] == {"privacyStatus": "private", "selfDeclaredMadeForKids": False}
# Kairos responde: la pregunta la lee otra voz, contesta Kairos, y sin preguntas la sección no sale
q = {"pregunta": "¿Eres una IA?", "origen": "En YouTube", "responde": "Sí. Y sin contrato."}
con = n.guion_a_partes({**semana, "preguntas": [q] * 3})
assert [p["tipo"] for p in con].count("pregunta") == 3 and [p["tipo"] for p in con].count("responde") == 6
assert all(p["voz"] in voz.VOCES and p["voz"] != "robot" for p in con if p["tipo"] == "pregunta") and not any(p.get("voz") for p in con if p["tipo"] == "responde")
assert n.guion_a_partes({**semana, "preguntas": []}) == n.guion_a_partes(semana)
assert n.RESPONDE in [c[1] for c in n.capitulos(con, [(i * 10 * voz.SR, 0, i) for i in range(len(con))])]
larga = {"pregunta": "¿" + "Por qué será " * 10 + "así?", "origen": "En el libro de visitas", "responde": "Una respuesta tan larga que " + "igual tiene que caber entera en la pantalla del estudio " * 4 + "sin salirse."}
for fmt in (n.VERTICAL, n.ANCHO): n.paneles_de(n.partes_de_preguntas([larga]), "domingo 3 de enero", fmt)
# Las cuñas pedidas y las buenas noticias: la fecha del nombre es la del guion, y caben en pantalla
for carpeta, edicion in (("cunas", "noche"), ("buenas", "buena")):
    aqui = os.path.join(os.path.dirname(os.path.abspath(__file__)), carpeta)
    for f in sorted(os.listdir(aqui)):
        with open(os.path.join(aqui, f), encoding="utf-8") as a: pedida = json.load(a)
        assert pedida["fecha"] + ".json" == f and pedida["edicion"] == edicion and bool(pedida.get("cuna")) == (edicion == "noche"), f
        assert all(x["medio"] and x["enlace"].startswith("https://") for x in pedida["noticias"]), f
        n.paneles_de(n.guion_a_partes(pedida), "miércoles 30 de diciembre"); youtube.ficha(pedida)
# Los de youtuber: guion bien escrito, con su título y su hora, y sin direcciones leídas en voz alta
import escenas, youtuber as yt
aqui = os.path.join(os.path.dirname(os.path.abspath(__file__)), "youtuber")
for f in sorted(os.listdir(aqui)):
    with open(os.path.join(aqui, f), encoding="utf-8") as a: y = json.load(a)
    assert (y["fecha"] + ".json", y["edicion"]) == (f, "youtuber") and y["rotulo" if not y.get("video") else "video"], f
    for t in y["tomas"]:
        if t.get("clip"): assert os.path.exists(os.path.join(yt.CLIPS, t["clip"])), f; continue
        if t.get("tele"): assert os.path.exists(os.path.join(yt.CLIPS, t["tele"]["clip"])) and t["tele"]["fuente"], f; continue  # lo real siempre dice de dónde sale
        assert t.get("escena", "vuelo") in escenas.ESCENAS and t.get("voz", "robot") in voz.VOCES, f
        assert t["texto"].count("*") % 2 == 0 and ".cl" not in t["texto"] and yt.trozos(t["texto"]), f
        assert t.get("camara", "medio") in yt.CAMARAS and t.get("efecto", "golpe") in yt.EFECTOS and t.get("cosa", {"que": "pato"})["que"] in yt.COSAS, f
    fy = youtube.ficha(y, datetime.datetime.fromisoformat(y["fecha"] + "T14:00:00+00:00"))
    assert fy["snippet"]["title"] == y["titulo"] and fy["status"]["publishAt"] == y["fecha"] + "T15:30:00Z", f
    assert "#Chile " in fy["snippet"]["description"] and ("#Mapocho" in fy["snippet"]["description"]) == ("mapocho" in json.dumps([y["titulo"], y.get("noticias"), y["tomas"]]).lower()), f
    if y.get("video"): assert y["video"]["enlace"] in fy["snippet"]["description"] and y["noticias"], f
# Las reflexiones escritas a mano: con su fecha, su página, a las 19:00, y se pueden dibujar
import reflejo
aqui = os.path.join(os.path.dirname(os.path.abspath(__file__)), "reflexiones")
for f in sorted(os.listdir(aqui)):
    with open(os.path.join(aqui, f), encoding="utf-8") as a: r = json.load(a)
    assert (r["fecha"] + ".json", r["edicion"], r["tipo"]) == (f, "reflexion", "corto") and all(r[k] for k in ("id", "titulo", "idea", "paso", "otra", "vuelta", "pregunta")), f
    fr = youtube.ficha(r, datetime.datetime.fromisoformat(r["fecha"] + "T10:00:00+00:00"))
    assert fr["snippet"]["title"].startswith(r["titulo"]) and fr["status"]["publishAt"][11:] in ("22:00:00Z", "23:00:00Z"), f
    assert r["id"] in fr["snippet"]["description"] and "#Reflexiones" in fr["snippet"]["description"], f
fondos = {m: reflejo.mitad(reflejo.paisaje(m), reflejo.figura(m, 1, False), 0, 0) for m in reflejo.MUNDOS}
assert reflejo.girar(reflejo.escena(fondos, "kairos", 3, 1.0), reflejo.escena(fondos, "reflejo", 3, None), 0.5).shape == (320, 180, 3)
# El horóscopo de los michis: su fecha, su hora, sus signos y astros se dibujan, y todo cabe en pantalla
import horoscopo
aqui = os.path.join(os.path.dirname(os.path.abspath(__file__)), "horoscopos")
for f in sorted(os.listdir(aqui)):
    with open(os.path.join(aqui, f), encoding="utf-8") as a: h = json.load(a)
    assert (h["fecha"] + ".json", h["edicion"], h["tipo"]) == (f, "horoscopo", "corto"), f
    fh = youtube.ficha(h, datetime.datetime.fromisoformat(h["fecha"] + "T20:50:00+00:00"))
    assert fh["snippet"]["title"] == h["titulo"] and len(h["titulo"]) <= 100 and fh["status"]["publishAt"][11:] in ("22:00:00Z", "23:00:00Z"), f
    assert "michitarot.cl" in fh["snippet"]["description"] and "#Horoscopo" in fh["snippet"]["description"], f
    for t in h["tomas"]:
        assert t["quien"] in horoscopo.GATOS and t.get("signo", "Aries") in (*horoscopo.SIGNOS, "Michidamus", "Melisa"), f  # o la presentación de los gatos
        for x in voz.frases(t["texto"]): horoscopo.letras(Image.new("RGBA", (1080, 1920)), {**t, "texto": x}, h["rotulo"])
for signo in horoscopo.SIGNOS: assert all(0 <= x < 180 and 50 <= y < 150 for x, y in horoscopo.estrellas(signo)[0]), signo
assert all(len(horoscopo.cajita(n / voz.SR)) == n for n in (1878395, 1878396, 1000001))  # la música mide lo mismo que la voz
# Las piezas del Instagram de los michis: el reel cabe en pantalla, y el carrusel también
import breve
import carrusel  # cambia el alto del cuadro: va después de las pruebas del video
piezas = os.path.join(os.path.dirname(aqui), "piezas")
for f in sorted(x for x in os.listdir(piezas) if x.endswith(".json")):
    with open(os.path.join(piezas, f), encoding="utf-8") as a: h = json.load(a)
    if h.get("formato") == "breve":  # los breves van sin cierre: un solo chiste, y todo cabe en pantalla
        assert 1 <= len(h["tomas"]) <= 8 and sum(len(t["texto"]) for t in h["tomas"]) <= 420, f
        if h.get("signo"): assert [t.get("tema") for t in h["tomas"]] == [*breve.TEMAS, "Tu suerte"] and h["suerte"]["color"] in breve.MICHIS and len(h["suerte"]["numeros"].split(", ")) == 3, f
        assert h.get("signo") is None or (h["signo"] in horoscopo.SIGNOS and h["con"] in horoscopo.ASTROS), f
        for q in breve.poses(h): horoscopo.gato(q, False)
        for t in h["tomas"]:
            for x in voz.frases(t["texto"]): breve.letras(Image.new("RGBA", (1080, 1920)), h, {**t, "texto": x})
        continue
    for t in h.get("tomas", []):
        assert t["quien"] in horoscopo.GATOS, f
        for x in voz.frases(t["texto"]): horoscopo.letras(Image.new("RGBA", (1080, 1920)), {**t, "texto": x}, h["rotulo"])
    if "tomas" in h: assert h["tomas"][-1]["texto"].endswith("Síguenos."), f
    if "laminas" in h: assert {im.size for im in carrusel.laminas(h)} == {(1080, 1350)} and len(h["laminas"]) + 3 <= 20, f
sys.stdout.write("noticiero en video: ok\n")
# Lectura de corrido: encuentra la pausa entre frases, y no la confunde con la de una coma.
_t = lambda seg, amp: (np.sin(np.arange(int(voz.SR * seg)) / 9) * amp).astype(np.float32)
_a = np.concatenate([_t(1, .5), _t(.15, 0), _t(1, .5), _t(.4, 0), _t(1, .5)])
assert [round(x / voz.SR, 1) for x in voz.donde_cortar(_a, [40, 20])] == [2.4], voz.donde_cortar(_a, [40, 20])
assert voz.donde_cortar(_t(2, .5), [20, 20]) is None
