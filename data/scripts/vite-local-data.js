// Dev-server only: serves what is in data/ to the site. Nothing is written to disk.
//
//   /local/manifest.json      data/manifest.json plus each tile file's size and version
//   /local/tiles/<file>       a PMTiles file from data/tiles, with HTTP range requests
//   /local/index/<id>/<file>  the ID lookup files that data/scripts/tile.py writes
//
// The map loads census geography from tiles only. Build them with data/scripts/tile.py.
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TILES = path.join(DATA, 'tiles');

const info = (file) => stat(file).catch(() => null);

async function sendManifest(res) {
	const entries = JSON.parse(await readFile(path.join(DATA, 'manifest.json'), 'utf8'));
	const withTiles = await Promise.all(
		entries.map(async (e) => {
			const s = await info(path.join(TILES, e.tiles));
			return { ...e, tileBytes: s?.size ?? null, tileVersion: s ? Math.round(s.mtimeMs) : null };
		})
	);
	res.setHeader('Content-Type', 'application/json');
	res.setHeader('Cache-Control', 'no-store');
	res.end(JSON.stringify(withTiles));
}

async function sendTiles(req, res, name) {
	const file = path.join(TILES, name);
	const s = await info(file);
	if (!s) {
		res.statusCode = 404;
		return res.end('No such tile file');
	}
	let start = 0;
	let end = s.size - 1;
	const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
	if (range) {
		start = Number(range[1]);
		if (range[2]) end = Math.min(Number(range[2]), end);
		if (start > end) {
			res.statusCode = 416;
			res.setHeader('Content-Range', `bytes */${s.size}`);
			return res.end();
		}
		res.statusCode = 206;
		res.setHeader('Content-Range', `bytes ${start}-${end}/${s.size}`);
	}
	res.setHeader('Content-Type', 'application/octet-stream');
	res.setHeader('Content-Length', end - start + 1);
	res.setHeader('Accept-Ranges', 'bytes');
	// the page asks for ?v=<file time>, so a rebuilt file gets a new URL and the
	// browser can safely keep the ranges it already has
	res.setHeader('Cache-Control', req.url.includes('?v=') ? 'public, max-age=31536000, immutable' : 'no-store');
	createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
}

async function sendIndex(res, id, name) {
	const file = path.join(TILES, 'index', id, `${name}.json`);
	if (!(await info(file))) {
		res.statusCode = 404;
		return res.end('No such index file');
	}
	res.setHeader('Content-Type', 'application/json');
	res.setHeader('Cache-Control', 'no-store');
	createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

export function localData() {
	return {
		name: 'local-census-data',
		configureServer(server) {
			server.middlewares.use('/local', async (req, res, next) => {
				const url = req.url.split('?')[0];
				try {
					if (url === '/manifest.json') return await sendManifest(res);
					const tiles = /^\/tiles\/([\w-]+\.pmtiles)$/.exec(url);
					if (tiles) return await sendTiles(req, res, tiles[1]);
					const index = /^\/index\/([\w-]+)\/(meta|\d+)\.json$/.exec(url);
					if (index) return await sendIndex(res, index[1], index[2]);
					next();
				} catch (error) {
					server.config.logger.error(`[local data] ${error.message}`);
					res.statusCode = 500;
					res.end('Could not read local data; see the dev server log.');
				}
			});
		}
	};
}
