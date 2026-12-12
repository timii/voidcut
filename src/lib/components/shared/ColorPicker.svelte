<script context="module" lang="ts">
	import { writable } from 'svelte/store';

	const recentColors = writable<string[]>([]);
</script>

<script lang="ts">
	import { createEventDispatcher, onMount, tick } from 'svelte';
	import { getPopoverPosition } from '$lib/utils/popover-position.utils';

	export let label: string;
	export let value: string | null;
	export let allowNone = false;

	const dispatch = createEventDispatcher<{
		change: string;
		clear: undefined;
		start: undefined;
		finish: undefined;
	}>();
	const presets = [
		['White', '#ffffff'],
		['Black', '#000000'],
		['Red', '#ef4444'],
		['Yellow', '#facc15'],
		['Green', '#22c55e'],
		['Blue', '#3b82f6'],
		['Violet', '#a855f7']
	];

	let open = false;
	let trigger: HTMLButtonElement;
	let panel: HTMLDivElement;
	let draft: string;
	let invalid = false;
	let pointerId: number | null = null;
	let dragging = false;
	let pendingColor: string | null = null;
	let sampler: AbortController | undefined;
	let sampleError = false;
	const EyeDropper =
		typeof window === 'undefined'
			? undefined
			: (
					window as Window & {
						EyeDropper?: new () => {
							open(options: { signal: AbortSignal }): Promise<{ sRGBHex: string }>;
						};
					}
			  ).EyeDropper;

	async function sampleColor() {
		if (!EyeDropper || sampler) return;
		sampleError = false;
		const controller = new AbortController();
		sampler = controller;
		try {
			const { sRGBHex } = await new EyeDropper().open({ signal: controller.signal });
			if (!controller.signal.aborted) pick(sRGBHex.toLowerCase());
		} catch (error) {
			if (
				!controller.signal.aborted &&
				!(error instanceof DOMException && error.name === 'AbortError')
			) {
				sampleError = true;
			}
		} finally {
			sampler = undefined;
		}
	}

	function rememberColor() {
		// keep only the final custom color, not every step of a spectrum drag
		const color = pendingColor;
		pendingColor = null;
		if (color && !presets.some(([, preset]) => preset === color)) {
			recentColors.update((colors) =>
				[color, ...colors.filter((item) => item !== color)].slice(0, 7)
			);
		}
	}

	$: {
		draft = value?.toUpperCase() ?? '';
		invalid = false;
	}

	onMount(async () => {
		await import('vanilla-colorful/hex-color-picker.js');
	});

	async function beforeToggle(event: Event) {
		open = (event as ToggleEvent).newState === 'open';
		if (open) {
			sampleError = false;
			draft = value?.toUpperCase() ?? '';
			invalid = false;
			// measure after the browser moves the panel into the top layer
			await tick();
			positionPanel();
		} else {
			sampler?.abort();
			rememberColor();
			finishDrag();
		}
	}

	function positionPanel() {
		if (!open || !panel?.isConnected) return;
		const { left, top } = getPopoverPosition(
			trigger.getBoundingClientRect(),
			panel.getBoundingClientRect(),
			{ width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }
		);
		panel.style.left = left + 'px';
		panel.style.top = top + 'px';
	}

	onMount(() => {
		const node = panel;
		node.popover = 'auto';
		trigger.popoverTargetElement = node;

		// resizing the panel can change its placement when hex validation appears
		const size = new ResizeObserver(positionPanel);
		size.observe(node);
		const visibility = new IntersectionObserver(([entry]) => {
			if (!entry.isIntersecting && open) node.hidePopover();
		});
		visibility.observe(trigger);
		node.addEventListener('beforetoggle', beforeToggle);
		return () => {
			sampler?.abort();
			rememberColor();
			size.disconnect();
			visibility.disconnect();
			node.removeEventListener('beforetoggle', beforeToggle);
		};
	});

	function pick(color: string | null) {
		draft = color?.toUpperCase() ?? '';
		invalid = false;
		if (color === value) return;
		pendingColor = color;
		if (color === null) dispatch('clear');
		else dispatch('change', color);
	}

	function commitHex() {
		const hex = draft.trim().replace(/^#/, '');
		if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) {
			invalid = true;
			return;
		}

		const fullHex = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
		pick('#' + fullHex.toLowerCase());
	}

	function startDrag(event: PointerEvent) {
		if (event.isPrimary && event.button === 0) {
			pointerId = event.pointerId;
		}
	}

	function updateSpectrum(event: CustomEvent<{ value: string }>) {
		if (pointerId !== null && !dragging) {
			dragging = true;
			dispatch('start');
		}
		pick(event.detail.value);
	}

	function finishDrag(event?: PointerEvent) {
		if (pointerId !== null && (!event || event.pointerId === pointerId)) {
			pointerId = null;
			if (dragging) dispatch('finish');
			dragging = false;
		}
	}

	function handleKey(event: KeyboardEvent) {
		if (event.key === 'Escape' && open) {
			event.preventDefault();
			event.stopPropagation();
			// discard any uncommitted hex input before returning focus
			draft = value?.toUpperCase() ?? '';
			panel.hidePopover();
			trigger.focus({ preventScroll: true });
		}
	}

	function handleSpectrumKey(event: KeyboardEvent) {
		// the window sees the custom element instead of the focused slider
		if (event.key === ' ') event.preventDefault();
		if (event.defaultPrevented) event.stopPropagation();
	}
