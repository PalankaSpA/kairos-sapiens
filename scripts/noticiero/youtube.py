"""Sube a YouTube un short o el noticiero del domingo, programado para su hora de Chile del mismo día.
Uso: python3 youtube.py guion.json video.mp4 [--privado]
Queda privado hasta esa hora, así Pau lo puede ver o cancelar antes en YouTube Studio.
Con --privado no se programa: es para las pruebas a mano.
Permiso en los secretos del repo: YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET y YOUTUBE_REFRESH_TOKEN."""
import datetime, json, os, sys, urllib.error, urllib.parse, urllib.request
from zoneinfo import ZoneInfo

# A qué hora sale cada uno. Si GitHub se atrasó, sale MARGEN después de subirse.
# Desde el 29-12-2026, de las tres ediciones del Diario la de mediodía no va a YouTube: a esa hora sale el youtuber (Pau).
HORAS = {"madrugada": (8, 0), "mediamanana": (12, 30), "youtuber": (12, 30), "noche": (21, 30), "buena": (17, 0), "reflexion": (19, 0), "horoscopo": (19, 0), "diario": (21, 0)}
CUALES = {"madrugada": "noticias de la mañana", "mediamanana": "noticias del mediodía", "noche": "noticias de la noche", "buena": "una buena noticia", "diario": "el noticiero del día"}
HORA_DOMINGO = (20, 0)
MARGEN = datetime.timedelta(minutes=20)
COMPLETO = "Videos todos los días a las 8:00 y a las 12:30. El noticiero del día, a las 21:00, y el de la semana, los domingos a las 20:00: https://www.youtube.com/@kairosmapocho/videos"
MAXIMO_TEXTO = 4900  # YouTube acepta 5000 bytes
DIAS = "lunes martes miércoles jueves viernes sábado domingo".split()
MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()

