#!/usr/bin/env python3
"""Download Statistics Canada boundary files into data/raw and record them in data/manifest.json.

Usage: python3 data/scripts/download_statcan.py
A file already in data/raw is not downloaded again. The zip is kept as published.
"""
import datetime, hashlib, json, shutil, urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent
MANIFEST = DATA / "manifest.json"

DATASETS = [{
    "layer": "ea", "year": 1971,
    # the federal open data record is the page to cite; the file sits on the maps.canada.ca server
    "url": "https://open.canada.ca/data/en/dataset/8e98d369-18bd-47ee-8bfd-e75577eb4119",
    "download": "https://ftp.maps.canada.ca/pub/statcan_statcan/Urban-development_Developpement-urbain/"
                "enumeration-area-restoration_restauration-secteurs-denombrement/"
                "1971_enumeration_area_restoration_en.gdb.zip",
    "licence": "Open Government Licence - Canada",
}]


# Files downloaded by hand and left where they were put; they are only recorded here
MANUAL = [{
    # one row per dissemination block, each located at its dissemination area's representative point
    "layer": "gaf", "year": 2021, "geometry": "point", "format": "gaf-csv",
    "file": "raw/statcan/gaf/2021_92-151_X.zip",
    "url": "https://www150.statcan.gc.ca/n1/en/catalogue/92-151-X",
    "licence": "Statistics Canada Open Licence",
}]
# aggregate dissemination areas, cartographic boundary files; only the 2016 file has names
MANUAL += [{
    "layer": "ada", "year": year, "format": "shp", "file": f"raw/statcan/ada/lada000b{year % 100}a_e.zip",
    "url": f"https://www12.statcan.gc.ca/census-recensement/{page}", "licence": "Statistics Canada Open Licence",
    **({"name_column": "CDNAME"} if year == 2016 else {}),
} for year, page in ((2016, "2011/geo/bound-limit/bound-limit-2016-eng.cfm"),
                     (2021, "2021/geo/sip-pis/boundary-limites/index2021-eng.cfm?year=21"))]
# 2026, cartographic boundary files as zipped GeoPackages; electoral districts are filed by
# their representation order (2023), as for the other years
MANUAL += [{
    "layer": layer, "year": year, "format": "gpkg-zip", "file": f"raw/statcan/2026/{name}.zip",
    "url": "https://www12.statcan.gc.ca/census-recensement/2026/geo/sip-pis/boundary-limites/index2026-eng.cfm?Year=26",
    "licence": "Open Government Licence - Canada",
    **({"bilingual": True} if layer in ("cd", "csd", "fed") else {}),  # these have names
} for layer, year, name in (("ada", 2026, "lada000b26p_e"), ("cd", 2026, "lcd_000b26p_e"),
                            ("csd", 2026, "lcsd000b26p_e"), ("da", 2026, "lda_000b26p_e"),
                            ("db", 2026, "ldb_000b26p_e"), ("fed", 2023, "lfed000b26p_e"))]


def main():
    entries = {e["id"]: e for e in json.loads(MANIFEST.read_text())}
    for d in DATASETS:
        id = f"{d['year']}_{d['layer']}"
        target = DATA / "raw" / "statcan" / d["layer"] / str(d["year"]) / d["download"].rsplit("/", 1)[1]
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            part = target.with_name(target.name + ".part")
            with urllib.request.urlopen(d["download"], timeout=600) as response, part.open("wb") as out:
                shutil.copyfileobj(response, out)
            part.replace(target)
        entries[id] = {
            "id": id, "year": d["year"], "layer": d["layer"], "source": "Statistics Canada",
            "url": d["url"], "download": d["download"],
            "file": str(target.relative_to(DATA)),
            "licence": d["licence"], "republish": True,
            "downloaded": datetime.date.fromtimestamp(target.stat().st_mtime).isoformat(),
            "sha256": hashlib.sha256(target.read_bytes()).hexdigest(),
            "tiles": f"{id}.pmtiles",
        }
        print(id, f"{target.stat().st_size / 1e6:.1f} MB")
    for d in MANUAL:
        id = f"{d['year']}_{d['layer']}"
        target = DATA / d["file"]
        if not target.exists():
            print(id, "missing:", d["file"])
            continue
        entries[id] = {
            "id": id, **d, "source": "Statistics Canada", "republish": True,
            "downloaded": datetime.date.fromtimestamp(target.stat().st_mtime).isoformat(),
            "sha256": hashlib.sha256(target.read_bytes()).hexdigest(),
            "tiles": f"{id}.pmtiles",
        }
        print(id, f"{target.stat().st_size / 1e6:.1f} MB")
    ordered = sorted(entries.values(), key=lambda e: (e["layer"], e["year"], e["id"]))
    MANIFEST.write_text(json.dumps(ordered, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
