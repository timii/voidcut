<script lang="ts">
	import {
		allBoundingRectValuesZero,
		isDraggedElementAFile,
		onlyPrimaryButtonClicked,
		resetAllBeingDragged,
		resetOverUnderDividers
	} from '$lib/utils/utils';
	import { onMount } from 'svelte';
	import { rowStride } from '$lib/utils/timeline-drop.utils';
	import TimelineRow from './TimelineRow.svelte';
	import TimelineRuler from './TimelineRuler.svelte';
	import TimelineThumb from './TimelineThumb.svelte';
	import {
		currentTimelineScale,
		draggedOverFirstDivider,
		draggedUnderLastDivider,
		horizontalScroll,
		isThumbBeingDragged,
		isTimelineElementBeingDragged,
		maxPlaybackTime,
		maxTimelineScale,
		minTimelineScale,
		possibleScaleValues,
		timelineTracks,
		windowWidth,
		verticalScroll
	} from '../../../stores/store';
	import { TimelineDropArea, type ITimelineTrack } from '$lib/interfaces/Timeline';
	import TimelineControls from './TimelineControls.svelte';
	import TimelineDropIndicator from './TimelineDropIndicator.svelte';
	import TimelineRowDivider from './TimelineRowDivider.svelte';
	import TimelineEmpty from './TimelineEmpty.svelte';
	import { moveTimelineThumb, mediaDropOnTimeline } from '$lib/utils/timeline.utils';

	let viewportHeight = 0;

	function measureViewport(node: HTMLElement) {
		const observer = new ResizeObserver(([entry]) => (viewportHeight = entry.contentRect.height));
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}

	// move the render window in chunks, leaving room to scroll before mounting more clips
	const block = 512;
	$: topRow = Math.floor($verticalScroll / rowStride);
	$: firstRow = Math.max(0, topRow - 3);
	$: lastRow = topRow + Math.ceil(viewportHeight / rowStride) + 3;
	$: leftBlock = Math.floor($horizontalScroll / block);
	$: from = (Math.max(0, leftBlock - 1) * block * 1000) / $currentTimelineScale;
	$: to = (((leftBlock + 2) * block + $windowWidth) * 1000) / $currentTimelineScale;

	let firstDivider: Element | null = null;
	let lastDivider: Element | null = null;

	onMount(() => {
		const listeners = new AbortController();
		const options = { signal: listeners.signal };
		window.addEventListener('mouseup', resetAllBeingDragged, options);
		window.addEventListener('dragend', resetAllBeingDragged, options);
		window.addEventListener(
			'dragover',
			(e) => {
				if ($isTimelineElementBeingDragged) {
					e.preventDefault();
					e.stopPropagation();
				}
			},
			options
		);

		// calculate the range of possible scale values we can have and write it into the store
		const min = $minTimelineScale;
		const max = $maxTimelineScale;
		let values: number[] = [];
		let i = min;
		while (i <= max) {
			values.push(i);
			i = i * 2;
		}
		possibleScaleValues.set(values);

		return () => listeners.abort();
	});

	$: maxPlaybackTime.set(getMaxPlaybackTime($timelineTracks));
	$: resetStoreValues($isTimelineElementBeingDragged);

	function getMaxPlaybackTime(tracks: ITimelineTrack[]) {
		let end = 0;
		for (const track of tracks) {
			for (const element of track.elements) {
				end = Math.max(end, element.playbackStartTime + element.duration);
			}
		}
		return end;
	}

	// reset store values if isTimelineElementBeingDragged changed to false
	function resetStoreValues(elementBeingDragged: boolean) {
		if (!elementBeingDragged) {
			draggedOverFirstDivider.set(false);
			draggedUnderLastDivider.set(false);
		}
	}

	function onDropElement(e: DragEvent) {
		// reset all the variables used when checking if dragged element is over or under dividers
		resetOverUnderDividers();
		firstDivider = null;
		lastDivider = null;

		// check if the element was dropped over the first or under the last divider
		const rowIndex = $draggedOverFirstDivider ? 0 : $timelineTracks.length;

		mediaDropOnTimeline(e, TimelineDropArea.DIVIDER, rowIndex);
	}

	// update local variables if they're null
	function updateFirstAndLastDividerIfNull() {
		let dividers;

		if (
			!firstDivider ||
			allBoundingRectValuesZero(firstDivider) ||
			!lastDivider ||
			allBoundingRectValuesZero(lastDivider)
		) {
			// get all divider elements using their class
			dividers = document.getElementsByClassName('track-divider');

			// if we found less than two dividers something went wrong
			if (dividers.length < 2) {
				return;
			}

			// get the first and last one from list of dividers
			firstDivider = dividers[0];
			lastDivider = dividers[dividers.length - 1];
		}
	}

	// check if given y coordinate is lower or higher than first/last divider and update store
	function isYHigherOrLowerThanDividers(y: number) {
		if (!firstDivider || !lastDivider) {
			return;
		}

		// get their y coordinates
		const firstRect = firstDivider.getBoundingClientRect();
		const lastRect = lastDivider.getBoundingClientRect();

		// check if we're higher than the first or lower than the last divider
		const higher = y < firstRect.y;
		const lower = y > lastRect.y + lastRect.height;

		// only update store values if they changed compared to the current state
		if (higher !== $draggedOverFirstDivider) {
			draggedOverFirstDivider.set(higher);
		}
		if (lower !== $draggedUnderLastDivider) {
			draggedUnderLastDivider.set(lower);
		}
	}

	function onHoverElement(e: DragEvent) {
		// prevent default behavior
		e.preventDefault();
		e.stopPropagation();

		// don't highlight the timeline if an external file (that isn't added to media pool) is hovered over
		if (isDraggedElementAFile(e.dataTransfer?.items)) {
			return;
		}

		// update local variables if they're null
		updateFirstAndLastDividerIfNull();

		// check if given y coordinate is lower or higher than first/last divider and update store
		isYHigherOrLowerThanDividers(e.clientY);
	}

	// listen to scrolling in the timeline
	function onTimelineScroll(e: Event) {
		if (!e.currentTarget) {
			return;
		}

		const target = e.currentTarget as HTMLElement;
		$horizontalScroll = target.scrollLeft;
		$verticalScroll = target.scrollTop;
	}

	// handle the pointermove event while over the timeline
	function handleTimelinePointerMove(e: MouseEvent) {
		// check first if we have even held down only the primary button
		if (!onlyPrimaryButtonClicked(e)) {
			return;
		}

		// if timeline thumb is already being dragged handle further timeline thumb dragging
		if ($isThumbBeingDragged) {
			moveTimelineThumb(e);
		}
	}

	function handleMouseDown(e: MouseEvent) {
		// stop event from bubbling up
		e.stopPropagation();

		moveTimelineThumb(e);
	}
