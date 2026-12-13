import { TimelineElementResizeSide, type ITimelineElement } from '$lib/interfaces/Timeline';
import { CONSTS } from './consts';
import { elementUsesSourceTiming, getTimelineElementSpeed } from './timeline-settings.utils';

// always measure from pointer-down so rounding and overshooting a bound cannot move the fixed edge
export function trimTimelineElement(
	element: ITimelineElement,
	side: TimelineElementResizeSide,
	deltaMs: number,
	neighbor?: number
): ITimelineElement {
	const left = side === TimelineElementResizeSide.LEFT;
	const source = elementUsesSourceTiming(element);
	const speed = getTimelineElementSpeed(element);
	const trim = left ? element.trimFromStart : element.trimFromEnd;
	const end = element.playbackStartTime + element.duration;
	const space = left ? element.playbackStartTime - (neighbor ?? 0) : (neighbor ?? Infinity) - end;
	const available = source ? Math.round(trim / speed) : Infinity;
	const minChange = Math.min(0, CONSTS.timelineElementMinWidthMs - element.duration);
	const maxChange = Math.max(0, Math.min(space, available));
	const change = Math.max(minChange, Math.min(left ? -deltaMs : deltaMs, maxChange));
	if (!change) return element;

	const nextTrim = source ? Math.max(0, trim - Math.round(change * speed)) : trim;
	return {
		...element,
		duration: element.duration + change,
		playbackStartTime: left ? element.playbackStartTime - change : element.playbackStartTime,
		trimFromStart: left ? nextTrim : element.trimFromStart,
		trimFromEnd: left ? element.trimFromEnd : nextTrim
	};
}
