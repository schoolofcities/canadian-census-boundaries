// Canada-wide basemap: OpenStreetMap shortbread vector tiles plus a few small local GeoJSON files.
import { base } from '$app/paths';

const WATER = '#e8e8e6';
const GREY = '#c4c4c0';

// Data layers are inserted below this layer, so labels stay on top.
export const LABELS_ANCHOR = 'city_names_big';

// Globe when zoomed out, flat mercator at regional and urban scales, morphing between
// these two zooms. Declared in the style rather than switched with setProjection(),
// which throws away and rebuilds every loaded tile each time the threshold is crossed.
const GLOBE_TO_FLAT = [6, 7];

export const ZOOM_RANGE = { minZoom: 0, maxZoom: 15 };

// points around the edge of Canada, [longitude, latitude]
const EXTREMES = [
	[-141, 69.6], [-141, 60.3], [-133, 54], [-125, 48.4], [-95, 49], [-82.5, 41.7], [-66, 43.4],
	[-52.6, 47.5], [-55.7, 52.5], [-61.5, 66.6], [-61, 82], [-70, 83.1], [-95, 80], [-125, 75]
];
const MIDDLE = -96; // longitude at the centre of the view
const MARGIN = 16; // pixels left clear around the country

/**
 * The starting view: the centre and zoom at which Canada just fits a map of this size.
 * map.fitBounds() isn't used because on the globe it centres much too far north.
 */
export function canadaView(width, height) {
	const rad = Math.PI / 180;
	let lat = 62 * rad;
	let x, y;
	// seen on a globe of radius 1; move the centre until Canada is vertically centred
	for (let i = 0; i < 8; i++) {
		x = EXTREMES.map(([lng, p]) => Math.cos(p * rad) * Math.sin((lng - MIDDLE) * rad));
		y = EXTREMES.map(([lng, p]) => Math.cos(lat) * Math.sin(p * rad) - Math.sin(lat) * Math.cos(p * rad) * Math.cos((lng - MIDDLE) * rad));
		lat += (Math.max(...y) + Math.min(...y)) / 2;
	}
	const fit = (space, values) => (space - 2 * MARGIN) / (Math.max(...values) - Math.min(...values));
	const radius = Math.max(Math.min(fit(width, x), fit(height, y)), 50);
	// MapLibre's globe has a radius of 512 * 2^zoom / (2π cos latitude) pixels
	return { center: [MIDDLE, lat / rad], zoom: Math.log2((radius * 2 * Math.PI * Math.cos(lat)) / 512) };
}

export function baseStyle() {
	return {
		version: 8,
		projection: {
			type: ['interpolate', ['linear'], ['zoom'], GLOBE_TO_FLAT[0], 'vertical-perspective', GLOBE_TO_FLAT[1], 'mercator']
		},
		glyphs: 'https://schoolofcities.github.io/fonts/fonts/{fontstack}/{range}.pbf',
		sources: {
			osm: {
				type: 'vector',
				tiles: ['https://vector.openstreetmap.org/shortbread_v1/{z}/{x}/{y}.mvt'],
				maxzoom: 14,
				attribution: 'Basemap data: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
			}
		},
		layers: [
			{ id: 'background', type: 'background', paint: { 'background-color': '#fbfbfb' } },
			{ id: 'ocean', type: 'fill', source: 'osm', 'source-layer': 'ocean', paint: { 'fill-color': WATER } }
		]
	};
}

const text = (size) => ({
	'text-field': ['get', 'name'],
	'text-font': ['Open Sans Regular'],
	'text-size': ['interpolate', ['linear'], ['zoom'], 4, size[0], 10, size[1]]
});

const paint = { 'text-color': '#4d4d4d', 'text-halo-color': '#fff', 'text-halo-width': 1.5 };

// Subtle roads: [id, OSM kinds, first zoom shown, colour, width at zoom 6, width at zoom 14]
const ROADS = [
	['roads_minor', ['unclassified', 'residential', 'living_street', 'service'], 12, '#ededeb', 0.3, 1.5],
	['roads_medium', ['secondary', 'tertiary'], 9, '#e8e8e5', 0.4, 2.5],
	['roads_major', ['motorway', 'trunk', 'primary'], 5, '#e0e0dc', 0.5, 3.5]
];

const roadLayers = ROADS.map(([id, kinds, minzoom, color, thin, thick]) => ({
	id, type: 'line', source: 'osm', 'source-layer': 'streets', minzoom,
	filter: ['in', ['get', 'kind'], ['literal', kinds]],
	layout: { 'line-cap': 'round', 'line-join': 'round' },
	paint: { 'line-color': color, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, thin, 14, thick] }
}));

// Heavy rail, metro and light rail, drawn as one thin line crossed by short "ties".
// Yard and siding tracks are left out, and so are streetcar tracks.
const RAIL = '#c2c2bd';
const RAIL_FILTER = ['all',
	['in', ['get', 'kind'], ['literal', ['rail', 'narrow_gauge', 'light_rail', 'subway', 'monorail']]],
	['!', ['in', ['get', 'service'], ['literal', ['yard', 'siding', 'spur', 'crossover']]]]
];

const railLayers = [
	{
		id: 'rail', type: 'line', source: 'osm', 'source-layer': 'streets', minzoom: 7, filter: RAIL_FILTER,
		paint: { 'line-color': RAIL, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.5, 14, 1.2] }
	},
	{
		// a wide line dashed very short reads as ties across the track
		id: 'rail_ties', type: 'line', source: 'osm', 'source-layer': 'streets', minzoom: 10, filter: RAIL_FILTER,
		paint: { 'line-color': RAIL, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 14, 6], 'line-dasharray': [0.18, 1.4] }
	}
];

