<script module>
	import maplibregl from 'maplibre-gl';
	import { Protocol } from 'pmtiles';

	maplibregl.addProtocol('pmtiles', new Protocol().tile);
</script>

<script>
	import 'maplibre-gl/dist/maplibre-gl.css';
	import { onMount, untrack } from 'svelte';
	import { tileUrl } from '$lib/dataUrl.js';
	import { ZOOM_RANGE, canadaView, LABELS_ANCHOR, baseStyle, addBasemapLayers } from '$lib/basemap.js';
	import { RecentreControl } from '$lib/recentreControl.js';
	import { LabelsControl } from '$lib/labelsControl.js';
	import Search from '$lib/Search.svelte';
	import { LAYER_NAMES } from '$lib/sources.js';

	/**
	 * sides: the layers to draw, top first: [{ key, entry, visible, color, width }]
	 * found: a unit searched for by ID: { key, entryId, id, bounds, n }
	 * loading: per side, null when done, else { text, failed }
	 */
	let { sides, found = null, loading = $bindable({}) } = $props();

	let container;
	let map;
	let ready = $state(false);
	let openPopup = null;
	let hoverPopup;
	let hoverPoint = null;
	let hoverFrame = 0;
	let described = ''; // what the hover description currently says
	const hovered = {}; // side key -> ID of the unit filled under the pointer
	const shown = {}; // side key -> dataset on the map
	const pending = new Set(); // sides whose tiles are still arriving

	const SOURCE_LAYER = 'boundaries'; // set by data/scripts/tile.py
	const NOTHING = ['==', ['get', 'geosid'], ''];
	// feature state changes repaint only; changing a filter would rebuild every tile of the layer
	const WHEN_HOVERED = ['case', ['boolean', ['feature-state', 'hover'], false], 0.15, 0];
	const layerIds = (key) => [`selected-${key}`, `hit-${key}`, `line-${key}`];

	function removeSide(key) {
		pending.delete(key); // first: removing a source fires events that would look it up
		for (const id of layerIds(key)) if (map.getLayer(id)) map.removeLayer(id);
		if (map.getSource(key)) map.removeSource(key);
		delete shown[key];
		delete hovered[key];
	}

	function addSide({ key, entry, color, width }) {
		openPopup?.remove(); // the selection belongs to the old year
		removeSide(key);
		shown[key] = entry;
		pending.add(key);
		loading[key] = { text: `Loading ${entry.year}…` };
		map.addSource(key, {
			type: 'vector',
			url: `pmtiles://${tileUrl(entry.tiles)}?v=${entry.tileVersion}`,
			promoteId: { [SOURCE_LAYER]: 'geosid' } // so a unit can be marked as hovered
		});
		const common = { source: key, 'source-layer': SOURCE_LAYER };
		const [selected, hit, line] = layerIds(key);
		if (entry.geometry === 'point') {
			map.addLayer({ ...common, id: selected, type: 'circle', filter: NOTHING, paint: { 'circle-color': color, 'circle-opacity': 0.35, 'circle-radius': pointRadius(width, 6) } });
			map.addLayer({ ...common, id: hit, type: 'circle', paint: { 'circle-color': color, 'circle-opacity': WHEN_HOVERED, 'circle-radius': 7 } });
			map.addLayer({ ...common, id: line, type: 'circle', paint: { 'circle-color': color, 'circle-radius': pointRadius(width) } });
			return restack();
		}
		// the clicked unit, filled; translucent so that where two years overlap the colours mix
		map.addLayer({ ...common, id: selected, type: 'fill', filter: NOTHING, paint: { 'fill-color': color, 'fill-opacity': 0.35 } });
		// catches the pointer, and fills the unit under it faintly
		map.addLayer({ ...common, id: hit, type: 'fill', paint: { 'fill-color': color, 'fill-opacity': WHEN_HOVERED } });
		map.addLayer({
			...common, id: line, type: 'line',
			layout: { 'line-join': 'round' },
			paint: { 'line-color': color, 'line-width': width }
		});
		restack();
	}

	/** The width control sets point size too; points shrink when zoomed out so they don't merge. */
	function pointRadius(width, extra = 0) {
		const at = (zoom, scale) => [zoom, width * scale + extra];
		return ['interpolate', ['linear'], ['zoom'], ...at(3, 0.25), ...at(8, 0.6), ...at(12, 1.2)];
	}

	// All below the labels: every selection and hover fill under every line; within each of
	// those, the first layer in the list is on top, whichever order they were (re)added in.
	function restack() {
		// moved one by one to just under the labels, so the last moved ends up highest
		const present = sides.filter((s) => map.getLayer(`line-${s.key}`)).reverse().map((s) => layerIds(s.key));
		for (const id of [...present.flatMap((ids) => ids.slice(0, 2)), ...present.flatMap((ids) => ids.slice(2))]) {
			if (map.getLayer(id)) map.moveLayer(id, LABELS_ANCHOR);
		}
	}

	let order = ''; // the panel's order of layers, to restack the map when it changes
	function render(list) {
		const gone = Object.keys(shown).filter((key) => !list.some((s) => s.key === key));
		if (gone.length) {
			openPopup?.remove(); // it may describe a removed layer
			endHover();
			for (const key of gone) {
				removeSide(key);
				delete loading[key];
			}
		}
		for (const side of list) {
			const { key, entry, visible, color, width } = side;
			if (!entry) removeSide(key); // never leave the previous layer under a new label
			if (visible && entry && (shown[key]?.id !== entry.id)) {
				if (entry.tileVersion) addSide(side);
				else {
					removeSide(key);
					loading[key] = { text: `No tiles for ${entry.year} yet`, failed: true };
				}
			}
			if (!map.getSource(key)) continue;
			const [selected, hit, line] = layerIds(key);
			if (shown[key].geometry === 'point') {
				map.setPaintProperty(selected, 'circle-color', color);
				map.setPaintProperty(selected, 'circle-radius', pointRadius(width, 6));
				map.setPaintProperty(hit, 'circle-color', color);
				map.setPaintProperty(line, 'circle-color', color);
				map.setPaintProperty(line, 'circle-radius', pointRadius(width));
			} else {
				map.setPaintProperty(selected, 'fill-color', color);
				map.setPaintProperty(hit, 'fill-color', color);
				map.setPaintProperty(line, 'line-color', color);
				map.setPaintProperty(line, 'line-width', width);
			}
			// a hidden side that is out of date is dropped, so it can't reappear under a new label
			if (!visible && shown[key]?.id !== entry?.id) removeSide(key);
			else for (const id of layerIds(key).filter((id) => map.getLayer(id))) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
		}
		const keys = list.map((s) => s.key).join();
		if (keys !== order) {
			order = keys;
			restack();
		}
	}

	$effect(() => {
		const list = sides.map((s) => ({ ...s })); // read every field so changes re-run this
		if (ready) untrack(() => {
			render(list);
			openPopup?.getElement().querySelectorAll('.swatch').forEach(styleSwatch);
		});
	});

	function loaded(key) {
		if (pending.delete(key)) loading[key] = null;
	}

	function clearSelection() {
		for (const { key } of sides) if (map.getLayer(`selected-${key}`)) map.setFilter(`selected-${key}`, NOTHING);
	}

	/** The unit under a screen point in each visible year. */
	function unitsAt(point) {
		const found = [];
		for (const { key, visible } of sides) {
			if (!visible || !shown[key] || !map.getLayer(`hit-${key}`)) continue;
			const feature = map.queryRenderedFeatures(point, { layers: [`hit-${key}`] })[0];
			if (feature) found.push({ key, year: shown[key].year, layer: shown[key].layer, p: feature.properties });
		}
		return found;
	}

	/** Draw a popup's line sample the way that year's boundary is drawn on the map. */
	function styleSwatch(swatch) {
		const side = sides.find((s) => s.key === swatch.dataset.side);
		const point = shown[side.key]?.geometry === 'point';
		swatch.classList.toggle('dot', point);
		swatch.style.background = side.color;
		swatch.style.height = point ? '10px' : `${side.width}px`;
	}

	/** A unit's name, if it has one: not a label made from its codes, a placeholder or a number. */
	function nameOf({ geoname }) {
		const name = String(geoname ?? '').trim().replace(/\s+/g, ' ');
		const generated = /^(DA \d|EA \d|Block \d|Block point|Block face in EA|Estimated EA in census tract)/;
		return /\p{L}/u.test(name) && name !== 'NO DATA' && !generated.test(name) ? name : '';
	}

	function describe(units) {
		const box = document.createElement('div');
		for (const { key, year, layer, p } of units) {
			const unit = box.appendChild(document.createElement('div'));
			unit.className = 'unit';
			const swatch = unit.appendChild(document.createElement('span'));
			swatch.className = 'swatch';
			swatch.dataset.side = key;
			styleSwatch(swatch);
			const text = unit.appendChild(document.createElement('div'));
			text.appendChild(document.createElement('div')).textContent = `${year} · ${LAYER_NAMES[layer] ?? layer}`;
			const name = nameOf(p);
			// the 1961 file has no codes: its identifier is just the name with a province suffix
			if (!(name && String(p.geosid).startsWith(`${name}_`))) text.appendChild(document.createElement('strong')).textContent = `ID ${p.geosid}`;
			if (name) text.appendChild(document.createElement('div')).className = 'name';
			if (name) text.lastChild.textContent = name;
			const details = [
				p.ea ? `enumeration area ${p.ea}` : null,
				p.areakm_net ? `${p.areakm_net.toLocaleString(undefined, { maximumFractionDigits: p.areakm_net < 10 ? 2 : 0 })} km²` : null,
				p.source ? `source ${p.source}` : null
			].filter(Boolean).join(' · ');
			if (details) text.appendChild(document.createElement('div')).textContent = details;
		}
		return box;
	}

	// Hover: a passing description that follows the pointer. It stays out of the way
	// while a clicked popup is open.
	function hover(event) {
		hoverPoint = event;
		hoverFrame ||= requestAnimationFrame(() => {
			hoverFrame = 0;
			const units = hoverPoint && !map.isMoving() ? unitsAt(hoverPoint.point) : [];
			map.getCanvas().style.cursor = units.length ? 'pointer' : '';
			fillHovered(units);
			if (!units.length || openPopup) return hoverPopup.remove();
			hoverPopup.setLngLat(hoverPoint.lngLat);
			const shownNow = units.map((u) => `${u.key} ${shown[u.key].id} ${u.p.geosid}`).join();
			if (shownNow !== described || !hoverPopup.isOpen()) hoverPopup.setDOMContent(describe(units));
			described = shownNow;
			if (!hoverPopup.isOpen()) hoverPopup.addTo(map);
		});
	}

	/** Fill the unit under the pointer in each layer, and clear any filled before. */
	function fillHovered(units) {
		for (const { key } of sides) {
			const id = units.find((u) => u.key === key)?.p.geosid;
			if (hovered[key] === id || !map.getSource(key)) continue;
			const source = { source: key, sourceLayer: SOURCE_LAYER };
			if (hovered[key] !== undefined) map.removeFeatureState({ ...source, id: hovered[key] }, 'hover');
			if (id !== undefined) map.setFeatureState({ ...source, id }, { hover: true });
			hovered[key] = id;
		}
	}

	function endHover() {
		fillHovered([]);
		hoverPoint = null;
		hoverPopup?.remove();
	}

	// Click: fill the unit under the pointer in each visible year, and pin its description.
	function select(event) {
		openPopup?.remove();
		endHover();
		const units = unitsAt(event.point);
		if (!units.length) return;
		for (const { key, p } of units) {
			// filtering by ID fills the whole unit, not just the tile piece that was clicked
			map.setFilter(`selected-${key}`, ['==', ['get', 'geosid'], p.geosid]);
		}
		pin(units, event.lngLat);
	}

	/** A description that stays until closed. */
	function pin(units, lngLat) {
		// closeOnClick is off because select() replaces the popup itself
		openPopup = new maplibregl.Popup({ closeOnClick: false, maxWidth: '340px' }).setLngLat(lngLat).setDOMContent(describe(units));
		openPopup.on('close', () => {
			openPopup = null;
			clearSelection();
		});
		openPopup.addTo(map);
	}

	// Search by ID: go to the unit, fill it, and describe it once its tiles are in.
	function goToUnit({ key, entryId, id, bounds, n }) {
		if (shown[key]?.id !== entryId) return;
		openPopup?.remove();
		endHover();
		const filter = ['==', ['get', 'geosid'], id];
		map.setFilter(`selected-${key}`, filter);
		map.fitBounds(bounds, { padding: 80, maxZoom: 15, essential: true });
		map.once('idle', () => {
			if (found?.n !== n || shown[key]?.id !== entryId || openPopup) return;
			const feature = map.querySourceFeatures(key, { sourceLayer: SOURCE_LAYER, filter })[0];
			const [[west, south], [east, north]] = bounds;
			pin([{ key, year: shown[key].year, layer: shown[key].layer, p: feature?.properties ?? { geosid: id } }], [(west + east) / 2, (south + north) / 2]);
		});
	}

	$effect(() => {
		const wanted = found; // after the effect above, so a layer just switched on is there
		if (ready && wanted) untrack(() => goToUnit(wanted));
	});

	onMount(() => {
		// census sources are credited in each layer's "About this data"; the map credits the basemap
		map = new maplibregl.Map({ container, style: baseStyle(), hash: 'map', // #map=zoom/lat/lng, beside the layers (shareState.js)
			 attributionControl: { compact: false }, ...canadaView(container.clientWidth, container.clientHeight), ...ZOOM_RANGE });
		map.addControl(new maplibregl.NavigationControl(), 'top-left');
		map.addControl(new RecentreControl(() => canadaView(container.clientWidth, container.clientHeight)), 'top-left');
		map.addControl(new LabelsControl(), 'top-left');
		map.addControl(new maplibregl.ScaleControl(), 'bottom-left');
		map.on('load', () => {
			addBasemapLayers(map);
			ready = true;
		});
		map.on('sourcedata', (e) => {
			if (pending.has(e.sourceId) && map.isSourceLoaded(e.sourceId)) loaded(e.sourceId);
		});
		map.on('idle', () => [...pending].forEach(loaded));
		map.on('error', (e) => {
			console.error(e.error);
			if (!shown[e.sourceId]) return;
			pending.delete(e.sourceId);
			loading[e.sourceId] = { text: `Could not load ${shown[e.sourceId].year}`, failed: true };
		});
		hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, maxWidth: '340px', className: 'hover-popup' });
		map.on('mousemove', hover);
		map.on('mouseout', endHover);
		map.on('movestart', endHover);
		map.on('click', select);
		return () => {
			cancelAnimationFrame(hoverFrame);
			map.remove();
		};
	});
