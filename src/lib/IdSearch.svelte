<script>
	import { findId, indexInfo } from '$lib/idIndex.js';

	/** entry: the dataset to search; onfound: called with { id, bounds } */
	let { entry, label, onfound } = $props();

	let query = $state('');
	let message = $state('');
	let example = $state('');

	$effect(() => {
		const wanted = entry;
		query = message = example = '';
		if (wanted.tileVersion) indexInfo(wanted).then((i) => wanted.id === entry.id && (example = i.example), () => {});
	});

	async function search(event) {
		event.preventDefault();
		const id = query.trim();
		const wanted = entry;
		if (!id) return;
		message = '';
		try {
			const bounds = await findId(wanted, id);
			if (wanted.id !== entry.id) return; // the layer changed meanwhile
			if (bounds) onfound({ id, bounds });
			else message = `No unit with the ID ${id} in this layer. Enter the full ID.`;
		} catch {
			message = 'There is no ID index for this dataset yet.';
		}
	}
</script>

<form role="search" onsubmit={search}>
	<input type="text" bind:value={query} placeholder={example ? `Find by full ID, e.g. ${example}` : 'Find by full ID'} aria-label={label} spellcheck="false" autocomplete="off" />
	<button type="submit">Find</button>
</form>
{#if message}<p aria-live="polite">{message}</p>{/if}

<style>
	form { display: flex; align-items: stretch; margin-top: 10px; border: 1px solid var(--mid); }
	input { flex: 1; min-width: 0; border: 0; padding: 5px 8px; background: transparent; color: var(--ink); font: 300 12px var(--sans); }
	button { border: 0; border-left: 1px solid var(--mid); padding: 0 10px; background: none; color: var(--ink); font: 400 12px var(--sans); cursor: pointer; }
	button:hover { background: var(--ink); color: var(--paper); }
	p { margin: 5px 0 0; font-size: 11px; color: var(--red-text); }
</style>
