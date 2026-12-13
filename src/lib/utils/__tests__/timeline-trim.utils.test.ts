import { describe, expect, it } from 'vitest';
import { MediaType } from '$lib/interfaces/Media';
import { TimelineElementResizeSide, type IMediaTimelineElement } from '$lib/interfaces/Timeline';
import { trimTimelineElement } from '../timeline-trim.utils';

const { LEFT, RIGHT } = TimelineElementResizeSide;
const clip: IMediaTimelineElement = {
	elementId: 'clip',
	mediaId: 'audio',
	mediaName: 'audio.wav',
	mediaImage: '',
	type: MediaType.Audio,
	playbackStartTime: 1200,
	duration: 3000,
	maxDuration: 8000,
	trimFromStart: 1200,
	trimFromEnd: 800,
	settings: { volume: 1, fadeInMs: 0, fadeOutMs: 0, speed: 2 }
};

describe('timeline trim', () => {
	it('keeps the opposite edge fixed and measures source trims at playback speed', () => {
		expect(trimTimelineElement(clip, LEFT, 250)).toMatchObject({
			playbackStartTime: 1450,
			duration: 2750,
			trimFromStart: 1700,
			trimFromEnd: 800
		});
		expect(trimTimelineElement(clip, RIGHT, -250)).toMatchObject({
			playbackStartTime: 1200,
			duration: 2750,
			trimFromStart: 1200,
			trimFromEnd: 1300
		});
	});

	it('clamps both edges at neighbors, available source and minimum duration', () => {
		expect(trimTimelineElement(clip, LEFT, -5000, 1000).playbackStartTime).toBe(1000);
		expect(trimTimelineElement(clip, RIGHT, 5000, 4300).duration).toBe(3100);
		expect(trimTimelineElement(clip, LEFT, -5000)).toMatchObject({
			duration: 3600,
			trimFromStart: 0
		});
		expect(trimTimelineElement(clip, RIGHT, 5000)).toMatchObject({
			duration: 3400,
			trimFromEnd: 0
		});
		expect(trimTimelineElement(clip, LEFT, 5000)).toMatchObject({
			playbackStartTime: 3700,
			duration: 500
		});
		expect(trimTimelineElement(clip, RIGHT, -5000).duration).toBe(500);
		expect(trimTimelineElement(clip, RIGHT, 0)).toBe(clip);
	});

	it('allows images to grow to time zero without changing source trims', () => {
		const image = {
			...clip,
			type: MediaType.Image,
			maxDuration: undefined,
			trimFromStart: 0,
			trimFromEnd: 0
		};
		expect(trimTimelineElement(image, LEFT, -5000)).toMatchObject({
			playbackStartTime: 0,
			duration: 4200,
			trimFromStart: 0
		});
		expect(trimTimelineElement(image, RIGHT, 5000).duration).toBe(8000);
	});
});
