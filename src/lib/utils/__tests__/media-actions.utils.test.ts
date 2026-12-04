import { get } from 'svelte/store';
import { beforeEach, describe, expect, it } from 'vitest';
import { MediaType, type IMedia } from '$lib/interfaces/Media';
import type { ITextTimelineElement, ITimelineElement } from '$lib/interfaces/Timeline';
import { TEXT_ELEMENT_TYPE } from '$lib/interfaces/Timeline';
import { availableMedia, selectedElement, timelineTracks } from '../../../stores/store';
import { deleteMediaFromProject } from '../media-actions.utils';
import { timelineHistory } from '../timeline-history.utils';
import { getDefaultTimelineElementSettings } from '../timeline-settings.utils';

const media: IMedia = {
	mediaId: 'media',
	name: 'image.png',
	type: MediaType.Image,
	loaded: true,
	previewImage: 'preview',
	src: 'source'
};

const element: ITimelineElement = {
	elementId: 'element',
	mediaId: media.mediaId,
	mediaName: media.name,
	mediaImage: media.previewImage,
	type: MediaType.Image,
	duration: 1000,
	maxDuration: undefined,
	playbackStartTime: 0,
	trimFromStart: 0,
	trimFromEnd: 0,
	settings: { flipHorizontal: false, flipVertical: false, opacity: 1, scaleMode: 'fit' }
};

beforeEach(() => {
	availableMedia.set([media]);
	timelineTracks.set([{ trackId: 'track', elements: [element] }]);
	selectedElement.set({ elementId: element.elementId, elementType: MediaType.Image });
	timelineHistory.reset();
});

describe('deleteMediaFromProject', () => {
	it('removes source media and clips, clears selection, and resets history', () => {
		timelineHistory.run(() => timelineTracks.set([{ trackId: 'changed', elements: [element] }]));

		expect(deleteMediaFromProject(media.mediaId)).toBe(true);
		expect(get(availableMedia)).toEqual([]);
		expect(get(timelineTracks)).toEqual([]);
		expect(get(selectedElement)).toEqual({ elementId: '', elementType: undefined });
		expect(timelineHistory.undo()).toBe(false);
	});

	it('preserves text elements on a mixed track', () => {
		const text: ITextTimelineElement = {
			elementId: 'text',
			type: TEXT_ELEMENT_TYPE,
			duration: 1000,
			maxDuration: undefined,
			playbackStartTime: 1000,
			trimFromStart: 0,
			trimFromEnd: 0,
			settings: getDefaultTimelineElementSettings(TEXT_ELEMENT_TYPE)
		};
		timelineTracks.set([{ trackId: 'track', elements: [element, text] }]);

		deleteMediaFromProject(media.mediaId);

		expect(get(timelineTracks)).toEqual([{ trackId: 'track', elements: [text] }]);
	});
});
