<script lang="ts">
	import { CONSTS } from '$lib/utils/consts';
	import { formatTime } from '$lib/utils/time.utils';
	import { moveTimelineThumb } from '$lib/utils/timeline.utils';
	import {
		currentTimelineScale,
		horizontalScroll,
		maxPlaybackTime,
		windowWidth
	} from '../../../stores/store';

	// keep the full scroll range but render only the current window and one block on either side
	const buffer = 256;
	$: scale = $currentTimelineScale;
	$: content = Math.max(
		$windowWidth,
		Math.round(($maxPlaybackTime * scale) / CONSTS.secondsMultiplier)
	);
	$: seconds = Math.ceil((content + 80) / scale);
	$: block = Math.floor($horizontalScroll / buffer);
	$: labelStep = Math.ceil(CONSTS.timelineStartingScale / scale);
	$: tickStep = Math.ceil(labelStep / 2);
	$: first = Math.max(0, Math.floor(((block - 1) * buffer) / scale / tickStep) * tickStep);
	$: end = Math.min(seconds, Math.ceil(((block + 2) * buffer + $windowWidth) / scale));
	$: count = Math.max(0, Math.ceil((end - first) / tickStep));
	$: ticks = Array.from({ length: count }, (_, i) => first + i * tickStep);

	function onHoverElement(e: DragEvent) {
		e.stopPropagation();
	}

	function handleThumbMove(e: MouseEvent) {
		// stop event from bubbling up to timeline
		e.stopPropagation();

		moveTimelineThumb(e, true);
	}
</script>

<div
	class="timeline-ruler sticky top-0 h-7 pl-5 bg-background-highlight border-ruler-color border-t-2 z-[1] cursor-grab select-none min-w-full"
	style:width="{seconds * scale + CONSTS.timelineRowOffset}px"
	on:mousedown={handleThumbMove}
	on:pointermove={handleThumbMove}
	on:dragenter={onHoverElement}
	on:dragover={onHoverElement}
	role="none"
>
	{#each ticks as second (second)}
		<div
			class="absolute top-0 flex flex-col items-start timeline-ruler-block"
			style:left="{CONSTS.timelineRowOffset + second * scale}px"
		>
			<div class="timeline-ruler-tick w-px h-[5px] bg-ruler-color"></div>
			<!-- custom zoom can place a label between ticks -->
			{#if second % labelStep < tickStep}
				{@const label = second - (second % labelStep)}
				<div
					class="timeline-ruler-label text-ruler-color text-xxxs translate-x-[-50%] relative"
					style:left="{(label - second) * scale}px"
				>
					{formatTime(label * CONSTS.secondsMultiplier, false)}
				</div>
			{/if}
		</div>
	{/each}
</div>
