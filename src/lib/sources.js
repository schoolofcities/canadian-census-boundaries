// What each layer is and where it comes from, as shown on the page.

export const LAYER_NAMES = {
	cd: 'Census divisions',
	csd: 'Census subdivisions',
	ct: 'Census tracts',
	cma: 'Metropolitan areas (CMA/CA)',
	fed: 'Federal electoral districts',
	ea: 'Enumeration areas',
	ada: 'Aggregate dissemination areas',
	da: 'Dissemination areas',
	db: 'Dissemination blocks',
	gaf: 'Geography attribute file',
	bf: 'Block-face points'
};

const WIKIPEDIA = ['Wikipedia: census geographic units', 'https://en.wikipedia.org/wiki/Census_geographic_units_of_Canada'];
const STATCAN_REFERENCE = ['Statistics Canada: 2021 geography reference documents', 'https://www12.statcan.gc.ca/census-recensement/2021/geo/ref/index-eng.cfm'];

/** What each kind of geography represents, and what it used to be called. */
export const GLOSSARY = {
	cd: {
		question: 'What is a census division?',
		text: [
			'The level between a province and its municipalities: counties, regional districts and similar groupings.',
			'Early censuses called these census districts, which usually matched electoral districts. Census divisions arrived in the western provinces first (1921, and 1931 for British Columbia), where the modern term replaced “district”.'
		],
		sources: [STATCAN_REFERENCE, WIKIPEDIA]
	},
	csd: {
		question: 'What is a census subdivision?',
		text: [
			'A municipality, or an area treated as one for statistics, such as an Indian reserve or unorganized territory.',
			'Earlier censuses called these census sub-districts.'
		],
		sources: [STATCAN_REFERENCE, WIKIPEDIA]
	},
	ct: {
		question: 'What is a census tract?',
		text: [
			'A small, fairly stable area within a larger urban centre, roughly neighbourhood sized. Today they usually hold 2,500 to 8,000 people.',
			'Accounts differ on whether tracts began with the 1941 or 1951 census. The files here start in 1951.'
		],
		sources: [STATCAN_REFERENCE, ['Wikipedia: census tract', 'https://en.wikipedia.org/wiki/Census_tract']]
	},
	cma: {
		question: 'What is a metropolitan area?',
		text: [
			'A large urban core together with the surrounding municipalities closely tied to it. Today a census metropolitan area (CMA) has at least 100,000 people, 50,000 of them in the core. A census agglomeration (CA) is the smaller version.',
			'The name “census metropolitan area” first appeared in 1951. The rules have changed since, so areas from different years are not strictly like for like.'
		],
		sources: [['Census Dictionary, 2001', 'https://www12.statcan.gc.ca/English/census01/products/reference/dict/geo009.htm'], WIKIPEDIA]
	},
	fed: {
		question: 'What is an electoral district?',
		text: [
			'The area represented by one member of the House of Commons.',
			'Boundaries are revised after censuses. Each revised set is a representation order, and the years here are those orders rather than census years.'
		],
		sources: [WIKIPEDIA]
	},
	ea: {
		question: 'What is an enumeration area?',
		text: [
			'The territory covered by one census enumerator: the small building block used to collect the census.',
			'In 2001 the dissemination area replaced it as the basic unit for publishing results.',
			'The 1971, 1991 and 1996 boundaries here are Statistics Canada’s. Those for 1976 to 1986 are estimates, not official boundaries.'
		],
		sources: [['Census Dictionary, 2001', 'https://www12.statcan.gc.ca/English/census01/products/reference/dict/geo024.htm']]
	},
	ada: {
		question: 'What is an aggregate dissemination area?',
		text: [
			'A grouping of existing areas, such as census tracts, census subdivisions or dissemination areas, covering the whole country. Where possible each has a population of 5,000 to 15,000.',
			'It was introduced for the 2016 census.'
		],
		sources: [STATCAN_REFERENCE]
	},
	da: {
		question: 'What is a dissemination area?',
		text: [
			'A small area made up of one or more neighbouring dissemination blocks, usually home to 400 to 700 people.',
			'It was introduced in 2001, replacing the enumeration area as the basic unit for publishing results.'
		],
		sources: [WIKIPEDIA]
	},
	db: {
		question: 'What is a dissemination block?',
		text: [
			'The smallest census area: typically a city block bounded by streets, or an area bounded by roads and other boundaries in the countryside.',
			'Introduced in 2001. All larger census areas can be built from blocks.'
		],
		sources: [WIKIPEDIA]
	},
	bf: {
		question: 'What is a block-face point?',
		text: [
			'A block face is one side of a street between two intersections. Its point stands for the dwellings along it, and is a much finer location than an enumeration area.',
			'Each point here has its own ID, which is its row number in the file rather than a Statistics Canada code.'
		],
		sources: [['Canadian Longitudinal Tract Database', 'https://github.com/jamaps/CLTD']]
	},
	gaf: {
		question: 'What is a geography attribute file?',
		text: [
			'Not a boundary file but a lookup table: it lists small census areas with the codes of the larger areas they belong to, and a location for each.',
			'Up to 1996 each record is an enumeration area, shown as a point. From 2001 the records are smaller dissemination blocks.'
		],
		sources: [['Geographic Attribute File reference guide, 2016', 'https://www150.statcan.gc.ca/n1/pub/92-151-g/92-151-g2016001-eng.htm']]
	}
};

