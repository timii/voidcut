<script lang="ts">
	import {
		type ITimelineDraggedElementHover,
		type ITimelineElement,
		TEXT_ELEMENT_TYPE,
		TimelineElementResizeSide
	} from '$lib/interfaces/Timeline';
	import { CONSTS } from '$lib/utils/consts';
	import { convertPxToMs, onlyPrimaryButtonClicked } from '$lib/utils/utils';
	import { onDestroy } from 'svelte';
	import { get } from 'svelte/store';
	import { trimTimelineElement } from '$lib/utils/timeline-trim.utils';
	import {
		currentTimelineScale,
		draggedElementHover,
		hoveredTextClipId,
		horizontalScroll,
		verticalScroll,
		isThumbBeingDragged,
		isTimelineElementBeingDragged,
		isTimelineElementBeingResized,
		selectedElement,
		timelineTracks
	} from '../../../stores/store';
	import { getTimelineDropTarget } from '$lib/utils/timeline-drop.utils';
	import { dropTimelineElement } from '$lib/utils/drop-timeline-element-handler.utils';
	import { MediaType } from '$lib/interfaces/Media';
	import {
		getNextLeftElementEndTime,
		getNextRightElementStartTime,
		getTimelineTracksBoundingRect
	} from '$lib/utils/timeline.utils';
	import TimelineFilmstrip from './TimelineFilmstrip.svelte';
	import { getTimelineElementSpeed } from '$lib/utils/timeline-settings.utils';
	import { runTimelineEdit, timelineHistory } from '$lib/utils/timeline-history.utils';
	import { getTimelineTextLabel } from '$lib/utils/text-overlay.utils';

	export let element: ITimelineElement = {} as ITimelineElement;
	export let elementIndex: number;
	export let rowIndex: number;

	$: isSelected = $selectedElement.elementId === element.elementId;
	$: textLabel =
		element.type === TEXT_ELEMENT_TYPE
			? getTimelineTextLabel(element.settings.text, element.settings.textCase)
			: '';

	let trim:
		| {
				pointerId: number;
				side: TimelineElementResizeSide;
				startX: number;
				neighbor?: number;
		  }
		| undefined;
	let draft: ITimelineElement | undefined;

	// while shortening media, clip the existing strip to avoid resizing its contents
	$: crop =
		draft &&
		draft.duration < element.duration &&
		(element.type === MediaType.Video || element.type === MediaType.Audio)
			? draft
			: undefined;
	$: visible = crop ? element : draft ?? element;
	$: pixelsPerMs = $currentTimelineScale / CONSTS.secondsMultiplier;
	$: cropLeft = crop ? (crop.playbackStartTime - element.playbackStartTime) * pixelsPerMs : 0;
	$: cropRight = crop && !cropLeft ? (element.duration - crop.duration) * pixelsPerMs : 0;
	// leave space for the selection outline, including fractional vertical positions
	$: clipPath = crop
		? `inset(-2px ${cropRight - 1}px -2px ${cropLeft - 1}px round 6px)`
		: undefined;

	$: start = visible.playbackStartTime * pixelsPerMs;
	$: elementWidth = visible.duration * pixelsPerMs;
	$: speed = getTimelineElementSpeed(element);
	$: svgFullWidth = Math.round(((element.maxDuration ?? element.duration) / speed) * pixelsPerMs);
	$: svgLeftTrim = Math.round((visible.trimFromStart / speed) * pixelsPerMs);

	let drag:
		| {
				pointerId: number;
				x: number;
				y: number;
				top: number;
				rows: number;
				target?: ITimelineDraggedElementHover;
		  }
		| undefined;
	let dx = 0;
	let dy = 0;
	let isHovering = false;

	onDestroy(cancelTrim);
	onDestroy(cancelDrag);

	function beginDrag(event: PointerEvent) {
		if (
			!onlyPrimaryButtonClicked(event) ||
			get(isTimelineElementBeingDragged) ||
			get(isTimelineElementBeingResized) ||
			get(isThumbBeingDragged)
		) {
			return;
		}

		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		drag = {
			pointerId: event.pointerId,
			x: event.clientX + get(horizontalScroll),
			y: event.clientY + get(verticalScroll),
			top: getTimelineTracksBoundingRect().top + get(verticalScroll),
			rows: get(timelineTracks).length
		};
		isTimelineElementBeingDragged.set(true);
		selectedElement.set({ elementType: element.type, elementId: element.elementId });
	}

	function updateDrag(event: PointerEvent) {
		if (!drag || drag.pointerId !== event.pointerId) return;
		const x = event.clientX + get(horizontalScroll) - drag.x;
		const y = event.clientY + get(verticalScroll) - drag.y;
		if (!drag.target && Math.max(Math.abs(x), Math.abs(y)) < CONSTS.timelineElementThreshold) {
			return;
		}

		dx = x;
		dy = y;
		drag.target = getTimelineDropTarget(
			start + dx,
			drag.y + dy - drag.top,
			elementWidth,
			drag.rows
		);
		draggedElementHover.set(drag.target);
	}

	function cancelDrag() {
		if (!drag) return;
		drag = undefined;
		dx = 0;
		dy = 0;
		draggedElementHover.set(null);
		isTimelineElementBeingDragged.set(false);
	}

	function commitDrag(event: PointerEvent) {
		if (!drag || drag.pointerId !== event.pointerId) return;

		// the release can arrive before another pointermove
		updateDrag(event);
		const target = drag.target;
		cancelDrag();
		if (target) dropTimelineElement(element, rowIndex, target);
	}

	function beginTrim(event: PointerEvent, side: TimelineElementResizeSide) {
		if (
			!onlyPrimaryButtonClicked(event) ||
			$isTimelineElementBeingDragged ||
			get(isThumbBeingDragged) ||
			get(isTimelineElementBeingResized)
		) {
			return;
		}

		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
		selectedElement.set({ elementId: element.elementId, elementType: element.type });
		if (!timelineHistory.begin()) return;

		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		isTimelineElementBeingResized.set(true);
		trim = {
			pointerId: event.pointerId,
			startX: event.clientX,
			side,
			neighbor:
				side === TimelineElementResizeSide.LEFT
					? getNextLeftElementEndTime(rowIndex, elementIndex)
					: getNextRightElementStartTime(rowIndex, elementIndex)
		};
	}

	function updateTrim(event: PointerEvent) {
		if (!trim || event.pointerId !== trim.pointerId) return;

		const delta = convertPxToMs(event.clientX - trim.startX);
		draft = trimTimelineElement(element, trim.side, delta, trim.neighbor);
	}

	function resetTrim() {
		trim = undefined;
		draft = undefined;
		isTimelineElementBeingResized.set(false);
	}

	function commitTrim(event: PointerEvent) {
		if (!trim || event.pointerId !== trim.pointerId) return;

		updateTrim(event);
		const next = draft;
		resetTrim();
		if (next && next !== element) {
			runTimelineEdit(() =>
				timelineTracks.update((tracks) =>
					tracks.map((track, index) =>
						index === rowIndex
							? {
									...track,
									elements: track.elements.map((item) => (item === element ? next : item))
							  }
							: track
					)
				)
			);
		}
		timelineHistory.commit();
	}

	function cancelTrim() {
		if (!trim) return;

		resetTrim();
		timelineHistory.cancel();
	}
