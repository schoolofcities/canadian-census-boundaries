<script>
	/** onpick: called with the [[west, south], [east, north]] of the chosen place */
	let { onpick } = $props();

	// OpenStreetMap's geocoder. Its usage policy forbids search-as-you-type,
	// so a request is only sent when the form is submitted.
	const NOMINATIM = 'https://nominatim.openstreetmap.org/search';

	let query = $state('');
	let results = $state([]);
	let message = $state('');
	let busy = $state(false);

	async function search(event) {
		event.preventDefault();
		const q = query.trim();
		if (!q || busy) return;
		busy = true;
		results = [];
		message = 'Searching…';
		try {
			const params = new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'ca', limit: '5', 'accept-language': 'en' });
			const response = await fetch(`${NOMINATIM}?${params}`);
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			results = await response.json();
			message = results.length ? '' : 'Nothing found in Canada.';
			if (results.length) go(results[0]); // the others stay listed in case it is the wrong one
		} catch {
			message = 'Search is unavailable right now.';
		} finally {
			busy = false;
		}
	}

	function go({ boundingbox }) {
		const [south, north, west, east] = boundingbox.map(Number);
		onpick([[west, south], [east, north]]);
	}

	function clear() {
		query = '';
		results = [];
		message = '';
	}
</script>

<div class="search">
	<form role="search" onsubmit={search}>
		<input type="text" bind:value={query} placeholder="Search places in Canada" aria-label="Search places in Canada" onkeydown={(e) => e.key === 'Escape' && clear()} />
		{#if query}<button type="button" class="clear" onclick={clear} aria-label="Clear search">×</button>{/if}
		<button type="submit" disabled={busy}>Go</button>
	</form>
	{#if message}<p aria-live="polite">{message}</p>{/if}
	{#if results.length}
		<ul>
			{#each results as result (result.place_id)}
				<li><button type="button" onclick={() => { go(result); results = []; }}>{result.display_name}</button></li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.search { position: absolute; top: 10px; right: 10px; z-index: 3; width: min(300px, calc(100% - 70px)); background: var(--paper); box-shadow: 0 0 0 1px var(--mid); font-size: 13px; }
	form { display: flex; align-items: stretch; }
	input { flex: 1; min-width: 0; border: 0; padding: 8px 10px; background: transparent; color: var(--ink); font: 300 13px var(--sans); }
	button { border: 0; background: none; color: var(--ink); font: 400 13px var(--sans); cursor: pointer; }
	form button[type='submit'] { padding: 0 12px; border-left: 1px solid var(--mid); }
	form button[type='submit']:hover:enabled { background: var(--ink); color: var(--paper); }
	.clear { padding: 0 8px; font-size: 17px; }
	p { margin: 0; padding: 8px 10px; border-top: 1px solid var(--rule); font-size: 12px; }
	ul { margin: 0; padding: 0; list-style: none; max-height: 40vh; overflow-y: auto; }
	li { border-top: 1px solid var(--rule); }
	li button { width: 100%; padding: 7px 10px; text-align: left; font-size: 12px; font-weight: 300; line-height: 1.35; }
	li button:hover { background: var(--ink); color: var(--paper); }
</style>
