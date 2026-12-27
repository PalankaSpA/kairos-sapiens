"""Vuelve a generar cartas.json desde el repo de Michi Tarot: python3 traer-cartas.py ../michi-tarot"""
import json, os, re, sys

raiz = os.path.join(sys.argv[1], "content", "mazos", "base")
with open(os.path.join(raiz, "mazo.json"), encoding="utf-8") as f: mazo = json.load(f)
sale = []
for c in mazo["cartas"]:
    with open(os.path.join(raiz, "cartas", c["slug"] + ".md"), encoding="utf-8") as f: t = f.read()
    bloque = lambda h: re.search(rf"^## {h}\n+(.*?)(?=\n## |\Z)", t, re.S | re.M).group(1).strip()
    sale.append({"slug": c["slug"], "nombre": c["nombre"],
                 **{k: {"dice": " ".join(bloque(h).split()), "vida": [l[2:].strip() for l in bloque(v).splitlines() if l.startswith("- ")]}
                    for k, h, v in (("derecha", "Derecha", "En la vida"), ("invertida", "Invertida", "En la vida, invertida"))}})
assert len(sale) == 78
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "cartas.json"), "w", encoding="utf-8") as f:
    json.dump(sale, f, ensure_ascii=False, indent=0)
