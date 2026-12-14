<script>
	import { onMount } from 'svelte';
	import { slide } from 'svelte/transition';
	import { base } from '$app/paths';
	import Map from '$lib/Map.svelte';
	import ColorWheel from '$lib/ColorWheel.svelte';
	import IdSearch from '$lib/IdSearch.svelte';
	import { indexInfo } from '$lib/idIndex.js';
	import { dataUrl } from '$lib/dataUrl.js';
	import { readLayers, writeLayers } from '$lib/shareState.js';
	import { GLOSSARY, LAYER_NAMES, caveat, credit, description, references } from '$lib/sources.js';

	// colours for added layers, used in turn
	const COLOURS = ['#3b6fd8', '#e69f00', '#7b3fb5', '#2e9e44', '#d6409f', '#1a1a19'];

	// the mark in the header: one area split again and again, so that neighbours share edges.
	// Each level is the full outline of its squares, including edges a coarser level also has
	const LEVELS = [
		'M0 0H64V64H0ZM32 0V64M32 32H64',
		'M32 32H64V64H32ZM48 32V64M32 48H64',
		'M48 48H64V64H48ZM56 48V64M48 56H64'
	];

	let datasets = $state([]);
	let error = $state('');
	let loading = $state({});
	// in drawing order as in a GIS: the first in the list is on top
	let choices = $state([
		{ key: 'l1', layer: 'cd', year: 2026, visible: true, color: '#eb223d', width: 1.5 },
		{ key: 'l2', layer: 'cd', year: 1901, visible: true, color: '#4dd6c5', width: 5.25 }
	]);
	let aboutOpen = $state(false);
	let panel, aboutToggle;
	const sliding = () => ({ duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350 });

	/** From the foot of the About section: close it and go back to the top of the panel. */
	function closeAbout() {
		aboutOpen = false;
		aboutToggle.focus({ preventScroll: true });
		panel.scrollTo({ top: 0, behavior: sliding().duration ? 'smooth' : 'auto' });
	}
	let added = 2; // layers ever made, so keys are never reused
	let found = $state(null); // the unit last searched for by ID, for the map to go to
	let searches = 0;

	function showUnit(choice, entry, unit) {
		choice.visible = true;
		found = { ...unit, key: choice.key, entryId: entry.id, n: ++searches };
	}

	// the mark takes the colours and line widths of the layers on the map: the top layer draws
	// the coarsest level. A point layer's size is not a line width, so it draws a plain line
	const markLines = $derived.by(() => {
		const shown = sides.filter((s) => s.visible).map((s) => ({ color: s.color, width: s.entry?.geometry === 'point' ? 1.5 : s.width }));
		return shown.length ? shown : [{ color: '#1f1f1f', width: 1.5 }];
	});

	const layers = $derived([...new Set(datasets.map((d) => d.layer))]);
	const yearsOf = (layer) => datasets.filter((d) => d.layer === layer);
	const sides = $derived(choices.map((c) => ({ ...c, entry: datasets.find((d) => d.layer === c.layer && d.year === c.year) })));

	// Layers cover different years (tracts start in 1951). When a layer changes, move
	// a year it lacks to the nearest one it has.
	$effect(() => {
		for (const choice of choices) {
			const available = yearsOf(choice.layer);
			if (!available.length || available.some((d) => d.year === choice.year)) continue;
			choice.year = available.reduce((best, d) =>
				Math.abs(d.year - choice.year) < Math.abs(best.year - choice.year) ? d : best
			).year;
		}
	});

	/** Swap a layer with the one above (-1) or below (1); higher in the panel is higher on the map. */
	function move(i, by) {
		[choices[i], choices[i + by]] = [choices[i + by], choices[i]];
	}

	/** Size the small line of the title so that it is exactly as wide as the word under it. */
	function fitAbove(node) {
		const word = node.nextElementSibling;
		const fit = () => {
			node.style.fontSize = '';
			const size = parseFloat(getComputedStyle(node).fontSize);
			node.style.fontSize = `${(size * word.getBoundingClientRect().width) / node.getBoundingClientRect().width}px`;
		};
		const watch = new ResizeObserver(fit); // the word changes size on small screens
		watch.observe(word);
		document.fonts.ready.then(fit);
		return { destroy: () => watch.disconnect() };
	}

	/** A new layer starts as the same kind as the last one, in a year not yet shown. */
	function addLayer() {
		const layer = choices.at(-1)?.layer ?? layers[0];
		const used = choices.filter((c) => c.layer === layer).map((c) => c.year);
		const years = yearsOf(layer).map((d) => d.year);
		const year = years.findLast((y) => !used.includes(y)) ?? years.at(-1);
		choices.push({ key: `l${++added}`, layer, year, visible: true, color: COLOURS[(added - 3 + COLOURS.length) % COLOURS.length], width: 1.5 });
	}

	// The layers are kept in the URL, so that it can be shared. Nothing is written until the
	// URL the page was opened with has been read.
	let restored = $state(false);

	function applyUrl() {
		const wanted = readLayers();
		if (!wanted) return;
		// kinds of layer that don't exist are dropped; a year that doesn't moves to the nearest
		const known = wanted.filter((c) => !datasets.length || yearsOf(c.layer).length);
		choices = known.map((c) => ({ ...c, key: `l${++added}` }));
	}

	$effect(() => {
		if (restored) writeLayers(choices);
	});

	onMount(() => {
		addEventListener('hashchange', applyUrl); // a link pasted into the same tab
		load();
		return () => removeEventListener('hashchange', applyUrl);
	});

	async function load() {
		try {
			const response = await fetch(dataUrl('manifest.json'), { cache: 'no-cache' });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			datasets = await response.json();
			applyUrl();
			restored = true;
		} catch (e) {
			error = `Could not load the list of datasets (${e.message}).`;
		}
	}
