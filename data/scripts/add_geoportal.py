#!/usr/bin/env python3
"""Record files downloaded by hand from Scholars GeoPortal in data/manifest.json.

Usage: python3 data/scripts/add_geoportal.py
Put the zip, as downloaded, in data/raw/geoportal first. Nothing is fetched.
"""
import datetime, hashlib, json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent
MANIFEST = DATA / "manifest.json"

DATASETS = [{
    "layer": "cd", "year": 1961,
    "zip": "OpenContent_HACOLP_1961_CD_Canada.zip",
    "inside": "OpenContent_HACOLP_1961_CD_Canada/data/HACOLP_cds_1961.shp",
    "source": "Historical Atlas of Canada", "via": "Scholars GeoPortal",
    "url": "https://geo.scholarsportal.info/",
    "licence": "Historical Atlas of Canada data use agreement", "republish": True,
}]


def main():
    entries = {e["id"]: e for e in json.loads(MANIFEST.read_text())}
    for d in DATASETS:
        id = f"{d['year']}_{d['layer']}"
        target = DATA / "raw" / "geoportal" / d["zip"]
        entries[id] = {
            "id": id, **{k: v for k, v in d.items() if k != "zip"},
            "file": str(target.relative_to(DATA)),
            "downloaded": datetime.date.fromtimestamp(target.stat().st_mtime).isoformat(),
            "sha256": hashlib.sha256(target.read_bytes()).hexdigest(),
            "tiles": f"{id}.pmtiles",
        }
        print(id, f"{target.stat().st_size / 1e6:.1f} MB")
    ordered = sorted(entries.values(), key=lambda e: (e["layer"], e["year"], e["id"]))
    MANIFEST.write_text(json.dumps(ordered, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
