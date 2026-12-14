<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { get } from 'svelte/store';
	import type { ITextTimelineElement } from '$lib/interfaces/Timeline';
	import {
		applyTextOverlayGesture,
		getTextOverlayKeyboardDelta,
		renderTextOverlay,
		TextWidthCache,
		replaceTextElementSettings,
		type TextOverlayGeometry,
		type TextOverlayGesture
	} from '$lib/utils/text-overlay.utils';
	import { runTimelineEdit, timelineHistory } from '$lib/utils/timeline-history.utils';
	import {
		previewAspectRatio,
		previewPlaying,
		selectedElement,
		timelineTracks
	} from '../../../stores/store';

	export let element: ITextTimelineElement;
	export let zIndex: number;
	const handles: { type: Exclude<TextOverlayGesture, 'move'>; style: string }[] = [
		{ type: 'north-west', style: 'top: -4px; left: -4px; cursor: nwse-resize;' },
		{
			type: 'north',
			style: 'top: -4px; left: 50%; transform: translateX(-50%); cursor: ns-resize;'
		},
		{ type: 'north-east', style: 'top: -4px; right: -4px; cursor: nesw-resize;' },
		{
			type: 'east',
			style: 'top: 50%; right: -4px; transform: translateY(-50%); cursor: ew-resize;'
		},
		{ type: 'south-east', style: 'bottom: -4px; right: -4px; cursor: nwse-resize;' },
		{
			type: 'south',
			style: 'bottom: -4px; left: 50%; transform: translateX(-50%); cursor: ns-resize;'
		},
		{ type: 'south-west', style: 'bottom: -4px; left: -4px; cursor: nesw-resize;' },
		{
			type: 'west',
			style: 'top: 50%; left: -4px; transform: translateY(-50%); cursor: ew-resize;'
		}
	];

	const widths = new TextWidthCache();
	let frameRef: HTMLDivElement;
	let canvasRef: HTMLCanvasElement;
	let frameWidth = 0;
	let frameHeight = 0;
	let dpr = 1;
	let translation = '';
	let resized: TextOverlayGeometry | undefined;
	let gesture:
		| {
				pointerId: number;
				startX: number;
				startY: number;
				geometry: TextOverlayGeometry;
				type: TextOverlayGesture;
		  }
		| undefined;

	$: selected = $selectedElement.elementId === element.elementId;
	$: box = resized ?? element.settings;
	$: element.settings, resized, $previewAspectRatio, frameWidth, frameHeight, dpr, draw();
	$: if ($previewPlaying && gesture) {
		cancelGesture();
	}

	function draw() {
		if (!canvasRef || frameWidth <= 0 || frameHeight <= 0) {
			return;
		}

		const backingWidth = Math.round(frameWidth * dpr);
		const backingHeight = Math.round(frameHeight * dpr);
		if (canvasRef.width !== backingWidth) {
			canvasRef.width = backingWidth;
		}
		if (canvasRef.height !== backingHeight) {
			canvasRef.height = backingHeight;
		}
		const context = canvasRef.getContext('2d');
		if (!context) {
			return;
		}

		const [ratioWidth, ratioHeight] = $previewAspectRatio.split('/').map(Number);
		renderTextOverlay(
			context,
			resized ? { ...element.settings, ...resized } : element.settings,
			ratioWidth / ratioHeight,
			frameWidth,
			frameHeight,
			dpr,
			undefined,
			widths
		);
	}

	function selectOverlay() {
		if ($previewPlaying) {
			return;
		}

		selectedElement.set({ elementId: element.elementId, elementType: element.type });
	}

	function beginGesture(event: PointerEvent, type: TextOverlayGesture) {
		if ($previewPlaying || gesture) {
			return;
		}

		blurActiveElement();
		selectOverlay();
		if (!timelineHistory.begin()) {
			return;
		}

		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		gesture = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			geometry: {
				x: element.settings.x,
				y: element.settings.y,
				width: element.settings.width,
				height: element.settings.height
			},
			type
		};
	}

	function applyKeyboardGeometry(event: KeyboardEvent, type: TextOverlayGesture) {
		const delta = getTextOverlayKeyboardDelta(event.key);
		if (!delta || $previewPlaying || !selected) {
			return;
		}

		event.preventDefault();
		event.stopPropagation();
		if (get(timelineHistory.transactionActive)) {
			return;
		}

		const geometry = applyTextOverlayGesture(element.settings, type, delta.x, delta.y);
		updateGeometry(geometry);
	}

	function gestureGeometry(event: PointerEvent) {
		if (!gesture || event.pointerId !== gesture.pointerId || frameWidth <= 0 || frameHeight <= 0) {
			return;
		}

		return applyTextOverlayGesture(
			gesture.geometry,
			gesture.type,
			(event.clientX - gesture.startX) / frameWidth,
			(event.clientY - gesture.startY) / frameHeight
		);
	}

	function updateGesture(event: PointerEvent) {
		const geometry = gestureGeometry(event);
		if (!gesture || !geometry) return;

		// moving changes neither the glyphs nor their wrapping
		if (gesture.type === 'move') {
			const dx = (geometry.x - gesture.geometry.x) * frameWidth;
			const dy = (geometry.y - gesture.geometry.y) * frameHeight;
			translation = `translate(${dx}px, ${dy}px)`;
		} else {
			resized = geometry;
		}
	}

	function updateGeometry(geometry: TextOverlayGeometry) {
		runTimelineEdit(() =>
			timelineTracks.update((tracks) =>
				replaceTextElementSettings(tracks, element.elementId, (settings) => ({
					...settings,
					...geometry
				}))
			)
		);
	}

	function blurActiveElement() {
		if (document.activeElement instanceof HTMLElement) {
			document.activeElement.blur();
		}
	}

	function commitGesture(event: PointerEvent) {
		if (!gesture || event.pointerId !== gesture.pointerId) {
			return;
		}

		const geometry = gestureGeometry(event);
		const start = gesture.geometry;
		resetGesture();
		if (
			geometry &&
			(geometry.x !== start.x ||
				geometry.y !== start.y ||
				geometry.width !== start.width ||
				geometry.height !== start.height)
		) {
			updateGeometry(geometry);
		}
		timelineHistory.commit();
	}

	function resetGesture() {
		gesture = undefined;
		translation = '';
		resized = undefined;
	}

	function cancelGesture() {
		if (!gesture) {
			return;
		}

		resetGesture();
		timelineHistory.cancel();
	}

	onMount(() => {
		const resizeObserver = new ResizeObserver(([entry]) => {
			frameWidth = entry.contentRect.width;
			frameHeight = entry.contentRect.height;
			dpr = window.devicePixelRatio || 1;
		});
		const updateDpr = () => {
			dpr = window.devicePixelRatio || 1;
		};
		resizeObserver.observe(frameRef);
		window.addEventListener('resize', updateDpr);

		let mounted = true;
		document.fonts?.ready.then(() => {
			if (mounted) {
				widths.clear();
				draw();
			}
		});

		return () => {
			mounted = false;
			resizeObserver.disconnect();
			window.removeEventListener('resize', updateDpr);
		};
	});

	onDestroy(() => {
		cancelGesture();
		if (canvasRef) {
			canvasRef.width = 0;
			canvasRef.height = 0;
		}
	});