</script>

<svelte:head><title>Canadian Census Boundary Viewer</title></svelte:head>

<main>
	<aside bind:this={panel}>
		<header>
			<h1><span class="over" use:fitAbove>Canadian Census</span> <span>Boundary</span> <span>Viewer</span></h1>
			<!-- one area split again and again, as census geography is -->
			<svg class="mark" viewBox="-1 -1 66 66" aria-hidden="true" fill="none">
				<!-- finest first, so that the top layer lies over the others, as on the map -->
				{#each [2, 1, 0] as level}
					{@const line = markLines[Math.min(level, markLines.length - 1)]}
					<path d={LEVELS[level]} stroke={line.color} stroke-width={line.width} />
				{/each}
			</svg>
		</header>
		<div class="about" class:open={aboutOpen}>
			<button type="button" class="about-toggle" bind:this={aboutToggle} onclick={() => (aboutOpen = !aboutOpen)} aria-expanded={aboutOpen}>
				<span class="title">About this project</span> <span aria-hidden="true">{aboutOpen ? '−' : '+'}</span>
			</button>
			{#if aboutOpen}
			<div transition:slide={sliding()}>
			<p>Historical census boundaries and related geographic data in Canada are held in many places. I (Jeff Allen at the School of Cities, University of Toronto) built this map to save ourselves some time sourcing them in the future, as well as be able to quickly view and compare them without loading data into GIS. Hosting freely in case others find this useful as well.</p>

			<h2>About census boundaries</h2>
			<p>For each census, Statistics Canada divides Canada into thousands of areas, ranging from provinces and territories down to single city blocks. Each area has an ID that links its boundary to census data on population, housing, income and more, and sometimes to other non-census data as well. Many of these boundaries are hierarchical, with smaller areas nesting inside larger ones.</p>
			<p>Boundaries are redrawn as places grow, municipalities merge, and definitions change, so an area with the same name or ID may not cover the same ground in another year.</p>
			<p>Read more from Statistics Canada: <a href="https://www150.statcan.gc.ca/n1/pub/92-195-x/92-195-x2021001-eng.htm" target="_blank" rel="noreferrer">Illustrated Glossary</a> · <a href="https://www12.statcan.gc.ca/census-recensement/2021/geo/ref/index-eng.cfm" target="_blank" rel="noreferrer">2021 geography reference documents</a></p>

			<h2>Data sources</h2>
			<p>Statistics Canada publishes <a href="https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/index-eng.cfm" target="_blank" rel="noreferrer">boundary files</a> for recent censuses, from 2001 to 2026. Data for earlier years are spread across places such as <a href="https://borealisdata.ca/dataverse/unicen_boundaries" target="_blank" rel="noreferrer">UNI·CEN</a>, <a href="https://geo.scholarsportal.info/" target="_blank" rel="noreferrer">Scholars GeoPortal</a>, university libraries, the <a href="https://open.canada.ca/" target="_blank" rel="noreferrer">Open Government Portal</a> and individual research projects. “About this data” under each layer gives its source and licence.</p>

			<h2>Other tools</h2>
			<p>There are lots of other tools for exploring and mapping census data, such as:</p>
			<ul>
				<li><a href="https://www12.statcan.gc.ca/census-recensement/2021/dp-pd/dv-vd/cpdv-vdpr/cpdv-vdpr-eng.cfm" target="_blank" rel="noreferrer">Census Program Data Viewer</a> (Statistics Canada)</li>
				<li><a href="https://www12.statcan.gc.ca/census-recensement/2021/geo/maps-cartes/geosearch-georecherche/index2021-eng.cfm?client=census&amp;language=EN" target="_blank" rel="noreferrer">GeoSearch</a> (Statistics Canada)</li>
				<li><a href="https://censusmapper.ca/" target="_blank" rel="noreferrer">CensusMapper</a></li>
				<li><a href="https://zacktayloruwo.github.io/canadian-census-observatory/" target="_blank" rel="noreferrer">UNI·CEN Canadian Census Observatory</a></li>
				<li><a href="https://edumaps.esri.ca/census/" target="_blank" rel="noreferrer">Canadian Neighbourhood Change Explorer</a></li>
				<li><a href="https://censusmaps.ca/" target="_blank" rel="noreferrer">Canadian Census Maps</a></li>
				<li><a href="https://lop.parl.ca/en/censusdatabyregion/interactivemap" target="_blank" rel="noreferrer">Census Data by Region</a> (Library of Parliament)</li>
			</ul>
			<p>They are limited to certain years and geographies, and are mainly for viewing census data as choropleth maps rather than focusing on the boundaries themselves.</p>
			<button type="button" class="about-close" onclick={closeAbout} aria-label="Close About this project" title="Close">
				<svg viewBox="0 0 16 10" width="18" height="11" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M1 8.5 8 1.5l7 7" /></svg>
			</button>
			</div>
			{/if}
		</div>
		{#if error}<p class="error block">{error}</p>{/if}

		{#each choices as choice, i (choice.key)}
			{@const entry = sides[i]?.entry}
			{@const point = entry?.geometry === 'point'}
			{@const state = choice.visible ? loading[choice.key] : null}
			{@const name = `layer ${i + 1}`}
			<fieldset class:off={!choice.visible}>
				<legend class="sr-only">Layer {i + 1}</legend>
				<div class="top">
					{#if entry?.tileVersion}
						{#await indexInfo(entry) then info}
							<span class="count" title="Number of units in this layer, counted by unique ID">n = {info.count.toLocaleString('en-CA')}</span>
						{:catch}<!-- no index yet -->
						{/await}
					{/if}
					{#if choices.length > 1}
						<button type="button" class="move" onclick={() => move(i, -1)} disabled={i === 0} aria-label="Move {name} up" title="Move up">
							<svg viewBox="0 0 16 10" width="16" height="10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M1 8.5 8 1.5l7 7" /></svg>
						</button>
						<button type="button" class="move" onclick={() => move(i, 1)} disabled={i === choices.length - 1} aria-label="Move {name} down" title="Move down">
							<svg viewBox="0 0 16 10" width="16" height="10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M1 1.5l7 7 7-7" /></svg>
						</button>
					{/if}
					<button type="button" class="eye" onclick={() => (choice.visible = !choice.visible)} aria-pressed={choice.visible} aria-label="Show {name}" title={choice.visible ? 'Hide layer' : 'Show layer'}>
						<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3">
							<path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12Z" />
							<circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none" />
							{#if !choice.visible}<path d="M4 20 20 4" />{/if}
						</svg>
					</button>
					<button type="button" class="remove" onclick={() => choices.splice(i, 1)} aria-label="Remove {name}" title="Remove layer"></button>
				</div>
				<select class="kind" class:long={LAYER_NAMES[choice.layer]?.length > 26} bind:value={choice.layer} aria-label="Type of {name}">
					{#each layers as id}<option value={id}>{LAYER_NAMES[id] ?? id}</option>{/each}
				</select>
				{#if GLOSSARY[choice.layer]}
					{@const term = GLOSSARY[choice.layer]}
					{#key choice.layer}
						<details>
							<summary>{term.question}</summary>
							{#each term.text as paragraph}<p>{paragraph}</p>{/each}
							<p>
								Read more:
								{#each term.sources as [title, url], n}{n ? ' · ' : ''}<a href={url} target="_blank" rel="noreferrer">{title}</a>{/each}
							</p>
						</details>
					{/key}
				{/if}
				<div class="row">
					<select class="year" bind:value={choice.year} aria-label="Year of {name}">
						{#each yearsOf(choice.layer) as d (d.id)}<option value={d.year}>{d.year}</option>{/each}
					</select>
					<label class="width">
						<span>{point ? 'Point size' : 'Line width'} <span>{choice.width} px</span></span>
						<input type="range" min="0.25" max="10" step="0.25" bind:value={choice.width} aria-label="{point ? 'Point size' : 'Line width'} of {name}" />
					</label>
					<ColorWheel bind:value={choice.color} label="Colour of {name}" />
				</div>
				{#if entry && caveat(entry)}
					<div class="label estimate">{caveat(entry)}</div>
				{/if}
				{#if state}
					<div class="loading" aria-live="polite">
						<span class="label" class:error={state.failed}>{state.text}</span>
						{#if !state.failed}<div class="bar" role="progressbar" aria-label="Loading {name}"></div>{/if}
					</div>
				{/if}
				{#if entry?.tileVersion}
					<IdSearch {entry} label="Find a unit by ID in {name}" onfound={(unit) => showUnit(choice, entry, unit)} />
				{/if}
				{#if entry}
					{@const from = credit(entry)}
					{@const about = description(entry)}
					<details>
						<summary>About this data</summary>
						<p>
							{about}
							Source: {#if from.url}<a href={from.url} target="_blank" rel="noreferrer">{from.name}</a>{:else}{from.name}{/if}.
							Licence: {from.licence}.
						</p>
						{#if references(entry).length}
							<p>
								Read more:
								{#each references(entry) as [title, url], n}{n ? ' · ' : ''}<a href={url} target="_blank" rel="noreferrer">{title}</a>{/each}
							</p>
						{/if}
					</details>
				{/if}
			</fieldset>
		{/each}

		<button type="button" class="add" onclick={addLayer} disabled={!datasets.length}>
			<span>Add layer</span><span aria-hidden="true">+</span>
		</button>
		<a class="full-logo" href="https://schoolofcities.utoronto.ca/" target="_blank" rel="noreferrer">
			<img src="{base}/sofc-uoft-logo-black.svg" alt="School of Cities, University of Toronto" />
		</a>
	</aside>
	<section><Map {sides} {found} bind:loading /></section>
</main>

<style>
	/* after Canadian modernist print: one red, near-black, off-white, hairlines, square corners */
	:global(:root) {
		--red: #e5342a;
		--red-text: #c4261d; /* darker, for small type */
		--ink: #1f1f1f;
		--paper: #fafafa;
		--grey: #626262;
		--rule: #ced4d4;
		--mid: #9a9e9e;
		--sans: 'Helvetica Neue', Helvetica, 'Nimbus Sans', Arial, sans-serif;
	}
	:global(body) { margin: 0; font: 300 14px/1.45 var(--sans); color: var(--ink); background: var(--paper); }
	main { display: flex; height: 100vh; }
	aside { position: relative; width: 340px; flex: none; overflow-y: auto; box-sizing: border-box; border-right: 2px solid var(--ink); }
	section { flex: 1; min-width: 0; }

	header { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; background: #fff; color: var(--ink); border-bottom: 1px solid var(--ink); padding: 24px; }
	.mark { flex: none; width: 64px; height: 64px; margin-bottom: 2px; overflow: visible; }
	.mark path { transition: stroke 0.2s; vector-effect: non-scaling-stroke; } /* widths in screen pixels, as on the map */
	.full-logo img { display: block; width: 220px; max-width: 100%; }
	.full-logo { display: block; margin-top: 4px; border-top: 3px solid var(--ink); padding: 22px 24px 26px; }
	h1 { margin: 0; font-size: 36px; font-weight: 700; line-height: 0.96; letter-spacing: -0.035em; }
	h1 .over { margin-bottom: 7px; font-size: 18px; font-weight: 300; letter-spacing: 0; }
	h1 span { display: block; width: max-content; white-space: nowrap; }

	fieldset { border: 0; border-bottom: 2px solid var(--ink); margin: 0; padding: 14px 24px 18px; min-width: 0; }
	/* a hidden layer fades as a whole, except the buttons that bring it back or move it */
	fieldset.off > :global(:not(.top, .row)), fieldset.off .count, fieldset.off .year, fieldset.off .width,
	fieldset.off .row :global(.swatch) { opacity: 0.35; }
	.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	.top { display: flex; align-items: center; justify-content: flex-end; gap: 14px; margin-bottom: 4px; }
	.label { font-size: 12px; font-weight: 400; color: var(--red-text); }

	.count { margin-right: auto; font-size: 11px; color: #808686; font-variant-numeric: tabular-nums; } /* mid grey */
	.move { display: flex; align-items: center; height: 22px; padding: 0 2px; margin-right: -6px; border: 0; background: none; color: var(--ink); cursor: pointer; }
	.move:nth-of-type(2) { margin-right: 0; }
	.move:hover:enabled { color: var(--red); }
	.move:disabled { color: var(--rule); cursor: default; }
	.eye { display: flex; padding: 0; border: 0; background: none; color: var(--ink); cursor: pointer; }
	.eye[aria-pressed='false'] { color: #8f9696; }
	.eye:hover { color: var(--red); }
	.remove { position: relative; width: 22px; height: 22px; padding: 0; border: 0; background: none; cursor: pointer; }
	.remove::before, .remove::after { content: ''; position: absolute; left: 1px; right: 1px; top: 50%; height: 1px; background: var(--ink); transform: rotate(45deg); }
	.remove::after { transform: rotate(-45deg); }
	.remove:hover::before, .remove:hover::after { background: var(--red); height: 2px; }

	select {
		appearance: none; border: 0; border-bottom: 1px solid var(--ink); border-radius: 0; cursor: pointer;
		font-family: var(--sans); color: var(--ink); text-overflow: ellipsis;
		background: transparent url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%231f1f1f'/%3E%3C/svg%3E") no-repeat right 2px center;
	}
	option { font-size: 14px; background: var(--paper); }
	.kind { width: 100%; font-size: 19px; font-weight: 700; padding: 2px 20px 5px 0; }
	.kind.long { font-size: 16px; }
	details { margin-top: 8px; font-size: 11px; line-height: 1.45; color: var(--grey); }
	summary { display: flex; align-items: center; gap: 6px; list-style: none; width: fit-content; cursor: pointer; color: #333; font-weight: 400; } /* 80% black */
	summary::-webkit-details-marker { display: none; }
	summary::after { content: '+'; font-size: 13px; line-height: 1; }
	details[open] summary::after { content: '−'; }
	details p { margin: 6px 0 0; }
	.about { border-bottom: 2px solid var(--ink); font-size: 12px; background: #ececec; transition: background-color 0.35s; }
	.about.open { background: #fff; }
	/* the whole bar is the button */
	.about button { display: flex; align-items: center; width: 100%; border: 0; background: none; color: var(--ink); cursor: pointer; }
	.about-toggle { gap: 6px; padding: 9px 24px; font: 400 14px var(--sans); }
	.about.open .title { text-decoration: underline; text-underline-offset: 4px; }
	.about-toggle:hover { background: #fff !important; }
	.about-close { justify-content: center; margin-top: 12px; padding: 10px 24px; }
	.about-close:hover { background: #ececec !important; }
	.about button:focus-visible { outline: 2px solid var(--ink); outline-offset: -4px; }
	.about p { margin: 8px 24px 0; }
	.about ul { margin: 6px 24px 0; padding-left: 14px; }
	.about li { margin-top: 3px; }
	.about h2 { margin: 16px 24px 0; font-size: 12px; font-weight: 700; }
	.about h2 + p { margin-top: 3px; }
	.estimate { margin-top: 6px; font-size: 11px; font-style: italic; color: var(--ink); }
	.row { display: flex; align-items: flex-end; gap: 14px; margin-top: 10px; }
	.year { flex: none; font-size: 32px; font-weight: 300; line-height: 1.1; padding: 0 22px 2px 0; border-bottom-color: var(--rule); font-variant-numeric: tabular-nums; }
	.width { flex: 1; display: flex; flex-direction: column; min-width: 0; font-size: 11px; color: var(--ink); }
	.width > span { display: flex; justify-content: space-between; gap: 6px; white-space: nowrap; font-variant-numeric: tabular-nums; }
	.width input[type='range'] { appearance: none; width: 100%; height: 18px; margin: 3px 0 0; background: linear-gradient(var(--ink), var(--ink)) center / 100% 1px no-repeat; cursor: pointer; }
	.width input[type='range']::-webkit-slider-thumb { appearance: none; width: 9px; height: 17px; background: var(--ink); }
	.width input[type='range']::-moz-range-thumb { width: 9px; height: 17px; border: 0; border-radius: 0; background: var(--ink); }
	.width input[type='range']:hover::-webkit-slider-thumb { background: var(--red); }

	.loading { margin-top: 10px; }
	.bar { height: 2px; margin-top: 4px; background: linear-gradient(var(--red), var(--red)) no-repeat var(--rule); background-size: 35% 100%; animation: slide 1.1s ease-in-out infinite alternate; }
	@keyframes slide { from { background-position: 0 0; } to { background-position: 100% 0; } }

	a { color: inherit; text-underline-offset: 3px; } /* links take the colour of their text */
	a:hover { color: var(--red-text); }

	.add { display: flex; justify-content: space-between; align-items: center; width: 100%; padding: 14px 24px; border: 0; border-bottom: 1px solid var(--ink); background: #fff; color: var(--ink); font: 300 19px var(--sans); cursor: pointer; }
	.add span:last-child { font-size: 30px; line-height: 1; }
	.add:hover:enabled { background: var(--ink); color: #fff; }
	.add:focus-visible { outline: 2px solid var(--ink); outline-offset: -4px; } /* not the browser's blue */
	.add:disabled { opacity: 0.4; cursor: default; }
	.error { color: var(--red-text); }
	.block { margin: 0; padding: 14px 24px; }
	:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }

	@media (max-width: 700px) {
		main { flex-direction: column-reverse; }
		aside { width: 100%; height: 45vh; border-right: 0; border-top: 2px solid var(--ink); }
		section { min-height: 55vh; }
		header { padding: 12px 24px; align-items: center; }
		.mark { width: 32px; height: 32px; margin-bottom: 0; }
		.mark path { vector-effect: none; } /* half-size mark, so half-width lines */
		h1 { font-size: 21.3px; }
		h1 span:not(.over) { display: inline-block; } /* "Boundary Viewer" on one line */
		h1 .over { margin-bottom: 2px; font-size: 13px; }
	}
</style>