</script>

<div class="flex flex-col h-full timeline-container bg-background-highlight rounded-t-xl">
	<!-- Timeline Controls -->
	<TimelineControls></TimelineControls>

	<!-- Timeline Scroll Container -->
	<div
		class="flex flex-col w-full h-full gap-1 overflow-x-scroll overflow-y-scroll timeline-scroll-container"
		id="timeline-scroll-container"
		use:measureViewport
		on:drop={onDropElement}
		on:dragleave={onDropElement}
		on:dragenter={onHoverElement}
		on:dragover={onHoverElement}
		on:pointermove={handleTimelinePointerMove}
		on:mousedown={handleMouseDown}
		on:scroll={onTimelineScroll}
		role="none"
	>
		{#if $timelineTracks.length === 0}
			<!-- show an empty state if nothing has been added to the timline -->
			<TimelineEmpty></TimelineEmpty>
		{:else}
			<!-- Timeline Content -->
			<div class="relative min-w-full w-max timeline-content">
				<!-- Timeline Ruler -->
				<TimelineRuler />

				<!-- Timeline Thumb-->
				<TimelineThumb></TimelineThumb>

				<!-- Timeline Tracks -->
				<div class="relative flex flex-col pl-5 pb-6 timeline-tracks">
					<TimelineDropIndicator />
					{#each $timelineTracks as track, i (track.trackId)}
						{#if i === 0}<TimelineRowDivider index={i} />{/if}
						<TimelineRow {track} index={i} inView={i >= firstRow && i <= lastRow} {from} {to} />
						<TimelineRowDivider index={i + 1} />
					{/each}
				</div>
			</div>
		{/if}
	</div>
</div>

<style lang="postcss">
	/* update scrollbar styling for timeline */
	::-webkit-scrollbar {
		width: 6px;
		height: 6px;
	}

	::-webkit-scrollbar-track {
		background: theme(colors.background-scrollbar-track);
	}

	::-webkit-scrollbar-thumb {
		background: theme(colors.background-scrollbar-thumb);
		border-radius: 10px;
	}

	::-webkit-scrollbar-thumb:hover {
		background: theme(colors.background-scrollbar-thumb-hover);
	}

	::-webkit-scrollbar-corner {
		background: transparent;
	}
</style>
