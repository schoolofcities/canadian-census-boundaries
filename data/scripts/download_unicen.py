#!/usr/bin/env python3
"""Download UNI·CEN boundary files (WGS84) from Borealis and record them in data/manifest.json.

Most levels come as GeoPackage. Federal electoral districts (FED) are only published in
older formats, so their GeoJSON is used.

Usage: python3 data/scripts/download_unicen.py [LEVEL]    (LEVEL defaults to CD)
Existing files whose checksum matches the publisher's are not downloaded again.
"""
import datetime, hashlib, json, re, sys, urllib.parse, urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent
MANIFEST = DATA / "manifest.json"
API = "https://borealisdata.ca/api"


def get_json(url):
    with urllib.request.urlopen(url, timeout=120) as r:
        return json.load(r)["data"]


def digest(path, algorithm):
    h = hashlib.new(algorithm)
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def find_datasets(level):
    series = r" \(CBF-Harmonized Shorelines\)" if level == "FED" else ""
    fmt = "geojson" if level == "FED" else "GeoPackage"
    pattern = re.compile(rf"^UNI-CEN Boundaries{series} - .*\({level}\) - (\d{{4}}) - {fmt} format \(WGS84")
    found, start = {}, 0
    while True:
        query = urllib.parse.urlencode({"q": "*", "subtree": "unicen_boundaries", "type": "dataset",
                                        "per_page": 500, "start": start})
        page = get_json(f"{API}/search?{query}")
        for item in page["items"]:
            match = pattern.match(item["name"])
            if match:
                found[int(match[1])] = item
        start += 500
        if start >= page["total_count"]:
            return dict(sorted(found.items()))


def main():
    level = (sys.argv[1] if len(sys.argv) > 1 else "CD").upper()
    layer = level.lower()
    entries = {e["id"]: e for e in json.loads(MANIFEST.read_text())} if MANIFEST.exists() else {}
    datasets = find_datasets(level)
    if not datasets:
        sys.exit(f"No datasets found for level {level}")

    for year, item in datasets.items():
        version = get_json(f"{API}/datasets/:persistentId/?persistentId={item['global_id']}")["latestVersion"]
        # some datasets carry no licence at all: record that, and treat them as not republishable
        licence = (version.get("license") or {}).get("name") or "see Borealis link"
        folder = DATA / "raw" / "unicen" / layer / str(year)
        folder.mkdir(parents=True, exist_ok=True)
        main_file = None
        for f in version["files"]:
            info = f["dataFile"]
            target = folder / Path(info["filename"]).name
            md5 = info.get("md5")
            if not (target.exists() and md5 and digest(target, "md5") == md5):
                part = target.with_name(target.name + ".part")
                urllib.request.urlretrieve(f"{API}/access/datafile/{info['id']}", part)
                if md5 and digest(part, "md5") != md5:
                    sys.exit(f"Checksum mismatch for {target.name}; left at {part}")
                part.replace(target)
            if target.suffix in (".gpkg", ".geojson"):
                main_file = target
        if main_file is None:
            sys.exit(f"No boundary file in {item['global_id']}")

        key = f"{year}_{layer}"
        sha = digest(main_file, "sha256")
        old = entries.get(key, {})
        entries[key] = {
            "id": key,
            "year": year,
            "layer": layer,
            "source": "UNI·CEN",
            "url": item["url"],
            "version": f"{version.get('versionNumber')}.{version.get('versionMinorNumber')}",
            "file": str(main_file.relative_to(DATA)),
            "licence": licence,
            "republish": licence.startswith("CC"),
            "downloaded": old["downloaded"] if old.get("sha256") == sha else datetime.date.today().isoformat(),
            "sha256": sha,
            "tiles": f"{key}.pmtiles",
        }
        if "permission" in old:  # added by hand: keep it, and what it allows
            entries[key].update(permission=old["permission"], republish=old["republish"])
        ordered = sorted(entries.values(), key=lambda e: (e["layer"], e["year"], e["id"]))
        MANIFEST.write_text(json.dumps(ordered, indent=2, ensure_ascii=False) + "\n")
        print(year, main_file.name, f"{main_file.stat().st_size / 1e6:.1f} MB", licence, flush=True)


if __name__ == "__main__":
    main()
