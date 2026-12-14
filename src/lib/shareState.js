// The layers on show, kept in the URL beside the map position so that a link reproduces them:
//
//   #map=9/43.7/-79.4&layers=2021_cd~eb223d~1.5,1951_cd~4dd6c5~5.25~hidden
//
// Layers are in panel order (top first): dataset ID, colour, line width or point size, and
// "hidden" if switched off. MapLibre looks after the "map" part (Map.svelte).

const PARAM = 'layers=';

/** The layers named in the URL, or null if it names none (an empty list is a real answer). */
export function readLayers() {
	const part = location.hash.slice(1).split('&').find((p) => p.startsWith(PARAM));
	if (part === undefined) return null;
	const layers = [];
	for (const item of part.slice(PARAM.length).split(',').filter(Boolean)) {
		const [id, color, width, flag] = item.split('~');
		const found = /^(\d{4})_([a-z]+)$/.exec(id);
		if (!found) continue;
		layers.push({
			layer: found[2],
			year: Number(found[1]),
			visible: flag !== 'hidden',
			color: /^[0-9a-f]{6}$/i.test(color) ? `#${color.toLowerCase()}` : '#1a1a19',
			width: Math.min(Math.max(Number(width) || 1.5, 0.25), 10)
		});
	}
	return layers;
}

export function writeLayers(choices) {
	const text = choices
		.map((c) => [`${c.year}_${c.layer}`, c.color.slice(1), c.width, ...(c.visible ? [] : ['hidden'])].join('~'))
		.join(',');
	const others = location.hash.slice(1).split('&').filter((p) => p.includes('=') && !p.startsWith(PARAM));
	const hash = `#${[...others, PARAM + text].join('&')}`;
	if (hash !== location.hash) history.replaceState(history.state, '', hash);
}