</script>

<div
	bind:this={frameRef}
	class="absolute inset-0 pointer-events-none"
	style="z-index: {zIndex};"
	style:transform={translation}
	on:pointermove={updateGesture}
	on:pointerup={commitGesture}
	on:pointercancel={cancelGesture}
	on:lostpointercapture={cancelGesture}
	role="presentation"
>
	<canvas bind:this={canvasRef} class="absolute inset-0 w-full h-full pointer-events-none"></canvas>
	<div
		class:selected
		class="text-hit-area absolute bg-transparent p-0"
		style="left: {box.x * 100}%; top: {box.y * 100}%; width: {box.width *
			100}%; height: {box.height * 100}%;"
		aria-label="Select and move text overlay"
		aria-disabled={$previewPlaying}
		role="button"
		tabindex={$previewPlaying ? undefined : 0}
		on:pointerdown={(event) => beginGesture(event, 'move')}
		on:keydown={(event) => {
			if (event.key === 'Enter' || event.key === ' ') {
				event.preventDefault();
				event.stopPropagation();
				selectOverlay();
			} else {
				applyKeyboardGeometry(event, 'move');
			}
		}}
	>
		{#if selected && !$previewPlaying}
			{#each handles as handle}
				<button
					type="button"
					class="resize-handle absolute"
					style={handle.style}
					aria-label={`Resize text ${handle.type}`}
					on:pointerdown|stopPropagation={(event) => beginGesture(event, handle.type)}
					on:keydown={(event) => applyKeyboardGeometry(event, handle.type)}
				></button>
			{/each}
		{/if}
	</div>
</div>

<style lang="postcss">
	.text-hit-area {
		border: 1px solid transparent;
		cursor: move;
		touch-action: none;
		pointer-events: auto;
	}

	.text-hit-area.selected {
		border-color: theme(colors.accent-color);
	}

	.text-hit-area[aria-disabled='true'] {
		cursor: default;
		pointer-events: none;
	}

	.resize-handle {
		width: 8px;
		height: 8px;
		border: 1px solid theme(colors.background-highlight);
		background: theme(colors.accent-color);
	}
</style>
