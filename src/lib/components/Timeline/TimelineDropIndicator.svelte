<script lang="ts">
	import { TimelineDropArea } from '$lib/interfaces/Timeline';
	import { CONSTS } from '$lib/utils/consts';
	import { rowStride } from '$lib/utils/timeline-drop.utils';
	import { draggedElementHover } from '../../../stores/store';

	$: target = $draggedElementHover;
</script>

{#if target}
	{#if target.dropArea === TimelineDropArea.TRACK}
		<div
			class="clone-drop-zone rounded outline-dashed outline-hover-outline z-10 absolute top-0 left-0 pointer-events-none bg-hover-stipes"
			style:height="{CONSTS.timelineRowElementHeight}px"
			style:width="{target.width}px"
			style:transform="translate({CONSTS.timelineRowOffset + target.x}px, {target.index *
				rowStride +
				CONSTS.timelineDividerElementHeight}px)"
		></div>
	{:else}
		<div
			class="absolute top-0 left-5 right-0 pointer-events-none h-[4px] rounded bg-background-timeline-row-element-hover"
			style:transform="translateY({target.index * rowStride +
				(CONSTS.timelineDividerElementHeight - 4) / 2}px)"
		></div>
	{/if}
{/if}
