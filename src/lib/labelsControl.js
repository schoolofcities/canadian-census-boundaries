// MapLibre control: one button that shows or hides all map labels, with the station markers.

export class LabelsControl {
	shown = true;

	onAdd(map) {
		this.map = map;
		this.container = document.createElement('div');
		this.container.className = 'maplibregl-ctrl maplibregl-ctrl-group';

		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'labels-button';
		button.textContent = 'Aa';
		const describe = () => {
			button.title = this.shown ? 'Hide labels' : 'Show labels';
			button.setAttribute('aria-label', 'Map labels');
			button.setAttribute('aria-pressed', String(this.shown));
		};
		describe();
		button.addEventListener('click', () => {
			this.shown = !this.shown;
			describe();
			this.apply();
		});
		map.once('idle', () => this.apply()); // in case it was clicked before the labels existed

		this.container.appendChild(button);
		return this.container;
	}

	apply() {
		for (const layer of this.map.getStyle().layers) {
			if (layer.type !== 'symbol' && layer.id !== 'station_dots') continue;
			this.map.setLayoutProperty(layer.id, 'visibility', this.shown ? 'visible' : 'none');
		}
	}

	onRemove() {
		this.container.remove();
		this.map = undefined;
	}
}
