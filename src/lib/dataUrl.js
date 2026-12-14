// Where the tiles, the dataset list and the ID indexes are read from.
//
// Under `npm run dev` they come from the data folder on this computer (served at /local by
// data/scripts/vite-local-data.js). The built site reads them from Cloudflare R2, where
// data/scripts/publish.py puts them.
import { base } from '$app/paths';

// the public address of the bucket, with no slash at the end
const CLOUD = 'https://pub-23f11ec33ad64d1f92e8f3f02b9ad0e2.r2.dev';

/** The full address of a data file, e.g. dataUrl('manifest.json'). */
export const dataUrl = (path) => new URL(`${import.meta.env.DEV ? `${base}/local` : CLOUD}/${path}`, location.href).href;

/** A PMTiles file: in a tiles folder locally, at the top of the bucket on Cloudflare. */
export const tileUrl = (file) => dataUrl(import.meta.env.DEV ? `tiles/${file}` : file);
