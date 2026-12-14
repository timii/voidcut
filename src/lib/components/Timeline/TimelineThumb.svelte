<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import {
		thumbOffset,
		currentPlaybackTime,
		previewPlaying,
		currentTimelineScale,
		horizontalScroll,
		windowWidth
	} from '../../../stores/store';
	import { CONSTS } from '$lib/utils/consts';
	import { moveTimelineThumb } from '$lib/utils/timeline.utils';
	import { samplePlaybackTime } from '$lib/utils/playback.utils';

	let thumbElementRef: HTMLElement;
	let container: HTMLElement | null;
	let frame: number;
	let position = 0;

	onMount(() => {
		$thumbOffset = thumbElementRef.offsetLeft + Math.round(thumbElementRef.offsetWidth / 2);
		container = document.getElementById('timeline-scroll-container');
	});
	onDestroy(() => cancelAnimationFrame(frame));

	$: setPlaying($previewPlaying);

	function setPlaying(playing: boolean) {
		cancelAnimationFrame(frame);
		if (playing) frame = requestAnimationFrame(animate);
	}

	$: if (!$previewPlaying) {
		position =
			Math.round(($currentPlaybackTime * $currentTimelineScale) / CONSTS.secondsMultiplier) -
			$horizontalScroll;
	}

	function animate() {
		if (!$previewPlaying) return;
		const x = (samplePlaybackTime() * $currentTimelineScale) / CONSTS.secondsMultiplier;
		position = x - $horizontalScroll;

		// only follow the playhead at the viewport edge during playback
		const edge = $windowWidth - 30;
		if (container && position > edge) {
			container.scrollLeft = x - edge;
			position = edge;
		}
		frame = requestAnimationFrame(animate);
	}

	function onThumbMove(e: MouseEvent) {
		// stop event from bubbling up to timeline
		e.stopPropagation();

		moveTimelineThumb(e, true);
	}
</script>

<div
	class="timeline-thumb w-[12px] h-[calc(100%+28px)] fixed ml-5 z-10 cursor-grab duration-0"
	id="timeline-thumb"
	bind:this={thumbElementRef}
	style="transform: translate({-6 + position}px, -28px)"
	on:mousedown={onThumbMove}
	on:pointermove={onThumbMove}
	role="none"
>
	<div class="relative flex flex-col items-center w-full h-full thumb-container">
		<div
			class="thumb-header w-full h-[25px] bg-background-ruler rounded-b-[50px] rounded-t-[20px] sticky top-0"
		></div>
		<div class="thumb-stick bg-background-ruler w-[2px] h-full"></div>
	</div>
</div>
