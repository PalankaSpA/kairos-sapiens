"""Pruebas sin modelo ni red: python3 scripts/noticiero/prueba.py"""
import datetime, sys
import noticiero as n, voz, youtube

assert voz.como_suena("Van 6.600 en Puerto Montt") == "Van 6600 en Puerto mon"
assert voz.chilenizar("los mˈeðjos ðe la xˈente") == "loh mˈeðjoh ðe la çˈente"
assert voz.chilenizar("kˈaiɾos ðel rˈio") == "kˈaiɾos ðel rˈio"
assert voz.frases("Hola. ¿Y tú? Bien.") == ["Hola.", "¿Y tú?", "Bien."]

# Lo más largo que deja pasar worker/noticiero.js tiene que caber en pantalla
largo = lambda k: ("palabras medianas para probar " * 20)[:k]
b = dict(seccion="Curiosidades", medio="Radio Universidad de Chile", titular=largo(110), quePaso=largo(240), opina=largo(260), enlace="https://x.cl/1")
g = dict(fecha="2027-01-03", saludo="Hola. Soy yo.", noticias=[b], cierre="Chao.")
partes = n.guion_a_partes(g)
assert [p["tipo"] for p in partes] == ["suelto", "suelto", "que_paso", "opina", "suelto"]
assert not any(p["texto"] == b["titular"] for p in partes) and partes[2]["nueva"]  # el titular se ve, no se lee
assert len(n.paneles_de(partes, "domingo")) == len(partes)

utc = datetime.timezone.utc
f = youtube.ficha(g, datetime.datetime(2027, 1, 3, 15, tzinfo=utc))
assert f["status"] == {"privacyStatus": "private", "selfDeclaredMadeForKids": False, "publishAt": "2027-01-03T23:00:00Z"}
assert len(f["snippet"]["title"]) <= 100 and "https://x.cl/1" in f["snippet"]["description"]
assert youtube.ficha({**g, "fecha": "2027-07-04"}, datetime.datetime(2027, 7, 4, 15, tzinfo=utc))["status"]["publishAt"] == "2027-07-05T00:00:00Z"  # invierno
assert "publishAt" not in youtube.ficha(g, datetime.datetime(2027, 1, 4, tzinfo=utc))["status"]
assert youtube.ficha(g, datetime.datetime(2027, 1, 3, 15, tzinfo=utc), programar=False)["status"] == {"privacyStatus": "private", "selfDeclaredMadeForKids": False}
sys.stdout.write("noticiero en video: ok\n")
