<script lang="ts">
	import {
		type ISelectedElement,
		type ITimelineDraggedElementData,
		type ITimelineDraggedElementPosition,
		type ITimelineElement,
		TEXT_ELEMENT_TYPE,
		TimelineElementResizeSide
	} from '$lib/interfaces/Timeline';
	import { CONSTS } from '$lib/utils/consts';
	import {
		convertPxToMs,
		getRelativeMousePosition,
		onlyPrimaryButtonClicked
	} from '$lib/utils/utils';
	import { onDestroy } from 'svelte';
	import { get } from 'svelte/store';
	import { trimTimelineElement } from '$lib/utils/timeline-trim.utils';
	import {
		currentTimelineScale,
		draggedElementData,
		draggedElementPosition,
		draggedOverThreshold,
		hoveredTextClipId,
		isThumbBeingDragged,
		isTimelineElementBeingDragged,
		isTimelineElementBeingResized,
		selectedElement,
		timelineTracks
	} from '../../../stores/store';
	import { draggable } from '@neodrag/svelte';
	import type { DragEventData } from '@neodrag/svelte';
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

	$: isSelected = getSelectedElement($selectedElement);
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

	// only the active clip follows the pointer until the gesture commits
	$: visible = draft ?? element;
	$: pixelsPerMs = $currentTimelineScale / CONSTS.secondsMultiplier;
	$: start = visible.playbackStartTime * pixelsPerMs;
	$: position = { x: start, y: 0 };
	$: elementWidth = visible.duration * pixelsPerMs;
	$: speed = getTimelineElementSpeed(element);
	$: svgFullWidth = Math.round(((element.maxDuration ?? element.duration) / speed) * pixelsPerMs);
	$: svgLeftTrim = Math.round((visible.trimFromStart / speed) * pixelsPerMs);

	let dragging = false;
	let tracksElBoundRect: DOMRect;
	let mouseStartPosition:
		| undefined
		| { left: number; top: number; mouseXInEl: number; mouseYInEl: number };
	let mouseStartPositioninTimeline:
		| undefined
		| { mouseXInTimeline: number; mouseYInTimeline: number };
	let elStartPosition: undefined | { left: number; top: number };
	let isHovering = false;

	onDestroy(cancelTrim);

	function getSelectedElement(el: ISelectedElement) {
		// return if the element id in the store matches current element id
		return el.elementId === element.elementId;
	}

	// #region drag stuff
	// get the starting mouse position when starting the dragging movement
	function getMousePosition(e: MouseEvent) {
		if ($isTimelineElementBeingResized || $isThumbBeingDragged) {
			return;
		}

		if (!mouseStartPosition) {
			if (!tracksElBoundRect) {
				tracksElBoundRect = getTimelineTracksBoundingRect();
			}
			const mousePosInEl = getRelativeMousePosition(e, tracksElBoundRect);
			if (!elStartPosition) return;

			mouseStartPosition = {
				left: e.clientX,
				top: e.clientY,
				mouseXInEl: mousePosInEl.x - elStartPosition.left,
				mouseYInEl: mousePosInEl.y - elStartPosition.top
			};
			mouseStartPositioninTimeline = {
				mouseXInTimeline: mouseStartPosition.mouseXInEl + elStartPosition.left,
				mouseYInTimeline: mouseStartPosition.mouseYInEl + elStartPosition.top
			};

			isTimelineElementBeingDragged.set(true);
			dragging = true;

			if (!mouseStartPositioninTimeline) return;

			draggedElementPosition.update(
				(value) =>
					({
						...value,
						clickedX: mouseStartPositioninTimeline!.mouseXInTimeline,
						clickedY: mouseStartPositioninTimeline!.mouseYInTimeline
					}) as ITimelineDraggedElementPosition
			);
		}
	}

	// handle start of dragging an element
	function onDragStart(e: CustomEvent<DragEventData>) {
		if ($isTimelineElementBeingResized || $isThumbBeingDragged) {
			return;
		}

		isTimelineElementBeingDragged.set(true);

		// update selected element sore value with current element data
		selectedElement.set({ elementType: element.type, elementId: element.elementId });

		const curEl = e.detail.currentNode;
		const elDomRect = curEl.getBoundingClientRect();
		tracksElBoundRect = getTimelineTracksBoundingRect();

		elStartPosition = {
			left: elDomRect.left - tracksElBoundRect.left,
			top: elDomRect.top - tracksElBoundRect.top
		};

		// reset store value
		draggedElementData.set(null);
		// set values that we already know of
		draggedElementData.set({
			height: elDomRect.height,
			width: elDomRect.width,
			elementId: element.elementId,
			data: element,
			eventDetail: e.detail,
			prevTrackIndex: rowIndex,
			prevElementIndex: elementIndex
		});

		// draggedElementPosition.set(null);
		draggedElementPosition.update(
			(value) =>
				({
					...value,
					left: elStartPosition!.left,
					top: elStartPosition!.top,
					startX: e.detail.offsetX,
					startY: e.detail.offsetY
				}) as ITimelineDraggedElementPosition
		);
	}

	// handles the event while an element is being dragged
	function onDrag(e: CustomEvent<DragEventData>) {
		if (
			$isTimelineElementBeingResized ||
			$isThumbBeingDragged ||
			!elStartPosition ||
			!mouseStartPositioninTimeline
		) {
			return;
		}

		// check if we already dragged more than the threshold, if not calculate if we now dragged more than the threshold
		if (!$draggedOverThreshold) {
			const start = get(draggedElementPosition);
			if (!start) return;
			// get the new x and y offset from the dragged element
			const newOffsetX = e.detail.offsetX;
			const newOffsetY = e.detail.offsetY;

			// calculate the difference between the new offset and the starting offset
			const diffX = Math.abs(newOffsetX - start.startX);
			const diffY = Math.abs(newOffsetY - start.startY);

			// check if element is dragged more than the threshold along either the y or x axis
			const overThreshold =
				diffX >= CONSTS.timelineElementThreshold || diffY >= CONSTS.timelineElementThreshold;

			// if dragged over the threshold we update the store value
			if (overThreshold) {
				draggedOverThreshold.set(overThreshold);
				isTimelineElementBeingDragged.set(true);
			} else {
				return;
			}
		}

		draggedElementPosition.update(
			(value) =>
				({
					...value,
					left: e.detail.offsetX + CONSTS.timelineRowOffset,
					top: e.detail.offsetY + CONSTS.timelineRowOffset,
					clickedX: mouseStartPositioninTimeline!.mouseXInTimeline + e.detail.offsetX,
					clickedY: mouseStartPositioninTimeline!.mouseYInTimeline + e.detail.offsetY
				}) as ITimelineDraggedElementPosition
		);
	}

	// handles the end of dragging/dropping the element
	function onDragEnd(e: CustomEvent<DragEventData>) {
		if ($isTimelineElementBeingResized || $isThumbBeingDragged) {
			return;
		}

		// reset all variables to intial values
		dragging = false;
		// reset the drag transform even when snapping returns the original start time
		position = { x: start, y: 0 };
		isTimelineElementBeingDragged.set(false);
		mouseStartPosition = undefined;
		elStartPosition = undefined;
		draggedOverThreshold.set(false);

		const curEl = e.detail.currentNode;
		const elDomRect = curEl.getBoundingClientRect();

		// create data object that will be used in the event
		const data: ITimelineDraggedElementData = {
			height: elDomRect.height,
			width: elDomRect.width,
			elementId: element.elementId,
			data: element,
			eventDetail: e.detail,
			prevTrackIndex: rowIndex,
			prevElementIndex: elementIndex
		};

		// create and dispatch custom event with drag data in event detail
		const event = new CustomEvent(CONSTS.customEventNameDropTimelineElement, { detail: data });
		window.dispatchEvent(event);
	}
	// #endregion drag stuff

	function beginTrim(event: PointerEvent, side: TimelineElementResizeSide) {
		if (
			!onlyPrimaryButtonClicked(event) ||
			$isTimelineElementBeingDragged ||
			$isThumbBeingDragged ||
			$isTimelineElementBeingResized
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
	style="
		height: {CONSTS.timelineRowElementHeight}px;
		width: {elementWidth}px;
		z-index: {dragging ? '50' : 'auto'};

	"
	data-element-el-index={elementIndex}
	data-element-row-index={rowIndex}
	data-element-offset={element.playbackStartTime}
	data-element-id={element.elementId}
	title={element.type === TEXT_ELEMENT_TYPE ? textLabel : undefined}
	use:draggable={{
		position,
		handle: '.timeline-row-element-drag-area' // the element area that is used for dragging the element
	}}
	on:mousedown={getMousePosition}
	on:mouseenter={() => (isHovering = true)}
	on:mouseleave={() => (isHovering = false)}
	on:neodrag:start={onDragStart}
	on:neodrag={onDrag}
	on:neodrag:end={onDragEnd}
	role="none"
>
	<div
		class="absolute rounded outline outline-2 outline-hover-outline inset-[1px]"
		style="opacity: {isSelected ? '1' : '0'};"
	></div>

	<!-- only clicking and dragging on this element will allow the parent to drag, anywhere else on the parent won’t work -->
	<!-- width of the "drag-area" will be the full element - the handle sizes -->
	<div class="timeline-row-element-drag-area w-[calc(100%-16px)] h-full absolute left-2"></div>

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