def ficha(g, ahora=None, programar=True):
    dia = datetime.date.fromisoformat(g["fecha"]); sin = lambda t: t.replace("<", "").replace(">", "")
    corto, especial, diario = (g.get("tipo") == t for t in ("corto", "especial", "diario"))
    # "Lunes 28 de diciembre, noticias de la mañana | titular" (Pau, 28-12-2026)
    que = "el resumen de la semana" if especial else "Kairos opina" if g.get("cuna") else CUALES.get(g.get("edicion"), "el noticiero de Kairos")
    inicio = f"{DIAS[dia.weekday()].capitalize()} {dia.day} de {MESES[dia.month - 1]}, {que} | "
    titulo = sin(g.get("titulo") or g.get("principal") or g["noticias"][0]["titular"]).rstrip(".")
    cabe = 100 - len(inicio)  # si no cabe, se corta el titular
    if len(titulo) > cabe: titulo = titulo[:cabe - 1].rsplit(" ", 1)[0].rstrip(",;:") + "…"
    # Los shorts parten por el tema: en el celular solo se leen las primeras palabras y nadie busca una fecha (29-12-2026).
    if corto and (g.get("cuna") or g.get("edicion") in ("buena", "madrugada")):
        fin = " | Kairos opina" if g.get("cuna") else " | Una buena noticia" if g["edicion"] == "buena" else " | Noticias con Kairos"; tema = sin(g.get("titulo") or g.get("principal") or g["noticias"][0]["titular"]).rstrip(".")
        if g.get("edicion") == "madrugada" and len(tema + fin) > 100: fin = ""  # mejor el titular entero: el canal ya se ve al lado
        cabe = 100 - len(fin); titulo = (tema if len(tema) <= cabe else tema[:cabe - 1].rsplit(" ", 1)[0].rstrip(",;:") + "…") + fin
    else: titulo = inicio + titulo
    youtuber = g.get("edicion") == "youtuber"
    if youtuber: titulo = sin(g["titulo"])  # los de humor van con su título, sin la fecha
    texto = (f"Un bot por las noticias verdaderas. {'Las noticias del día' if corto or diario else 'Las noticias de la semana'}, "
             "comentadas por un filósofo cesante que se cayó al Mapocho.\n\nEl Diario completo, todos los días, y para conversar: https://kairos.palanka.cl/\n"
             f"{COMPLETO if corto or diario else 'Este es el noticiero completo: sale los domingos a las 20:00.'}\n"
             "El Diario de cada día en Instagram: https://www.instagram.com/kairosmapocho/\n\n"
             "Kairos es un personaje hecho con IA: resume lo que publicó cada medio y opina. Se puede equivocar. "
             "Un proyecto de Palanka Estudio.\n\n")
    if youtuber:
        texto = ("Kairos Del Río, filósofo cesante, ahora youtuber. Vive en el Mapocho.\n\nPara conversar con Kairos y leer su Diario: https://kairos.palanka.cl/\n"
                 f"{COMPLETO}\nInstagram: https://www.instagram.com/kairosmapocho/\n\n"
                 "Kairos es un personaje hecho con IA: opina, hace humor y se puede equivocar. Un proyecto de Palanka Estudio.\n\n")
        if g.get("video"): texto += f"Reacciona al video de {g['video']['medio']}: {g['video']['enlace']}\n\n"
    reflexion = g.get("edicion") == "reflexion"
    if reflexion:
        fin = " | Una reflexión de Kairos"; titulo = sin(g["titulo"]); titulo += fin if len(titulo + fin) <= 100 else ""
        texto = (f"{sin(g['pregunta'])} Cuéntamelo en los comentarios.\n\nKairos dice una cosa y su reflejo, otra. La opinión es tuya.\n\n"
                 f"La reflexión completa: https://kairos.palanka.cl/reflexiones/{g['id']}.html\nInstagram: https://www.instagram.com/kairosmapocho/\n\n"
                 "Kairos es un personaje hecho con IA: opina y se puede equivocar. Un proyecto de Palanka Estudio.\n\n")
    michis = g.get("edicion") == "horoscopo"
    if michis:  # el horóscopo de los michis, en este canal hasta que tengan el suyo (Pau, 29-12-2026)
        titulo = sin(g["titulo"])
        texto = ("Michidamus, el gato que se llama como profeta y se niega a predecir, y Melisa, que bendice a todo el mundo.\n\n"
                 f"Los doce signos: https://michitarot.cl/{g.get('pagina', 'horoscopo')}\nTarot gratis con los michis: https://michitarot.cl/\n\n"
                 "Es para pasarlo bien y pensar un rato: un gato no sabe el futuro. Personajes hechos con IA. Un proyecto de Palanka Estudio, igual que Kairos.\n\n")
    if len(g.get("capitulos") or []) >= 3:
        texto += "\n".join(f"{s // 60}:{s % 60:02d} {t}" for s, t in g["capitulos"]) + "\n\n"
    if g.get("noticias"): texto += "Fuentes:"
    for n in g.get("noticias") or []:  # las que quepan enteras: en el video se ven todas
        linea = f"\n• {sin(n['titular'])} {sin(n['medio'])}: {n['enlace']}"
        if len((texto + linea).encode()) <= MAXIMO_TEXTO: texto += linea
    # YouTube muestra estas etiquetas junto al título. La del Mapocho, solo si el video habla del río.
    todo = json.dumps([titulo, g.get("noticias"), g.get("tomas")], ensure_ascii=False).lower()
    etiquetas = "\n\n#Chile " + ("#Mapocho " if "mapocho" in todo else "") + ("#Horoscopo #Tarot" if michis else "#HumorChileno" if youtuber else "#Reflexiones" if reflexion else "#Noticias")
    if len((texto + etiquetas).encode()) <= 5000: texto = texto.rstrip() + etiquetas
    chile = ZoneInfo("America/Santiago")
    sale = datetime.datetime.combine(dia, datetime.time(*(HORAS[g["edicion"]] if corto or diario else HORA_DOMINGO)), chile)
    ahora = ahora or datetime.datetime.now(datetime.timezone.utc)
    estado = {"privacyStatus": "private", "selfDeclaredMadeForKids": False}
    sale = max(sale, ahora + MARGEN)
    # Solo sale el mismo día. Un guion viejo queda privado: nunca se publica de sorpresa.
    if programar and ahora.astimezone(chile).date() == dia:
        estado["publishAt"] = sale.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return {"snippet": {"title": titulo, "description": texto, "categoryId": "22" if reflexion else "24" if michis else "23" if youtuber and not g.get("video") else "25", "defaultLanguage": "es-419",
                        "defaultAudioLanguage": "es-419", "tags": ["horóscopo", "tarot", "gatos", "michi tarot"] if michis else ["noticias", "chile", "mapocho", "kairos"]}, "status": estado}

