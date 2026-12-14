import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { localData } from './data/scripts/vite-local-data.js';

export default defineConfig({
	plugins: [localData(), sveltekit()],
	// tiling writes files of hundreds of megabytes here; the local data plugin reads them
	// directly, so the dev server has no need to watch them
	server: { watch: { ignored: ['**/data/raw/**', '**/data/tiles/**'] } }
});
