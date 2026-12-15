<script lang="ts">
	import { TimelineDropArea, type ITimelineTrack } from '$lib/interfaces/Timeline';
	import { currentTimelineScale, selectedElement } from '../../../stores/store';
	import TimelineRowElement from './TimelineRowElement.svelte';
	import { CONSTS } from '$lib/utils/consts';
	import { convertMsToPx, isDraggedElementAFile, resetOverUnderDividers } from '$lib/utils/utils';
	import { getDraggedMedia } from '$lib/utils/file.utils';
	import { mediaDropOnTimeline } from '$lib/utils/timeline.utils';

	export let track: ITimelineTrack;
	export let index: number;
	export let inView: boolean;
	export let from: number;
	export let to: number;

	let dropZonePositionLeft = 0;
	let hoverElement = false;
	let dropZoneWidth = 0;

	// check if a media element is hovered over current row
	function onHoverElement(e: DragEvent) {
		// prevent default behavior
		e.preventDefault();
		e.stopPropagation();

		// don't highlight the row if an external file (that isn't added to media pool) is hovered over
		if (isDraggedElementAFile(e.dataTransfer?.items)) {
			return;
		}

		hoverElement = true;

		resetOverUnderDividers();

		// subtract the media pool element width so drop zone starts at the left of the element
		dropZonePositionLeft = Math.max(
			e.clientX - CONSTS.mediaPoolElementWidth,
			CONSTS.timelineRowOffset
		);

		if (dropZoneWidth) {
			return;
		}

		const mediaData = getDraggedMedia(e.dataTransfer);
		if (!mediaData) return;

		// set a default duration for media elements such as images that don't have a duration
		const duration = mediaData.duration || 3000;

		if (!duration) {
			return;
		}

		dropZoneWidth = convertMsToPx(duration);
	}

	function onDropElement(e: DragEvent) {
		hoverElement = false;

		// reset so the width of the next hovered element is calculated new again
		dropZoneWidth = 0;

		// get the left offset where the element was dropped
		const startTimeInPx = dropZonePositionLeft - CONSTS.timelineRowOffset;

		// convert the left offset from px into ms
		const startTimeInMs = (startTimeInPx / $currentTimelineScale) * CONSTS.secondsMultiplier;

		mediaDropOnTimeline(e, TimelineDropArea.TRACK, index, startTimeInMs);
	}
</script>

<div
	class="timeline-row w-full mr-5 rounded flex bg-background-timeline-row"
	style="height: {CONSTS.timelineRowElementHeight}px;"
	data-row-index={index}
	on:drop={onDropElement}
	on:dragleave={onDropElement}
	on:dragenter={onHoverElement}
	on:dragover={onHoverElement}
	role="none"
>
	<!-- element that is shown when a media pool element is being dragged -->
	<div
		class="clone-drop-zone mr-5 rounded outline-dashed outline-hover-outline z-10 absolute bg-hover-stipes"
		style="
			height: {CONSTS.timelineRowElementHeight}px; 
			width: {dropZoneWidth}px; 
			display: {hoverElement ? 'unset' : 'none'};
			left: {dropZonePositionLeft}px;
		"
	></div>

	{#each track.elements as element, elementIndex (element.elementId)}
		<!-- retain the selected clip so a captured drag survives scrolling -->
		{#if element.elementId === $selectedElement.elementId || (inView && element.playbackStartTime < to && element.playbackStartTime + element.duration >= from)}
			<TimelineRowElement {element} {elementIndex} rowIndex={index} />
		{/if}
	{/each}
</div>