</script>

<!-- #region drag element -->
<div
	class="timeline-row-element mr-5 rounded cursor-grab absolute"
	class:bg-background-timeline-row-element={element.type !== MediaType.Audio &&
		element.type !== TEXT_ELEMENT_TYPE}
	class:bg-background-timeline-row-element-audio={element.type === MediaType.Audio}
	class:text-clip={element.type === TEXT_ELEMENT_TYPE}
	class:is-linked-hover={element.type === TEXT_ELEMENT_TYPE &&
		$hoveredTextClipId === element.elementId}
	style:height="{CONSTS.timelineRowElementHeight}px"
	style:width="{elementWidth}px"
	style:transform="translate3d({start + dx}px, {dy}px, 0)"
	style:clip-path={clipPath}
	style:z-index={drag ? '50' : 'auto'}
	data-element-el-index={elementIndex}
	data-element-row-index={rowIndex}
	data-element-offset={element.playbackStartTime}
	data-element-id={element.elementId}
	title={element.type === TEXT_ELEMENT_TYPE ? textLabel : undefined}
	on:mouseenter={() => (isHovering = true)}
	on:mouseleave={() => (isHovering = false)}
	role="none"
>
	<div
		class="absolute rounded outline outline-2 outline-hover-outline inset-[1px]"
		style="opacity: {isSelected ? '1' : '0'};"
	></div>

	<div
		class="timeline-row-element-drag-area w-[calc(100%-16px)] h-full absolute left-2 touch-none"
		on:pointerdown|stopPropagation|preventDefault={beginDrag}
		on:pointermove={updateDrag}
		on:pointerup={commitDrag}
		on:pointercancel={cancelDrag}
		on:lostpointercapture={cancelDrag}
		role="none"
	></div>

	<div class="image-container h-full w-full relative pointer-events-none">
		{#if element.type === TEXT_ELEMENT_TYPE}
			<div
				class="h-full w-full overflow-hidden px-3 flex items-center text-xs font-medium text-text-highlight"
			>
				{#if elementWidth >= 148}
					<span class="type-icon" aria-hidden="true">T</span>
				{/if}
				<span class="truncate">{textLabel}</span>
			</div>
		{:else if element.type === MediaType.Audio}
			<div
				class="overflow-hidden relative h-full w-full rounded"
				style="
					--fullWidth: {svgFullWidth}px;
					--leftTrim: -{svgLeftTrim}px;
				"
			>
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				{@html element.timelineImage}
			</div>
		{:else if element.type === MediaType.Video && element.timelineFrames && element.timelineFrames.length > 0}
			<TimelineFilmstrip
				{element}
				sourceStart={CONSTS.timelineRowOffset + start - svgLeftTrim}
				fullWidth={svgFullWidth}
				leftTrim={svgLeftTrim}
			/>
		{:else}
			<div
				class="image absolute left-0 top-0 w-full h-full pointer-events-none bg-repeat-x rounded"
				style="
					--imageUrl: url({element.timelineImage});
					background-size: auto 100%;
				"
			></div>
		{/if}
	</div>

	<!-- element handles to resize an element -->
	{#if (trim || isSelected || isHovering) && !$isTimelineElementBeingDragged}
		{#each [TimelineElementResizeSide.LEFT, TimelineElementResizeSide.RIGHT] as side}
			<div
				class="timeline-row-element-handle absolute top-0 h-full z-50 bg-accent-color w-2 cursor-ew-resize touch-none"
				class:trim-start={cropLeft > 0 && side === TimelineElementResizeSide.LEFT}
				class:trim-end={cropRight > 0 && side === TimelineElementResizeSide.RIGHT}
				style:transform={crop
					? `translateX(${side === TimelineElementResizeSide.LEFT ? cropLeft : -cropRight}px)`
					: undefined}
				class:left-0={side === TimelineElementResizeSide.LEFT}
				class:rounded-l={side === TimelineElementResizeSide.LEFT}
				class:right-0={side === TimelineElementResizeSide.RIGHT}
				class:rounded-r={side === TimelineElementResizeSide.RIGHT}
				on:pointerdown|stopPropagation|preventDefault={(event) => beginTrim(event, side)}
				on:pointermove={updateTrim}
				on:pointerup={commitTrim}
				on:pointercancel={cancelTrim}
				on:lostpointercapture={cancelTrim}
				role="button"
				tabindex="0"
			></div>
		{/each}
	{/if}
</div>

<style lang="postcss">
	.trim-start {
		box-shadow: -1px 0 theme(colors.hover-outline);
	}

	.trim-end {
		box-shadow: 1px 0 theme(colors.hover-outline);
	}

	.text-clip {
		background-color: theme(colors.background-timeline-text);
	}

	.text-clip:hover {
		background-color: theme(colors.background-timeline-text-hover);
	}

	.type-icon {
		color: theme(colors.timeline-text-outline);
		font:
			bold 15px Georgia,
			serif;
		margin-right: 6px;
	}

	.is-linked-hover {
		outline: 2px solid theme(colors.timeline-text-outline);
		outline-offset: -2px;
	}

	.image {
		background-image: var(--imageUrl);
		background-repeat: repeat-x; /* repeat horizontally */
	}

	:global(.element-waveform) {
		width: var(--fullWidth) !important;
		position: absolute;
		left: var(--leftTrim);
	}
</style>
