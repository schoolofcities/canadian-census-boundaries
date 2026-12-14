<!--
	A swatch button, labelled with its hex code, that opens a hue/saturation wheel, with a brightness slider and a
	hex box. The browser's own <input type="color"> popup differs by browser and can't
	be told to show a wheel.
-->
<script>
	let { value = $bindable('#000000'), label = 'Colour' } = $props();

	let open = $state(false);
	let root;
	let hsv = $state({ h: 0, s: 0, v: 1 });

	const clamp = (x) => Math.min(Math.max(x, 0), 1);

	function toHex({ h, s, v }) {
		const channel = (n) => {
			const k = (n + h / 60) % 6;
			const c = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
			return Math.round(c * 255).toString(16).padStart(2, '0');
		};
		return `#${channel(5)}${channel(3)}${channel(1)}`;
	}

	function toHsv(hex) {
		const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
		const max = Math.max(r, g, b);
		const d = max - Math.min(r, g, b);
		let h = 0;
		if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
		return { h: h * 60, s: max ? d / max : 0, v: max };
	}

	function set(next) {
		hsv = { ...hsv, ...next };
		value = toHex(hsv);
	}

	function toggle() {
		// read the colour in only when opening: hue would be lost going through hex for greys
		if (!open) hsv = toHsv(value);
		open = !open;
	}

	function pick(event) {
		const box = event.currentTarget.getBoundingClientRect();
		const x = (event.clientX - box.left) / box.width - 0.5;
		const y = (event.clientY - box.top) / box.height - 0.5;
		// a colour picked while brightness is zero would still be black, so lift it
		set({ h: (Math.atan2(y, x) * (180 / Math.PI) + 360) % 360, s: clamp(Math.hypot(x, y) * 2), v: hsv.v || 1 });
	}

	function down(event) {
		event.currentTarget.setPointerCapture(event.pointerId);
		pick(event);
	}

	function keys(event) {
		const step = { ArrowLeft: { h: -5 }, ArrowRight: { h: 5 }, ArrowUp: { s: 0.05 }, ArrowDown: { s: -0.05 } }[event.key];
		if (!step) return;
		event.preventDefault();
		set({ h: (hsv.h + (step.h ?? 0) + 360) % 360, s: clamp(hsv.s + (step.s ?? 0)) });
	}

	function typed(event) {
		const text = event.currentTarget.value.trim().replace(/^#?/, '#').toLowerCase();
		if (/^#[0-9a-f]{6}$/.test(text)) {
			value = text;
			hsv = toHsv(text);
		} else event.currentTarget.value = value;
	}

	// dark text on light colours, white on dark ones
	const onSwatch = $derived.by(() => {
		const [r, g, b] = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
		return (r * 299 + g * 587 + b * 114) / 1000 > 140 ? '#1f1f1f' : '#fff';
	});

	const marker = $derived({
		x: 50 + Math.cos((hsv.h * Math.PI) / 180) * hsv.s * 50,
		y: 50 + Math.sin((hsv.h * Math.PI) / 180) * hsv.s * 50
	});
</script>

<svelte:window
	onpointerdown={(e) => { if (open && !root.contains(e.target)) open = false; }}
	onkeydown={(e) => { if (e.key === 'Escape') open = false; }}
/>

<div class="picker" bind:this={root}>
	<button type="button" class="swatch" style:background={value} style:color={onSwatch} onclick={toggle} aria-label="{label}, {value}" aria-expanded={open}>{value}</button>
	{#if open}
		<div class="panel">
			<div
				class="wheel"
				role="slider"
				tabindex="0"
				aria-label="{label}: hue and saturation"
				aria-valuenow={Math.round(hsv.h)}
				aria-valuetext={value}
				onpointerdown={down}
				onpointermove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e); }}
				onkeydown={keys}
			>
				<div class="shade" style:opacity={1 - hsv.v}></div>
				<div class="marker" style:left="{marker.x}%" style:top="{marker.y}%" style:background={value}></div>
			</div>
			<label>Brightness
				<input type="range" min="0" max="1" step="0.01" value={hsv.v} oninput={(e) => set({ v: Number(e.currentTarget.value) })} />
			</label>
			<label>Hex
				<input type="text" {value} onchange={typed} spellcheck="false" maxlength="7" />
			</label>
		</div>
	{/if}
</div>

<style>
	.picker { position: relative; margin-left: auto; }
	.swatch { width: 60px; height: 30px; border: 0; border-radius: 0; padding: 0; cursor: pointer; display: block;
	          font: 400 11px var(--sans, sans-serif); text-transform: uppercase; font-variant-numeric: tabular-nums; }
	.panel { position: absolute; right: 0; top: 36px; z-index: 10; width: 190px; padding: 12px;
	         background: var(--paper, #fff); border: 2px solid var(--ink, #1f1f1f); box-shadow: 0 4px 24px #0003; }
	.wheel { position: relative; width: 170px; height: 170px; margin: 0 auto 8px; border-radius: 50%; cursor: crosshair; touch-action: none;
	         background: radial-gradient(circle closest-side, #fff, #fff0),
	                     conic-gradient(from 90deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
	.shade { position: absolute; inset: 0; border-radius: 50%; background: #000; pointer-events: none; }
	.marker { position: absolute; width: 12px; height: 12px; border: 2px solid #fff; border-radius: 50%;
	          box-shadow: 0 0 0 1px #0008; transform: translate(-50%, -50%); pointer-events: none; }
	label { display: flex; align-items: center; gap: 8px; font-size: 12px; margin-top: 6px; }
	input { flex: 1; min-width: 0; accent-color: var(--ink, #1f1f1f); }
	input[type='text'] { font: 12px ui-monospace, monospace; padding: 3px 5px; }
</style>
