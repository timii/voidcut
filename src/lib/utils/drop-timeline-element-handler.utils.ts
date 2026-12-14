import {
	TimelineDropArea,
	type ITimelineDraggedElementHover,
	type ITimelineElement
} from '$lib/interfaces/Timeline';
import { get } from 'svelte/store';
import { timelineTracks } from '../../stores/store';
import { convertPxToMs } from './utils';
import { createTrackWithElement } from './timeline.utils';
import { resolveTimelineElementDrop } from './timeline-drop.utils';
import { runTimelineEdit } from './timeline-history.utils';

export function dropTimelineElement(
	element: ITimelineElement,
	sourceIndex: number,
	target: ITimelineDraggedElementHover
) {
	const tracks = get(timelineTracks);
	const source = tracks[sourceIndex];
	const destination = tracks[target.index];
	const onTrack = target.dropArea === TimelineDropArea.TRACK;
	const start = convertPxToMs(target.x);
	if (!source?.elements.includes(element) || (onTrack && !destination)) return;
	if (onTrack && source === destination && start === element.playbackStartTime) return;

	// preserve untouched rows and remove empty rows only after using the original indices
	const next = [...tracks];
	if (!onTrack || source !== destination) {
		next[sourceIndex] = { ...source, elements: source.elements.filter((item) => item !== element) };
	}
	if (onTrack) {
		next[target.index] = {
			...destination,
			elements: resolveTimelineElementDrop(destination.elements, element, {
				start,
				end: start + element.duration
			})
		};
	} else {
		next.splice(target.index, 0, createTrackWithElement(element));
	}

	runTimelineEdit(() => timelineTracks.set(next.filter((track) => track.elements.length)));
}
