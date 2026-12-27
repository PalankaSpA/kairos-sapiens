"""Sube el noticiero a YouTube, programado para las 20:00 de Chile del mismo día.
Uso: python3 youtube.py guion.json video.mp4 [--privado]
Queda privado hasta esa hora, así Pau lo puede ver o cancelar antes en YouTube Studio.
Con --privado no se programa: es para las pruebas a mano.
Permiso en los secretos del repo: YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET y YOUTUBE_REFRESH_TOKEN."""
import datetime, json, os, sys, urllib.error, urllib.parse, urllib.request
from zoneinfo import ZoneInfo

HORA = 20
MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()

def ficha(g, ahora=None, programar=True):
    dia = datetime.date.fromisoformat(g["fecha"]); sin = lambda t: t.replace("<", "").replace(">", "")
    titulo = f"El noticiero de Kairos, {dia.day} de {MESES[dia.month - 1]}: {sin(g.get('principal') or g['noticias'][0]['titular']).rstrip('.')}"
    if len(titulo) > 100: titulo = titulo[:99].rsplit(" ", 1)[0].rstrip(",;:") + "…"
    fuentes = "\n".join(f"• {sin(n['titular'])} {sin(n['medio'])}: {n['enlace']}" for n in g["noticias"])
    texto = ("Las noticias de la semana, comentadas por un filósofo cesante que se cayó al Mapocho.\n\n"
             f"Fuentes:\n{fuentes}\n\nEl Diario completo y para conversar: https://kairos.palanka.cl/\n\n"
             "Kairos es un personaje hecho con IA: resume lo que publicó cada medio y opina. Se puede equivocar. "
             "Un proyecto de Palanka Estudio.")
    sale = datetime.datetime.combine(dia, datetime.time(HORA), ZoneInfo("America/Santiago"))
    ahora = ahora or datetime.datetime.now(datetime.timezone.utc)
    estado = {"privacyStatus": "private", "selfDeclaredMadeForKids": False}
    # Si la hora ya pasó, queda privado y Pau decide: nunca se publica de sorpresa.
    if programar and sale > ahora + datetime.timedelta(minutes=15):
        estado["publishAt"] = sale.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return {"snippet": {"title": titulo, "description": texto[:4900], "categoryId": "25", "defaultLanguage": "es-419",
                        "defaultAudioLanguage": "es-419", "tags": ["noticias", "chile", "mapocho", "kairos"]}, "status": estado}

def pedir(url, datos, cabeceras, metodo="POST"):
    try:
        return urllib.request.urlopen(urllib.request.Request(url, data=datos, headers=cabeceras, method=metodo), timeout=300)
    except urllib.error.HTTPError as e:
        # El motivo que da Google (sin el permiso, que nunca se imprime).
        sys.exit(f"YouTube respondió {e.code}: {e.read().decode('utf-8', 'replace')[:400]}")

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
    print(f"Subido: https://youtu.be/{json.load(r)['id']}, sale {meta['status'].get('publishAt', 'cuando Pau lo publique')}")

if __name__ == "__main__":
    main()