</script>

<svelte:window
	on:scroll|capture={positionPanel}
	on:resize={positionPanel}
	on:pointerup={finishDrag}
	on:pointercancel={finishDrag}
	on:blur={() => finishDrag()}
/>

<div role="presentation" on:keydown={handleKey}>
	<div class="color-row">
		<span>{label}</span>
		<button
			type="button"
			class="chip"
			aria-label={label + ' ' + (value?.toUpperCase() ?? 'None')}
			aria-expanded={open}
			aria-haspopup="dialog"
			bind:this={trigger}
		>
			<span class="swatch" class:empty={value === null} style:background-color={value}></span>
			{value?.toUpperCase() ?? 'None'}
			<span class="chevron" aria-hidden="true"></span>
		</button>
	</div>

	<div bind:this={panel} class="panel" role="dialog" aria-label={label}>
		<hex-color-picker
			role="presentation"
			color={value ?? '#000000'}
			on:pointerdown={startDrag}
			on:keydown={handleSpectrumKey}
			on:color-changed={updateSpectrum}
		></hex-color-picker>
		<div class="hex">
			<label for={allowNone ? 'background-hex' : 'foreground-hex'}>Hex</label>
			<input
				id={allowNone ? 'background-hex' : 'foreground-hex'}
				aria-label={label + ' hex'}
				aria-invalid={invalid}
				bind:value={draft}
				placeholder="#000000"
				spellcheck="false"
				autocomplete="off"
				on:input={() => (invalid = false)}
				on:change={commitHex}
				on:keydown={(event) => {
					if (event.key === 'Enter') commitHex();
				}}
			/>
			{#if EyeDropper}
				<button
					type="button"
					class="sample"
					title="Pick a color from the screen"
					aria-label="Eyedropper"
					on:click={sampleColor}
				>
					<svg
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="m14 5 2-2a3 3 0 0 1 4 4l-3 3M10 5l9 9M12 7l-9 9-1 5 5-1 9-9" />
					</svg>
				</button>
			{/if}
		</div>
		{#if sampleError}<span class="error" role="alert"
				>Couldn’t sample the screen. Try again or enter a hex color.</span
			>{/if}
		{#if invalid}
			<span class="error" role="alert">Enter 3 or 6 hex digits.</span>
		{/if}
		<div class="presets" role="group" aria-label={label + ' presets'}>
			{#if allowNone}
				<button
					type="button"
					class="swatch empty"
					aria-label="None"
					title="None"
					aria-pressed={value === null}
					on:click={() => pick(null)}
				></button>
			{/if}
			{#each presets as [name, color]}
				<button
					type="button"
					class="swatch"
					style:background-color={color}
					aria-label={name}
					title={name}
					aria-pressed={value?.toLowerCase() === color}
					on:click={() => pick(color)}
				></button>
			{/each}
		</div>
		{#if $recentColors.length}
			<div class="recent">
				<span>Recent</span>
				<div class="presets" role="group" aria-label="Recent colors">
					{#each $recentColors as color (color)}
						<button
							type="button"
							class="swatch"
							style:background-color={color}
							aria-label={color.toUpperCase()}
							title={color.toUpperCase()}
							aria-pressed={value?.toLowerCase() === color}
							on:click={() => pick(color)}
						></button>
					{/each}
				</div>
			</div>
		{/if}
	</div>
</div>

<style lang="postcss">
	.color-row,
	.chip,
	.hex,
	.presets {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.color-row {
		flex-wrap: wrap;
		justify-content: space-between;
		font-weight: 500;
	}
	.chip,
	.hex input {
		border: 1px solid theme(colors.background-icon-button);
		border-radius: 5px;
		background: theme(colors.background-color);
		padding: 4px 8px;
		font:
			12px/1.5 ui-monospace,
			monospace;
	}
	.chip {
		width: 110px;
		height: 30px;
	}
	.chevron {
		width: 6px;
		height: 6px;
		margin: -3px 2px 0 auto;
		border: solid currentColor;
		border-width: 0 1px 1px 0;
		transform: rotate(45deg);
	}
	.chip[aria-expanded='true'] .chevron {
		transform: translate(0, 3px) rotate(225deg);
	}
	.chip:hover {
		border-color: theme(colors.text-color);
	}
	.panel {
		display: none;
		position: fixed;
		inset: auto;
		margin: 0;
		width: min(278px, calc(100vw - 16px));
		max-height: calc(100dvh - 16px);
		overflow-y: auto;
		gap: 12px;
		padding: 12px;
		background: theme(colors.background-color);
		color: theme(colors.text-color);
		border: 1px solid theme(colors.background-icon-button);
		border-radius: 6px;
		box-shadow: 0 4px 12px rgb(0 0 0 / 35%);
	}
	.panel:popover-open {
		display: grid;
	}
	hex-color-picker {
		width: 100%;
		height: 134px;
		gap: 12px;
	}
	/* leave the workbench tabs reachable when recent colors add a row */
	@media (max-height: 760px) {
		.panel:has(.recent) {
			gap: 8px;
		}
		.panel:has(.recent) hex-color-picker {
			height: 98px;
		}
	}
	hex-color-picker::part(saturation) {
		border: 0;
		border-radius: 4px;
		cursor: crosshair;
	}
	hex-color-picker::part(hue) {
		flex-basis: 12px;
		border-radius: 6px;
	}
	hex-color-picker::part(hue-pointer),
	hex-color-picker::part(saturation-pointer) {
		width: 16px;
		height: 16px;
	}
	hex-color-picker::part(hue):focus-visible,
	hex-color-picker::part(saturation):focus-visible,
	button:focus-visible,
	input:focus-visible {
		outline: 2px solid theme(colors.accent.300);
		outline-offset: 2px;
	}
	.hex,
	.error {
		font-size: 12px;
	}
	.hex input {
		min-width: 0;
		flex: 1;
	}
	.hex input[aria-invalid='true'] {
		border-color: #fca5a5;
	}
	.error {
		color: #fca5a5;
	}
	.presets {
		flex-wrap: wrap;
	}
	.recent {
		display: grid;
		gap: 6px;
		color: theme(colors.text-info);
		font-size: 12px;
	}
	.sample {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 4px;
	}
	.sample:hover {
		background: theme(colors.background-icon-button);
	}
	.swatch {
		width: 18px;
		height: 18px;
		flex: none;
		border-radius: 4px;
		border: 1px solid rgb(255 255 255 / 32%);
	}
	button.swatch {
		width: 24px;
		height: 24px;
	}
	.swatch[aria-pressed='true'] {
		box-shadow:
			0 0 0 2px theme(colors.background-color),
			0 0 0 3px theme(colors.text-highlight);
	}
	.swatch[aria-pressed='true']:not(.empty)::after {
		content: '';
		display: block;
		width: 6px;
		height: 11px;
		margin: -3px auto 0;
		border: solid white;
		border-width: 0 2px 2px 0;
		transform: rotate(45deg);
		filter: drop-shadow(0 1px 1px #000) drop-shadow(0 0 1px #000);
	}
	.empty {
		background: linear-gradient(-45deg, transparent 45%, #fb7185 46% 54%, transparent 55%);
	}
</style>