const UNICEN_COLLECTION = 'https://borealisdata.ca/dataverse/unicen_boundaries';
const UNICEN =
	'From UNI·CEN (Unified Infrastructure for Canadian Census Research), a project that standardizes Canadian census data and boundary files.';
const UNICEN_CENSUS = `${UNICEN} Boundaries are harmonized to a common shoreline and topologically corrected.`;

/**
 * Who first made each UNI·CEN file. Matches the "source" attribute inside the files and
 * Table 1 of UNI·CEN Documentation Report 3 (census) and Report 5 (electoral districts).
 */
function unicenOrigin(layer, year) {
	if (layer === 'fed') return year <= 1882 ? 'Western University' : year <= 1976 ? 'J.P. Kirby' : 'Statistics Canada';
	if (layer === 'cd' || layer === 'csd') {
		if (year <= 1921) return 'The Canadian Peoples project';
		return year <= 1951 ? 'Canadian Century Research Infrastructure' : 'Statistics Canada';
	}
	if (year <= 1966) return 'Christopher Hewitt (Western University)';
	// 1976 tracts, and the metropolitan areas built from them
	return year === 1976 ? 'Scholars GeoPortal' : 'Statistics Canada';
}

const spatiallyCorrected = (layer, year) => layer === 'ct' && (year === 1991 || year === 1996);

/** What a viewer should know before comparing this dataset with others, shown without opening anything. */
export function caveat({ source, layer, year, method, format }) {
	if (source === 'Historical Atlas of Canada') return 'Highly generalized boundaries';
	if (method === 'voronoi') return 'Estimated boundaries, not official';
	if (layer === 'da' || layer === 'ada' || (format === 'gpkg-zip' && layer !== 'db')) return 'Cartographic boundary file';
	if (layer === 'db') return `${year === 2001 ? 'Digital' : 'Cartographic'} boundary file · zoom in to see blocks`;
	if (year !== 1991 && year !== 1996) return '';
	if (layer === 'ct' || layer === 'bf') return 'Spatially corrected';
	if (layer === 'ea' || layer === 'gaf') return 'Not spatially corrected';
	return '';
}

/** Further reading specific to one dataset, as [title, link] pairs. */
export function references({ source, layer, year }) {
	if (source !== 'UNI·CEN') return [];
	if ((layer === 'ct' || layer === 'cma') && year === 1971) return [['UNI·CEN documentation: boundary files', 'https://doi.org/10.5683/SP3/CZNTFK']];
	if (!spatiallyCorrected(layer, year)) return [];
	return [
		['Allen and Taylor, 2018: method', 'https://doi.org/10.1111/cag.12467'],
		['corrected boundary files', 'https://borealisdata.ca/dataverse/corrected_census_boundaries_1991_1996']
	];
}

