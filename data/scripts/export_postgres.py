#!/usr/bin/env python3
"""Export boundary tables from the local PostgreSQL database to GeoPackage in data/raw
and record them in data/manifest.json.

Usage: PGPASSWORD=... python3 data/scripts/export_postgres.py
A table already exported is not exported again (delete its GeoPackage to redo it), but
what TABLES says about its source and licence is brought up to date.
The database is only read. Every column and the original geometry and CRS are kept;
any cleaning happens at tiling time (tile.py).
"""
import datetime, hashlib, json, os, subprocess
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent
MANIFEST = DATA / "manifest.json"
CONNECTION = "PG:host=localhost dbname=census user=postgres"

GAF = {
    "layer": "gaf", "geometry": "point",
    "source": "Scholars GeoPortal", "url": "https://geo.scholarsportal.info/",
    "licence": "Open Government Licence - Canada", "republish": True,
}

# Estimated enumeration areas made for the 2021 update of the Canadian Longitudinal Tract
# Database (processing-2021/ in that repository). Not a Statistics Canada product.
VORONOI = {
    "layer": "ea", "method": "voronoi", "source": "Jeff Allen (CLTD)", "url": "https://github.com/jamaps/CLTD",
    "licence": "MIT (CLTD repository)", "republish": True,
}

# The 1971 enumeration area polygons (in_1971_ea_jct) are not listed: that table is a
# subset of the published file, see download_statcan.py.
TABLES = [{"table": f"in_{year}_gaf_pt", "year": year, **GAF} for year in (1971, 1976, 1981, 1986, 1991, 1996)]
# Block-face points as prepared for the Canadian Longitudinal Tract Database. The table also
# holds randomly generated stand-in points (pt_type 'ea_rand'), which are not tiled.
BLOCK_FACE = {
    "layer": "bf", "geometry": "point", "method": "block-face",
    "source": "Statistics Canada, processed by Jeff Allen (CLTD)",
    "url": "https://github.com/jamaps/CLTD", "licence": "MIT (CLTD repository)", "republish": True,
}
TABLES += [{"table": f"in_{year}_mypoints_all", "year": year, **BLOCK_FACE} for year in (1991, 1996)]

# Enumeration area boundaries as held in the database, not spatially corrected. 1991 is a
# digital boundary file (reaches into water), 1996 a cartographic one.
UNCORRECTED_EA = {"layer": "ea", "source": "Statistics Canada", "via": "the Data Liberation Initiative",
                  "licence": "Data Liberation Initiative", "republish": True}
TABLES += [{"table": table, "year": year, "url": url, **UNCORRECTED_EA}
           for year, table, url in (
               (1991, "in_1991_dbf_ea", "https://geo1.scholarsportal.info/#r/details/_uri@=3769102425"),
               (1996, "in_1996_cbf_ea", "https://geo2.scholarsportal.info/#r/details/_uri@=3577293255"))]

# 2001 dissemination areas (cartographic boundary file) and dissemination blocks (digital
# boundary file).
STATCAN_2001 = {
    "source": "Statistics Canada",
    "url": "https://www12.statcan.gc.ca/census-recensement/2011/geo/bound-limit/bound-limit-2001-eng.cfm",
    "licence": "Statistics Canada Open Licence", "republish": True,
}
TABLES += [{"table": table, "year": 2001, "layer": layer, **STATCAN_2001}
           for layer, table in (("da", "in_2001_cbf_da"), ("db", "in_2001_dbf_db"))]
# one point per dissemination block
TABLES += [{"table": "in_2001_gaf_pt", "year": 2001, **GAF}]

# 2006 dissemination areas and blocks, both cartographic boundary files
STATCAN_2006 = {**STATCAN_2001, "url": "https://www12.statcan.gc.ca/census-recensement/2011/geo/bound-limit/bound-limit-2006-eng.cfm"}
TABLES += [{"table": f"in_2006_cbf_{layer}", "year": 2006, "layer": layer, **STATCAN_2006} for layer in ("da", "db")]

# 2011 dissemination areas and blocks, both cartographic boundary files
STATCAN_2011 = {**STATCAN_2001, "url": "https://www12.statcan.gc.ca/census-recensement/2011/geo/bound-limit/bound-limit-2011-eng.cfm"}
TABLES += [{"table": f"in_2011_cbf_{layer}", "year": 2011, "layer": layer, **STATCAN_2011} for layer in ("da", "db")]
# one record per dissemination block, placed at its dissemination area's representative point
TABLES += [{"table": f"in_{year}_gaf_pt", "year": year, **GAF} for year in (2006, 2011)]

# 2016, as for 2011
STATCAN_2016 = {**STATCAN_2001, "url": "https://www12.statcan.gc.ca/census-recensement/2011/geo/bound-limit/bound-limit-2016-eng.cfm"}
TABLES += [{"table": f"in_2016_cbf_{layer}", "year": 2016, "layer": layer, **STATCAN_2016} for layer in ("da", "db")]
TABLES += [{"table": "in_2016_gaf_pt", "year": 2016, **GAF}]

# 2021 dissemination areas and blocks, cartographic boundary files; they carry IDs but no names
STATCAN_2021 = {**STATCAN_2001, "url": "https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/index2021-eng.cfm?year=21"}
TABLES += [{"table": f"in_2021_cbf_{layer}", "year": 2021, "layer": layer, **STATCAN_2021} for layer in ("da", "db")]

# "slug" keeps their files apart from published enumeration area boundaries
TABLES += [{"table": f"in_{year}_vor_ea", "year": year, "slug": "vea", **VORONOI} for year in (1976, 1981, 1986)]
# a table of unknown origin needs only "table", "layer" and "year"
UNKNOWN = {"source": "Local database", "licence": "not stated", "republish": False}


def main():
    env = {**os.environ, "PGOPTIONS": "-c default_transaction_read_only=on"}
    entries = {e["id"]: e for e in json.loads(MANIFEST.read_text())}
    for t in TABLES:
        layer, year, table = t["layer"], t["year"], t["table"]
        slug = t.get("slug", layer)
        id = f"{year}_{layer}"
        target = DATA / "raw" / "postgres" / slug / str(year) / f"{slug}_{year}.gpkg"
        # what is known about the table; applied even when it is already exported
        known = {k: v for k, v in {**UNKNOWN, **t}.items() if k not in ("year", "table", "slug")}
        if target.exists() and id in entries:
            entries[id].update(known)
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        part = target.with_name("part-" + target.name)
        part.unlink(missing_ok=True)
        subprocess.run(["ogr2ogr", "-f", "GPKG", str(part), CONNECTION, table,
                        "-nln", target.stem], check=True, env=env)
        part.replace(target)
        entries[id] = {
            "id": id, "year": year, "table": table, **known,
            "file": str(target.relative_to(DATA)),
            "downloaded": datetime.date.today().isoformat(),
            "sha256": hashlib.sha256(target.read_bytes()).hexdigest(),
            "tiles": f"{id}.pmtiles",
        }
        print(id, f"{target.stat().st_size / 1e6:.1f} MB")
    ordered = sorted(entries.values(), key=lambda e: (e["layer"], e["year"], e["id"]))
    MANIFEST.write_text(json.dumps(ordered, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
