# Canadian Census Boundary Viewer

An interactive map of historical and current census geography in Canada: boundaries, block-face
points and geography attribute file points. It does not include census counts or other tabular data.

https://schoolofcities.github.io/canadian-census-boundaries/

Made by Jeff Allen at the [School of Cities](https://schoolofcities.utoronto.ca/), University of Toronto.

## Development

```
npm install
npm run dev
```

The site is built with SvelteKit and MapLibre. The dev server reads map data from `data/`, and the
published site reads it from Cloudflare R2.

## Data

The raw files and map tiles are too large for git. [data/manifest.json](data/manifest.json) lists
each dataset with its source and licence, and the scripts in `data/scripts` download or export the
files (`download_*.py`, `add_geoportal.py`, `export_postgres.py`), build the tiles (`tile.py`) and
upload them (`publish.py`). Some steps rely on files downloaded by hand or on a local database.

Tiling needs GDAL and tippecanoe, and uploading needs rclone.

## Licence

The code is under the [MIT licence](LICENSE). Each dataset has its own terms, shown in the app
under "About this data".