/** A short description of one dataset (a manifest entry). */
export function description({ source, layer, year, method, format }) {
	if (format === 'gpkg-zip') { // 2026
		const notes = ['Cartographic boundary file, which follows the shoreline.'];
		if (layer === 'fed') notes.push('Districts of the 2023 Representation Order, as used for the 2026 Census.');
		if (layer === 'db') notes.push('Shown only when zoomed in.');
		return notes.join(' ');
	}
	if (source === 'Historical Atlas of Canada') {
		return 'Reconstructed for the Historical Atlas of Canada Online Learning Project (www.historicalatlas.ca), with linework based on the 1:7,500,000 National Atlas of Canada. At that scale boundaries are highly generalized and will not line up closely with other years.';
	}
	if (source === 'UNI·CEN') {
		if (layer === 'fed') return `${UNICEN} Districts by representation order, with harmonized shorelines.`;
		const notes = [UNICEN_CENSUS];
		if (layer === 'ct' && year === 1971) notes.push('Jeff Allen made new 1971 tract boundaries, as the earlier digital version was highly generalized. He built them from Statistics Canada’s restored 1971 enumeration areas, compared them with paper maps and the existing tract file, and corrected discrepancies to match the paper maps. Sarnia and Sault Ste. Marie, which the enumeration areas did not cover, were copied from 1976 and adjusted using 1971 paper maps.');
		if (layer === 'ct' && year === 1981) notes.push('Includes corrections made by Jeff Allen.');
		if (layer === 'ct' && year === 1986) notes.push('Jeff Allen corrected a systematic spatial mismatch in the Ottawa metropolitan area; smaller mismatches elsewhere may remain.');
		if (spatiallyCorrected(layer, year)) {
			notes.push('Spatially corrected by Jeff Allen: the original Statistics Canada boundaries were offset from those of other years, in places by more than 200 metres, and were realigned by conflation.');
		}
		if (layer === 'csd' && [1931, 1941, 1951, 1986, 1991].includes(year)) notes.push('Unit names are missing for this year.');
		if (layer === 'cma') {
			if (year === 1971) notes.push('Created by merging the 1971 census tracts that Jeff Allen rebuilt from Statistics Canada’s restored enumeration areas; Sarnia and Sault Ste. Marie came from 1976 tracts adjusted using 1971 paper maps.');
			else if (year < 2001) notes.push('This year was derived by merging census tracts.');
			if (year >= 1981 && year <= 1996) notes.push('Unit names are missing for this year.');
		}
		return notes.join(' ');
	}
	if (layer === 'ea' && year === 1971) {
		return 'Digitally restored by Statistics Canada (2017). Covers only 33 metropolitan areas (2011 definitions), home to 61.8% of the 1971 population. A few invalid shapes are repaired for display.';
	}
	if (method === 'voronoi') {
		const points = year === 1976 ? 'adjusted locations of the enumeration area points' : 'enumeration area points';
		return `Estimates, not official Statistics Canada boundaries, made by Jeff Allen for the 2021 update of the Canadian Longitudinal Tract Database. How they were made: the ${points} in the geography attribute file were grouped by census tract; within each tract, Voronoi polygons were drawn so that every place goes to its nearest point; and the polygons were clipped to the tract boundary. A tract with a single point is one area, and points at the same location share one. Covers tracted areas only, and the real boundaries can differ considerably.`;
	}
	if (method === 'block-face') {
		const byHand = year === 1991 ? ', with some points near shorelines adjusted by hand' : '';
		return `Statistics Canada block-face points, as prepared by Jeff Allen for the Canadian Longitudinal Tract Database: limited to census tracts where the block-face file accounts for the full tract population, and shifted to correct the spatial mismatch in ${year} geography${byHand}. Points are thinned when zoomed out.`;
	}
	if (layer === 'ea' && (year === 1991 || year === 1996)) {
		const file = year === 1991 ? ' This is the digital boundary file, so coastal areas reach into the water.' : '';
		return `Not spatially corrected: the original ${year} boundaries are offset from those of other years, in places by more than 200 metres, so they may not line up with other layers, including the corrected tracts and block-face points.${file} A few invalid shapes are repaired for display.`;
	}
	if (layer === 'db' && year >= 2006) {
		return 'Cartographic boundary file, which follows the shoreline. Any invalid shapes are repaired for display. Shown only when zoomed in.';
	}
	if (layer === 'ada') return 'Cartographic boundary file, which follows the shoreline.';
	if (layer === 'da') {
		return 'Cartographic boundary file, which follows the shoreline. Any invalid shapes are repaired for display.';
	}
	if (layer === 'db' && year === 2001) {
		return 'Digital boundary file, so coastal blocks reach into the water; it may not line up along shores with cartographic files such as the dissemination areas. Shown only when zoomed in.';
	}
	if (layer === 'gaf' && year >= 2006) {
		const from = source === 'Statistics Canada' ? 'published by Statistics Canada' : 'as distributed by Scholars GeoPortal';
		return `From the Geographic Attribute File, ${from}. The file lists every dissemination block, but places each at the representative point of its dissemination area, so there is one point here per dissemination area.`;
	}
	if (layer === 'gaf' && year === 2001) {
		return 'One point for each dissemination block, from the Geographic Attribute File as distributed by Scholars GeoPortal. Points are thinned when zoomed out.';
	}
	if (layer === 'gaf') {
		const offset = year === 1991 || year === 1996 ? ` Not spatially corrected: these ${year} points may be offset from the corrected tracts and block-face points.` : '';
		return `One point for each enumeration area, from the Geography Attribute File as distributed by Scholars GeoPortal.${offset}`;
	}
	return '';
}

/** Who to credit for one dataset, as "maker via distributor", and where to read more. */
export function credit({ source, layer, year, url, licence, method, table, via, format }) {
	if (via) return { name: `${source} via ${via}`, url, licence };
	if (source === 'UNI·CEN') {
		const corrected = spatiallyCorrected(layer, year) ? ', spatially corrected by Jeff Allen,'
			: layer === 'ct' && [1971, 1981, 1986].includes(year) ? ', with corrections by Jeff Allen,' : '';
		return { name: `${unicenOrigin(layer, year)}${corrected} via UNI·CEN`, url: url ?? UNICEN_COLLECTION, licence };
	}
	if (method === 'voronoi' || method === 'block-face') return { name: source, url, licence };
	// copied from the database, with no record yet of who distributed it
	if ((table || format) && source === 'Statistics Canada') return { name: source, url, licence };
	const distributor = source === 'Statistics Canada' ? 'the Open Government Portal' : source;
	return { name: `Statistics Canada via ${distributor}`, url, licence };
}
