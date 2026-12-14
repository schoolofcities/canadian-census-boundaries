// Look a unit up by its full ID. Tiles can only be read by location, so data/scripts/tile.py
// writes a small index beside them: ID -> bounding box, split into files by a hash of the ID.
import { dataUrl } from '$lib/dataUrl.js';

const cache = new Map();

async function read(entry, file) {
	const url = `${dataUrl(`index/${entry.id}/${file}.json`)}?v=${entry.tileVersion}`;
	if (!cache.has(url)) {
		const request = fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))));
		request.catch(() => cache.delete(url));
		cache.set(url, request);
	}
	return cache.get(url);
}

/** FNV-1a, as in data/scripts/tile.py */
function hash(text) {
	let h = 2166136261;
	for (const byte of new TextEncoder().encode(text)) h = Math.imul(h ^ byte, 16777619) >>> 0;
	return h;
}

/** { shards, count, example } */
export const indexInfo = (entry) => read(entry, 'meta');

/** The bounds of the unit with exactly this ID, as [[west, south], [east, north]], or null. */
export async function findId(entry, id) {
	const { shards } = await indexInfo(entry);
	const units = await read(entry, hash(id) % shards);
	if (!Object.hasOwn(units, id)) return null;
	const [west, south, east, north] = units[id];
	return [[west, south], [east, north]];
}
