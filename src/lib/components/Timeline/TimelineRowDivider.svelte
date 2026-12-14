<script lang="ts">
	import { TimelineDropArea } from '$lib/interfaces/Timeline';
	import {
		draggedOverFirstDivider,
		draggedUnderLastDivider,
		timelineTracks
	} from '../../../stores/store';
	import { CONSTS } from '$lib/utils/consts';
	import { isDraggedElementAFile, resetOverUnderDividers } from '$lib/utils/utils';
	import { mediaDropOnTimeline } from '$lib/utils/timeline.utils';

	export let index: number;

	let hoverElement = false;
	$: hoverElementOverUnder =
		($draggedOverFirstDivider && index === 0) ||
		($draggedUnderLastDivider && index === $timelineTracks.length);

	// check if a media element is hovered over current divider
	function onHoverElement(e: DragEvent) {
		// prevent default behavior
		e.preventDefault();
		e.stopPropagation();

		// don't highlight the divider if an external file (that isn't added to media pool) is hovered over
		if (isDraggedElementAFile(e.dataTransfer?.items)) {
			return;
		}

		hoverElement = true;
		resetOverUnderDividers();
	}

	// handle media element dropped on divider and not timeline element
	function onDropElement(e: DragEvent) {
		hoverElement = false;

		mediaDropOnTimeline(e, TimelineDropArea.DIVIDER, index);
	}
</script>

<div
	class="track-divider w-full flex flex-col justify-center"
	style="
		height: {CONSTS.timelineDividerElementHeight}px;
	"
	data-divider-index={index}
	on:drop={onDropElement}
	on:dragleave={onDropElement}
	on:dragenter={onHoverElement}
	on:dragover={onHoverElement}
	role="none"
>
	<div
		class="track-divider-highlight h-[4px] rounded bg-background-timeline-row-element-hover"
		style:opacity={hoverElement || hoverElementOverUnder ? 1 : 0}
	></div>
</div>
