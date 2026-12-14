#!/usr/bin/env python3
"""Build one PMTiles file in data/tiles for each dataset in data/manifest.json.

Usage: python3 data/scripts/tile.py [LAYER or ID ...] [--force | --index-only]    (e.g. cd, 2016_da; default is all)
A dataset is skipped when its tiles are newer than its source file.
Each build also writes an ID index to data/tiles/index; --index-only writes just that, for
every dataset named, leaving the tiles alone.
Everything, including temporary files, stays inside the project folder.
"""
import io, json, math, shutil, subprocess, sys, tempfile, zipfile
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent
TILES = DATA / "tiles"
FIELDS = "geosid,geoname,in_canada,no_data,is_placeholder,areakm_net,source"
# geoname for database tables: a real name where the table has one (for small areas, that of
# the census subdivision), otherwise empty; the page shows the ID by itself then
GAF_NAMES = {1976: "csdname", 1981: "csd_name", 1986: "csd_name", 1991: "csd_name", 1996: "csdname",
             2006: "csdname", 2011: "csdname", 2016: '"CSDname/SDRnom"'}
AREA_NAMES = {2011: "csdname", 2016: "csdname"}  # dissemination areas and blocks


def fnv1a(text):
    h = 2166136261
    for byte in text.encode():
        h = ((h ^ byte) * 16777619) & 0xFFFFFFFF
    return h


def positions(coordinates):
    if isinstance(coordinates[0], (int, float)):
        yield coordinates
    else:
        for part in coordinates:
            yield from positions(part)