</script>

<div class="wrap">
	<div class="map" bind:this={container}></div>
	<Search onpick={(bounds) => map.fitBounds(bounds, { padding: 40, essential: true })} />
</div>

<style>
	.wrap { position: relative; width: 100%; height: 100%; }
	.map { width: 100%; height: 100%; }
	.map :global(.labels-button) { font: 400 13px var(--sans); }
	.map :global(.labels-button[aria-pressed='false']) { color: #aeb6b6; text-decoration: line-through; }
	.map :global(.recentre-button) { display: flex; align-items: center; justify-content: center; }
	.map :global(.maplibregl-popup-content) { max-height: 45vh; overflow-y: auto; padding: 8px 18px 14px; border-radius: 0; background: var(--paper); color: var(--ink); font: 300 13px/1.45 var(--sans); box-shadow: 0 4px 24px #0002; border: 1px solid var(--ink); }
	.map :global(.maplibregl-popup-close-button) { font-size: 18px; padding: 0 6px; border-radius: 0; }
	/* the pointer is black, like the border; corner and side anchors included */
	.map :global([class*='maplibregl-popup-anchor-bottom'] .maplibregl-popup-tip) { border-top-color: var(--ink); }
	.map :global([class*='maplibregl-popup-anchor-top'] .maplibregl-popup-tip) { border-bottom-color: var(--ink); }
	.map :global(.maplibregl-popup-anchor-left .maplibregl-popup-tip) { border-right-color: var(--ink); }
	.map :global(.maplibregl-popup-anchor-right .maplibregl-popup-tip) { border-left-color: var(--ink); }
	.map :global(.maplibregl-popup-content .unit) { display: flex; gap: 12px; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--rule); }
	.map :global(.maplibregl-popup-content .unit:first-child) { border-top: 0; }
	.map :global(.maplibregl-popup-content .swatch) { flex: none; width: 22px; margin-top: 9px; transform: translateY(-50%); }
	.map :global(.maplibregl-popup-content .swatch.dot) { width: 10px; margin: 9px 6px 0; border-radius: 50%; }
	.map :global(.maplibregl-popup-content strong) { display: block; font-size: 15px; font-weight: 400; font-variant-numeric: tabular-nums; }
	.map :global(.maplibregl-popup-content .name) { font-size: 14px; }
	.map :global(.hover-popup) { pointer-events: none; }
	.map :global(.maplibregl-ctrl-group), .map :global(.maplibregl-ctrl-group button) { border-radius: 0; }
	.map :global(.maplibregl-ctrl-group) { background: var(--paper); box-shadow: 0 0 0 1px var(--rule); }
	.map :global(.maplibregl-ctrl-scale) { border-color: var(--ink); background: transparent; font-family: var(--sans); }
	.map :global(.maplibregl-ctrl-attrib), .map :global(.maplibregl-ctrl-attrib a) { color: var(--grey); font-family: var(--sans); font-size: 10px; }
</style>
