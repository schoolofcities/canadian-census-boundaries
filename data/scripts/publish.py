#!/usr/bin/env python3
"""Upload the tiles, the ID indexes and a public dataset list to Cloudflare R2.

Usage: python3 data/scripts/publish.py [--list-only | --dry-run] [--to REMOTE:BUCKET]
  --list-only  write the public dataset list to data/tiles/publish and upload nothing
  --dry-run    show what would be uploaded
Needs rclone, with a remote for R2 set up by `rclone config` (the keys stay in rclone's own
settings, never in this folder). Only new and changed files are sent.
"""
import json, shutil, subprocess, sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent
TILES = DATA / "tiles"
OUT = TILES / "publish"  # inside data/tiles, so git ignores it
BUCKET = "r2:census-boundary-tiles"
# datasets to keep off the public site, e.g. {"1991_ea", "1996_ea"}
HOLD_BACK = set()
# what the page reads; local paths, database table names and notes are left out
PUBLIC = ("id", "year", "layer", "source", "url", "licence", "method", "via", "format", "geometry", "tiles")
# files are asked for with ?v=<version>, so browsers and Cloudflare may keep them
KEEP = "Cache-Control: public, max-age=31536000, immutable"


def public_list():
    entries, missing = [], []
    for e in json.loads((DATA / "manifest.json").read_text()):
        if e["id"] in HOLD_BACK or not e.get("republish"):
            continue
        tiles, index = TILES / e["tiles"], TILES / "index" / e["id"] / "meta.json"
        if not tiles.exists() or not index.exists():
            missing.append(e["id"])
            continue
        entry = {k: e[k] for k in PUBLIC if k in e}
        if "table" in e:
            entry["table"] = True  # the page words the credit by whether there is one, not its name
        entry["tileBytes"] = tiles.stat().st_size
        entry["tileVersion"] = round(max(tiles.stat().st_mtime, index.stat().st_mtime) * 1000)
        entries.append(entry)
    if missing:
        sys.exit(f"No tiles or ID index for: {', '.join(missing)}. Run data/scripts/tile.py first.")
    return entries


def main():
    args = sys.argv[1:]
    bucket = args[args.index("--to") + 1] if "--to" in args else BUCKET
    dry = ["--dry-run"] if "--dry-run" in args else []

    entries = public_list()
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "manifest.json").write_text(json.dumps(entries, ensure_ascii=False, separators=(",", ":")))
    files = [e["tiles"] for e in entries]
    files += [f"index/{e['id']}/{f.name}" for e in entries for f in sorted((TILES / "index" / e["id"]).glob("*.json"))]
    (OUT / "files.txt").write_text("\n".join(files) + "\n")
    size = sum((TILES / f).stat().st_size for f in files)
    print(f"{len(entries)} datasets, {len(files)} files, {size / 1e9:.2f} GB")
    if "--list-only" in args:
        return

    if not shutil.which("rclone"):
        sys.exit("rclone is not installed: see https://rclone.org/install/")
    common = ["--progress", "--s3-no-check-bucket", *dry]
    subprocess.run(["rclone", "copy", str(TILES), bucket, "--files-from", str(OUT / "files.txt"),
                    "--transfers", "8", "--header-upload", KEEP, *common], check=True)
    # last, so that the list never names a file that has not arrived
    subprocess.run(["rclone", "copyto", str(OUT / "manifest.json"), f"{bucket}/manifest.json",
                    "--header-upload", "Cache-Control: no-cache", *common], check=True)


if __name__ == "__main__":
    main()