const STREET_NAME_PAINT = { 'text-color': '#74746f', 'text-halo-color': '#fff', 'text-halo-width': 1.4 };

// street names: [id, OSM kinds, first zoom shown]
const STREET_NAMES = [
	['street_names_minor', ['unclassified', 'residential', 'living_street', 'pedestrian'], 13.5],
	['street_names_medium', ['secondary', 'tertiary'], 12.5],
	['street_names_major', ['motorway', 'trunk', 'primary'], 11]
];

const streetNameLayers = STREET_NAMES.map(([id, kinds, minzoom]) => ({
	id, type: 'symbol', source: 'osm', 'source-layer': 'street_labels', minzoom,
	filter: ['in', ['get', 'kind'], ['literal', kinds]],
	layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Open Sans Regular'], 'text-size': 10.5 },
	paint: STREET_NAME_PAINT
}));

// rail, metro and some light rail stations (streetcar and tram stops are left out)
const STATIONS = { source: 'osm', 'source-layer': 'public_transport', minzoom: 11, filter: ['in', ['get', 'kind'], ['literal', ['station', 'halt']]] };

const stationLayers = [
	{ ...STATIONS, id: 'station_dots', type: 'circle', paint: { 'circle-radius': 2.5, 'circle-color': '#fff', 'circle-stroke-color': '#8c8c86', 'circle-stroke-width': 1 } },
	{
		...STATIONS, id: 'station_names', type: 'symbol',
		layout: { 'text-field': ['get', 'name'], 'text-font': ['Open Sans Regular'], 'text-size': 10.5, 'text-anchor': 'top', 'text-offset': [0, 0.5] },
		paint: STREET_NAME_PAINT
	}
];

// Graticules, for the globe only: every 10 degrees when far out, every 5 closer in.
const GRATICULE_FIVE_FROM = 3; // zoom

function graticules() {
	const range = (from, to, by) => Array.from({ length: (to - from) / by + 1 }, (_, i) => from + i * by);
	// many vertices, so that the lines follow the curve of the globe
	const line = (value, coordinates) => ({ type: 'Feature', properties: { ten: value % 10 === 0 }, geometry: { type: 'LineString', coordinates } });
	return {
		type: 'FeatureCollection',
		features: [
			...range(-180, 175, 5).map((lng) => line(lng, range(-80, 80, 2.5).map((lat) => [lng, lat]))),
			...range(-80, 80, 5).map((lat) => line(lat, range(-180, 180, 2.5).map((lng) => [lng, lat])))
		]
	};
}

const graticule = (id, ten, minzoom) => ({
	id, type: 'line', source: 'graticules', minzoom,
	maxzoom: GLOBE_TO_FLAT[0], // gone as soon as the globe starts to flatten
	filter: ['==', ['get', 'ten'], ten],
	paint: { 'line-color': '#d6d6d2', 'line-width': 0.7 }
});

export function addBasemapLayers(map) {
	map.addSource('graticules', { type: 'geojson', data: graticules() });
	for (const [id, file] of [
		['ne_lakes', 'ne_50m_lakes'],
		['province_points', 'province-points'],
		['city_names', 'populated-places-canada']
	]) {
		map.addSource(id, { type: 'geojson', data: `${base}/geo/${file}.geojson` });
	}

	const layers = [
		{ id: 'land', type: 'fill', source: 'osm', 'source-layer': 'land', paint: { 'fill-color': 'black', 'fill-opacity': 0.02 } },
		{ id: 'ne_lakes', type: 'fill', source: 'ne_lakes', maxzoom: 5, paint: { 'fill-color': WATER } },
		{ id: 'lakes', type: 'fill', source: 'osm', 'source-layer': 'water_polygons', minzoom: 5, paint: { 'fill-color': WATER } },
		...roadLayers,
		...railLayers,
		graticule('graticules_10', true, 0),
		graticule('graticules_5', false, GRATICULE_FIVE_FROM),
		// national borders only: no province or state lines
		{
			id: 'national_boundaries', type: 'line', source: 'osm', 'source-layer': 'boundaries',
			filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], true]],
			paint: { 'line-color': GREY, 'line-width': 1 }
		},
		{
			id: 'city_names_big', type: 'symbol', source: 'city_names', minzoom: 2, maxzoom: 6,
			filter: ['<', ['get', 'scalerank'], 5],
			layout: { ...text([10, 13]), 'symbol-sort-key': ['get', 'scalerank'] }, paint
		},
		{
			id: 'city_names_all', type: 'symbol', source: 'city_names', minzoom: 6, maxzoom: 8,
			layout: { ...text([10, 13]), 'symbol-sort-key': ['get', 'scalerank'] }, paint
		},
		// above the census layers, with the other labels; later layers win where labels collide
		...streetNameLayers,
		...stationLayers,
		{ id: 'place_labels', type: 'symbol', source: 'osm', 'source-layer': 'place_labels', minzoom: 8, layout: text([9, 12]), paint },
		{
			id: 'province_points', type: 'symbol', source: 'province_points', minzoom: 2, maxzoom: 6,
			layout: { ...text([13, 15]), 'text-font': ['Open Sans Italic'] }, paint
		}
	];
	for (const layer of layers) map.addLayer(layer);
}