def pedir(url, datos, cabeceras, metodo="POST"):
    try:
        return urllib.request.urlopen(urllib.request.Request(url, data=datos, headers=cabeceras, method=metodo), timeout=300)
    except urllib.error.HTTPError as e:
        # El motivo que da Google (sin el permiso, que nunca se imprime).
        sys.exit(f"YouTube respondió {e.code}: {e.read().decode('utf-8', 'replace')[:400]}")

def subir_subtitulos(video, srt, permiso):
    """Los subtítulos con el texto exacto. Piden el permiso youtube.force-ssl: con uno que solo sube videos, se avisa y sigue."""
    ficha = json.dumps({"snippet": {"videoId": video, "language": "es-419", "name": ""}}).encode()
    cuerpo = b"--corte\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + ficha + \
             b"\r\n--corte\r\nContent-Type: application/octet-stream\r\n\r\n" + srt + b"\r\n--corte--\r\n"
    url = "https://www.googleapis.com/upload/youtube/v3/captions?uploadType=multipart&part=snippet"
    try:
        urllib.request.urlopen(urllib.request.Request(url, data=cuerpo, headers={**permiso, "Content-Type": "multipart/related; boundary=corte"}), timeout=120)
        return "Subtítulos: subidos"
    except OSError as e:  # incluye los errores HTTP
        return f"Subtítulos: sin subir ({getattr(e, 'code', 'sin conexión')}). Quedan en el .srt de esta tarea"

def main():
    with open(sys.argv[1], encoding="utf-8") as f: g = json.load(f)
    with open(sys.argv[2], "rb") as f: video = f.read()
    datos = {"grant_type": "refresh_token", **{k: os.environ[f"YOUTUBE_{k.upper()}"] for k in ("client_id", "client_secret", "refresh_token")}}
    r = pedir("https://oauth2.googleapis.com/token", urllib.parse.urlencode(datos).encode(), {})
    permiso = {"Authorization": "Bearer " + json.load(r)["access_token"]}
    meta = ficha(g, programar="--privado" not in sys.argv)
    r = pedir("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", json.dumps(meta).encode(),
              {**permiso, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": str(len(video))})
    r = pedir(r.headers["Location"], video, {**permiso, "Content-Type": "video/mp4"}, "PUT")
    r = json.load(r); video = r["id"]
    print(f"Subido al canal {r.get('snippet', {}).get('channelTitle', '(sin nombre)')}: https://youtu.be/{video}, sale {meta['status'].get('publishAt', 'cuando Pau lo publique')}")
    g["youtube"] = video  # para el reel que invita a verlo (noticiero.yml)
    with open(sys.argv[1], "w", encoding="utf-8") as f: json.dump(g, f, ensure_ascii=False, indent=1)
    srt = sys.argv[2].replace(".mp4", ".srt")
    if os.path.exists(srt):
        with open(srt, "rb") as f: print(subir_subtitulos(video, f.read(), permiso))

if __name__ == "__main__":
    main()
