<script lang="ts">
	import type { IMediaTimelineElement } from '$lib/interfaces/Timeline';
	import { CONSTS } from '$lib/utils/consts';
	import { horizontalScroll, windowWidth } from '../../../stores/store';

	export let element: IMediaTimelineElement;
	export let fullWidth: number;
	export let leftTrim: number;
	export let sourceStart: number;

	const tileWidth = Math.round(
		CONSTS.timelineRowElementHeight *
			(CONSTS.timelineFilmstripFrameWidth / CONSTS.timelineFilmstripFrameHeight)
	);

	// keep one viewport of spare tiles on either side while dragging or scrolling
	$: first = Math.max(0, Math.floor(($horizontalScroll - sourceStart - $windowWidth) / tileWidth));
	$: end = Math.min(
		Math.ceil(fullWidth / tileWidth) + 1,
		Math.ceil(($horizontalScroll - sourceStart + 2 * $windowWidth) / tileWidth)
	);
	$: tiles = getTiles(element.timelineFrames ?? [], fullWidth, first, end);

	function getTiles(frames: string[], width: number, start: number, stop: number) {
		if (!frames.length || width <= 0 || stop <= start) return [];

		// sample at the original source positions so scrolling never changes a tile's frame
		return Array.from({ length: stop - start }, (_, offset) => {
			const index = start + offset;
			const progress = Math.min(1, ((index + 0.5) * tileWidth) / width);
			return { index, frame: frames[Math.round(progress * (frames.length - 1))] };
		});
	}
</script>

<div class="timeline-filmstrip absolute left-0 top-0 h-full w-full overflow-hidden rounded">
	<!-- keep the tile row at its intrinsic width while the outer clip trims either edge -->
	<div
		class="flex h-full w-max"
		style:transform={`translate3d(${first * tileWidth - leftTrim}px, 0, 0)`}
	>
		{#each tiles as tile (tile.index)}
			<img
				src={tile.frame}
				alt=""
				class="h-full shrink-0 object-cover"
				style="width: {tileWidth}px;"
				draggable="false"
			/>
		{/each}
	</div>
</div>
