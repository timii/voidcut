import { get } from 'svelte/store';
import { beforeEach, describe, expect, it } from 'vitest';
import {
	TEXT_ELEMENT_TYPE,
	type ITextTimelineElement,
	type ITimelineTrack
} from '$lib/interfaces/Timeline';
import { selectedElement, timelineTracks } from '../../../stores/store';
import { timelineHistory } from '../timeline-history.utils';

function track(trackId: string): ITimelineTrack {
	return { trackId, elements: [] };
}

beforeEach(() => {
	timelineTracks.set([]);
	selectedElement.set({ elementId: '' });
	timelineHistory.reset();
});

describe('timelineHistory', () => {
	it('restores timeline tracks and the selection captured with an edit', () => {
		const originalTracks = [track('original')];
		timelineTracks.set(originalTracks);
		selectedElement.set({ elementId: 'selected' });

		timelineHistory.run(() => {
			timelineTracks.set([track('changed')]);
			selectedElement.set({ elementId: '' });
		});

		expect(timelineHistory.undo()).toBe(true);
		expect(get(timelineTracks)).toBe(originalTracks);
		expect(get(selectedElement)).toEqual({ elementId: 'selected' });
	});

	it('does not record selection-only changes', () => {
		selectedElement.set({ elementId: 'before' });

		timelineHistory.run(() => selectedElement.set({ elementId: 'after' }));

		expect(timelineHistory.undo()).toBe(false);
		expect(get(selectedElement)).toEqual({ elementId: 'after' });
	});

	it('does not record structurally equivalent timeline arrays', () => {
		timelineTracks.set([track('same')]);

		timelineHistory.run(() => timelineTracks.set([{ trackId: 'same', elements: [] }]));

		expect(timelineHistory.undo()).toBe(false);
	});

	it('records text setting changes and restores the full text element', () => {
		const text: ITextTimelineElement = {
			elementId: 'text-1',
			type: TEXT_ELEMENT_TYPE,
			duration: 3000,
			maxDuration: undefined,
			playbackStartTime: 500,
			trimFromStart: 0,
			trimFromEnd: 0,
			settings: {
				text: 'Before',
				fontSize: 64,
				fontWeight: 500,
				lineHeight: 1.2,
				letterSpacing: 0,
				textAlign: 'center',
				underline: false,
				italic: false,
				textCase: 'normal',
				textColor: '#ffffff',
				backgroundColor: null,
				borderRadius: 0,
				opacity: 1,
				x: 0.25,
				y: 0.4,
				width: 0.5,
				height: 0.2
			}
		};
		timelineTracks.set([{ trackId: 'text-track', elements: [text] }]);

		timelineHistory.run(() => {
			timelineTracks.set([
				{
					trackId: 'text-track',
					elements: [{ ...text, settings: { ...text.settings, text: 'After' } }]
				}
			]);
		});

		expect(timelineHistory.undo()).toBe(true);
		expect(get(timelineTracks)).toEqual([{ trackId: 'text-track', elements: [text] }]);
	});
});