def write_index(geojson, target):
    """ID -> bounding box, in files of a couple of thousand IDs chosen by a hash of the ID,
    so that the page can find a unit while fetching very little (src/lib/idIndex.js)."""
    bounds = {}
    with geojson.open() as lines:
        for line in lines:
            feature = json.loads(line)
            id, geometry = feature["properties"].get("geosid"), feature["geometry"]
            if id is None or not geometry or not geometry.get("coordinates"):
                continue
            xs, ys = zip(*((p[0], p[1]) for p in positions(geometry["coordinates"])))
            box = [min(xs), min(ys), max(xs), max(ys)]
            old = bounds.get(str(id))  # an ID can cover several features
            if old:
                box = [min(old[0], box[0]), min(old[1], box[1]), max(old[2], box[2]), max(old[3], box[3])]
            bounds[str(id)] = box
    shards = [{} for _ in range(max(1, math.ceil(len(bounds) / 2000)))]
    for id, box in bounds.items():
        shards[fnv1a(id) % len(shards)][id] = [round(v, 5) for v in box]
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent, prefix=".tmp-") as tmp:
        built = Path(tmp) / "index"
        built.mkdir()
        for n, units in enumerate(shards):
            (built / f"{n}.json").write_text(json.dumps(units, ensure_ascii=False, separators=(",", ":")))
        ids = sorted(bounds)
        meta = {"shards": len(shards), "count": len(ids), "example": ids[len(ids) // 2] if ids else ""}
        (built / "meta.json").write_text(json.dumps(meta, ensure_ascii=False))
        shutil.rmtree(target, ignore_errors=True)
        built.rename(target)
    return len(bounds)


def named(column):
    return f"TRIM(COALESCE({column}, ''))" if column else "''"
MAX_ZOOM = 10
LAYER_MAX_ZOOM = {"ada": 12, "ea": 12, "bf": 12, "da": 12, "db": 12}  # urban units can be only a block across
# half a million blocks are too many to draw across a province: no tiles below this zoom
LAYER_MIN_ZOOM = {"db": 9}


def main():
    args = [a for a in sys.argv[1:] if a not in ("--force", "--index-only")]
    force = "--force" in sys.argv
    index_only = "--index-only" in sys.argv
    TILES.mkdir(parents=True, exist_ok=True)
    for entry in json.loads((DATA / "manifest.json").read_text()):
        if args and not {entry["layer"], entry["id"]} & {a.lower() for a in args}:
            continue
        source = DATA / entry["file"]
        target = TILES / entry["tiles"]
        if not index_only and not force and target.exists() and target.stat().st_mtime > source.stat().st_mtime:
            continue
        # point files with hundreds of thousands of records are thinned when zoomed out
        dense = entry["layer"] == "bf" or (entry["layer"] == "gaf" and entry["year"] == 2001)
        max_zoom = 12 if dense else LAYER_MAX_ZOOM.get(entry["layer"], MAX_ZOOM)
        with tempfile.TemporaryDirectory(dir=TILES, prefix=".tmp-") as tmp:
            geojson = Path(tmp) / "features.geojsonl"
            part = Path(tmp) / "out.pmtiles"
            if entry.get("via") and entry["layer"] == "cd":  # 1961, Historical Atlas of Canada; counts are left out
                inside = Path(entry["inside"])
                columns = ["-dialect", "sqlite", "-sql",
                           f"SELECT geometry, CDNAMEPROV AS geosid, CDNAME AS geoname FROM {inside.stem}",
                           "-makevalid", "-nlt", "PROMOTE_TO_MULTI", "-t_srs", "EPSG:4326"]
                source = f"/vsizip/{source}/{inside}"
            elif entry.get("format") == "gaf-csv":  # 2021, as published: a zipped Latin-1 CSV, coordinates in columns
                name = source.name.removesuffix(".zip")
                utf8 = Path(tmp) / f"{name}.csv"  # GDAL reads CSV as UTF-8 only
                with zipfile.ZipFile(source) as z, z.open(f"{name}.csv") as raw, utf8.open("w", encoding="utf-8") as out:
                    shutil.copyfileobj(io.TextIOWrapper(raw, encoding="latin-1", newline=""), out)
                columns = ["-oo", "X_POSSIBLE_NAMES=DARPLONG_ADLONG", "-oo", "Y_POSSIBLE_NAMES=DARPLAT_ADLAT",
                           "-dialect", "sqlite", "-sql",
                           # every block of a dissemination area has the same location: one point per area
                           f'SELECT geometry, DAUID_ADIDU AS geosid, CSDNAME_SDRNOM AS geoname FROM "{name}" GROUP BY DAUID_ADIDU',
                           "-s_srs", "EPSG:4269", "-t_srs", "EPSG:4326"]
                source = utf8
            elif entry.get("format") == "shp":  # a zipped shapefile, as published
                name = source.name.removesuffix(".zip")
                columns = ["-dialect", "sqlite", "-sql",
                           f"SELECT geometry, {entry['layer'].upper()}UID AS geosid, {named(entry.get('name_column'))} AS geoname FROM {name}",
                           # no -makevalid: on the very detailed 2021 coastlines it runs out of memory
                           "-nlt", "PROMOTE_TO_MULTI", "-t_srs", "EPSG:4326"]
                source = f"/vsizip/{source}/{name}.shp"
            elif entry.get("format") == "gpkg-zip":  # a zipped GeoPackage; reading it inside the zip is very slow
                name = source.name.removesuffix(".zip")
                with zipfile.ZipFile(source) as z:
                    source = Path(z.extract(f"{name}.gpkg", tmp))
                code = entry["layer"].upper()
                # the English name column is filled only where it differs from the combined one
                geoname = f"TRIM(COALESCE(NULLIF({code}ENAME, ''), {code}NAME, ''))" if entry.get("bilingual") else "''"
                columns = ["-sql", f"SELECT geom, {code}UID AS geosid, {geoname} AS geoname FROM {name}",
                           "-nlt", "PROMOTE_TO_MULTI", "-t_srs", "EPSG:4326"]
            elif entry.get("method") == "voronoi":  # estimated areas; they have no EA code, and counts are left out
                columns = ["-dialect", "sqlite", "-sql",
                           f"SELECT geom, CAST(id AS TEXT) AS geosid, '' AS geoname FROM {source.stem}",
                           "-nlt", "PROMOTE_TO_MULTI", "-t_srs", "EPSG:4326"]
            elif entry["layer"] == "ea" and "table" in entry:  # 1991 and 1996, from the database; no names
                code = {1991: "CAST(ea AS TEXT)", 1996: "eauid"}[entry["year"]]  # province, district, EA
                columns = ["-dialect", "sqlite", "-sql",
                           f"SELECT geom, {code} AS geosid, '' AS geoname FROM {source.stem}",
                           "-makevalid", "-nlt", "PROMOTE_TO_MULTI", "-t_srs", "EPSG:4326"]
            elif entry["layer"] == "ea":  # a zipped geodatabase, named by its 1971 metropolitan area; counts are left out
                columns = ["-dialect", "sqlite", "-sql",
                           "SELECT Shape, Full_enumeration_area_code_1971 AS geosid, "
                           f"{named('Census_metropolitan_or_agglomeration_area_name_1971')} AS geoname FROM STC_FGP_EA71",
                           "-makevalid", "-nlt", "PROMOTE_TO_MULTI", "-t_srs", "EPSG:4326"]
                source = f"/vsizip/{source}/{source.name.removesuffix('.zip')}"
            elif entry["layer"] == "bf":  # one ID per point (the table's row number); the EA is kept beside it
                columns = ["-dialect", "sqlite", "-sql",
                           f"SELECT geom, CAST(id AS TEXT) AS geosid, '' AS geoname, CAST(eauid AS TEXT) AS ea "
                           f"FROM {source.stem} WHERE pt_type = 'bf'",
                           "-t_srs", "EPSG:4326"]
            elif entry["layer"] in ("da", "db"):  # from the database
                code = "dauid" if entry["layer"] == "da" else "blockuid" if entry["year"] == 2001 else "dbuid"
                columns = ["-dialect", "sqlite", "-sql",
                           f"SELECT geom, {code} AS geosid, {named(AREA_NAMES.get(entry['year']))} AS geoname FROM {source.stem}",
                           "-makevalid", "-nlt", "PROMOTE_TO_MULTI", "-t_srs", "EPSG:4326"]
            elif entry["layer"] == "gaf":  # counts are left out
                year = entry["year"]
                group = ""
                if year == 2001:  # one point per block
                    code = "cb_id"
                elif year >= 2006:  # every block of a dissemination area has the same location: one point per area
                    code = '"DAuid/ADidu"' if year == 2016 else "dauid"  # 2016 has bilingual column names
                    group = f" GROUP BY {code}"
                else:  # province, electoral district and EA codes; names differ by year, and 1991 drops leading zeros
                    prov, district, number = {1971: ("prov_code", "elec", "ea"),
                                              1996: ("prcode", "fedcode", "eacode")}.get(year, ("prov", "fed", "ea"))
                    code = f"{prov} || substr('000' || {district}, -3) || substr('000' || {number}, -3)"
                columns = ["-dialect", "sqlite", "-sql",
                           f"SELECT geom, {code} AS geosid, {named(GAF_NAMES.get(year))} AS geoname FROM {source.stem}{group}",
                           "-t_srs", "EPSG:4326"]
            elif entry["layer"] == "fed":  # different schema: area is "areakm", and there are no flags
                columns = ["-sql", f"SELECT geosid, geoname, areakm AS areakm_net, source FROM {source.stem}"]
            else:
                columns = ["-select", FIELDS]
            subprocess.run(["ogr2ogr", "-f", "GeoJSONSeq", str(geojson), str(source),
                            *columns, "-lco", "COORDINATE_PRECISION=7"], check=True)
            indexed = write_index(geojson, TILES / "index" / entry["id"])
            if index_only:
                print(entry["id"], f"{indexed} IDs indexed", flush=True)
                continue
            # run inside tmp with relative paths: tippecanoe records its command line and
            # file names in the tiles' metadata, which gets published with them
            subprocess.run(["tippecanoe", "-q", "-o", part.name, "-l", "boundaries",
                            "-n", entry["id"], "-N", f"{entry['source']} {entry['layer']} {entry['year']}",
                            f"-Z{LAYER_MIN_ZOOM.get(entry['layer'], 0)}", f"-z{max_zoom}",
                            # -r1: tippecanoe thins points at low zooms unless told not to
                            # dense point files keep every point from zoom 11, thinned evenly below
                            *(["-r1.7", "-B11"] if dense
                              else ["-r1"] if entry.get("geometry") == "point"
                              else ["--detect-shared-borders"]),  # neighbours simplify identically
                            "--no-feature-limit", "--no-tile-size-limit",  # never drop units
                            "--no-tiny-polygon-reduction",
                            "--temporary-directory", ".",
                            geojson.name], check=True, cwd=tmp)
            shutil.move(part, target)
        print(entry["id"], f"{target.stat().st_size / 1e6:.1f} MB", flush=True)


if __name__ == "__main__":
    main()
