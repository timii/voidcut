import { describe, expect, it } from 'vitest';
import { MediaType } from '$lib/interfaces/Media';
import { PreviewAspectRatio } from '$lib/interfaces/Player';
import type { ITimelineElement, MediaTimelineElementSettings } from '$lib/interfaces/Timeline';
import {
	TEXT_ELEMENT_TYPE,
	type ITextTimelineElement,
	type ITextTimelineElementSettings
} from '$lib/interfaces/Timeline';
import {
	getDefaultTimelineElementSettings,
	getSourceSegmentDuration,
	getTimelineElementSpeed,
	elementUsesSourceTiming,
	normalizeTimelineElementSettings,
	normalizeTimelineTracks
} from '../timeline-settings.utils';

function makeElement(type: MediaType, settings: MediaTimelineElementSettings): ITimelineElement {
	return {
		elementId: 'element-1',
		mediaId: 'media-1',
		mediaName: 'media',
		mediaImage: 'preview.png',
		type,
		duration: 3000,
		maxDuration: undefined,
		playbackStartTime: 0,
		trimFromStart: 0,
		trimFromEnd: 0,
		settings
	};
}

function asTimelineSettings(settings: unknown): MediaTimelineElementSettings {
	return settings as MediaTimelineElementSettings;
}

describe('timeline element scale settings', () => {
	it.each([MediaType.Image, MediaType.Video])(
		'defaults new %s elements to fit without a crop ratio',
		(type) => {
			expect(getDefaultTimelineElementSettings(type)).toMatchObject({ scaleMode: 'fit' });
			expect(getDefaultTimelineElementSettings(type)).not.toHaveProperty('cropAspectRatio');
		}
	);

	it.each([MediaType.Image, MediaType.Video])(
		'preserves valid crop settings for %s elements',
		(type) => {
			const defaults = getDefaultTimelineElementSettings(type);
			const element = makeElement(
				type,
				asTimelineSettings({
					...defaults,
					scaleMode: 'crop',
					cropAspectRatio: PreviewAspectRatio.E9_16
				})
			);

			expect(normalizeTimelineElementSettings(element)).toMatchObject({
				scaleMode: 'crop',
				cropAspectRatio: PreviewAspectRatio.E9_16
			});
		}
	);

	it.each(['fit', 'fill'] as const)('removes the crop ratio from %s settings', (scaleMode) => {
		const element = makeElement(
			MediaType.Image,
			asTimelineSettings({
				flipHorizontal: false,
				flipVertical: false,
				opacity: 1,
				scaleMode,
				cropAspectRatio: PreviewAspectRatio.E1_1
			})
		);

		const settings = normalizeTimelineElementSettings(element);

		expect(settings).toMatchObject({ scaleMode });
		expect(settings).not.toHaveProperty('cropAspectRatio');
	});

	it.each([
		['an unknown mode', { scaleMode: 'stretch' }],
		['crop without a ratio', { scaleMode: 'crop' }],
		['crop with an unsupported ratio', { scaleMode: 'crop', cropAspectRatio: '3/2' }],
		['legacy settings', {}]
	])('normalizes %s to fit', (_label, scaleSettings) => {
		const element = makeElement(
			MediaType.Video,
			asTimelineSettings({
				flipHorizontal: false,
				flipVertical: false,
				volume: 1,
				speed: 1,
				opacity: 1,
				...scaleSettings
			})
		);

		const settings = normalizeTimelineElementSettings(element);

		expect(settings).toMatchObject({ scaleMode: 'fit' });
		expect(settings).not.toHaveProperty('cropAspectRatio');
	});

	it('leaves audio settings unchanged', () => {
		const defaults = getDefaultTimelineElementSettings(MediaType.Audio);
		const element = makeElement(MediaType.Audio, defaults);

		expect(normalizeTimelineElementSettings(element)).toEqual(defaults);
		expect(defaults).not.toHaveProperty('scaleMode');
		expect(defaults).not.toHaveProperty('cropAspectRatio');
	});
});

describe('text timeline element settings', () => {
	it('provides the text overlay defaults', () => {
		expect(getDefaultTimelineElementSettings(TEXT_ELEMENT_TYPE)).toEqual({
			text: 'Text',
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
		});
	});

	it('normalizes malformed values and keeps geometry in frame', () => {
		const element: ITextTimelineElement = {
			elementId: 'text-1',
			type: TEXT_ELEMENT_TYPE,
			duration: 3000,
			maxDuration: undefined,
			playbackStartTime: 0,
			trimFromStart: 0,
			trimFromEnd: 0,
			settings: {
				text: 42,
				fontSize: 999,
				fontWeight: 555,
				lineHeight: 0,
				letterSpacing: -99,
				textAlign: 'middle',
				underline: 'yes',
				italic: 1,
				textCase: 'smallcaps',
				textColor: 123,
				backgroundColor: false,
				borderRadius: -5,
				opacity: 2,
				x: 0.99,
				y: -1,
				width: 0.001,
				height: 2
			} as unknown as ITextTimelineElementSettings
		};

		expect(normalizeTimelineElementSettings(element)).toEqual({
			text: 'Text',
			fontSize: 300,
			fontWeight: 600,
			lineHeight: 0.8,
			letterSpacing: -20,
			textAlign: 'center',
			underline: false,
			italic: false,
			textCase: 'normal',
			textColor: '#ffffff',
			backgroundColor: null,
			borderRadius: 0,
			opacity: 1,
			x: 0.98,
			y: 0,
			width: 0.02,
			height: 1
		});
	});

	it('treats text as fixed-speed media with unlimited source duration', () => {
		const settings = getDefaultTimelineElementSettings(
			TEXT_ELEMENT_TYPE
		) as ITextTimelineElementSettings;
		const element: ITextTimelineElement = {
			elementId: 'text-1',
			type: TEXT_ELEMENT_TYPE,
			duration: 4200,
			maxDuration: undefined,
			playbackStartTime: 0,
			trimFromStart: 0,
			trimFromEnd: 0,
			settings
		};

		expect(normalizeTimelineElementSettings(element)).toEqual(settings);
		expect(getTimelineElementSpeed(element)).toBe(1);
		expect(getSourceSegmentDuration(element)).toBe(4200);
	});

	it('clamps fallback positions when the box fills the frame', () => {
		const element: ITextTimelineElement = {
			elementId: 'text-1',
			type: TEXT_ELEMENT_TYPE,
			duration: 3000,
			maxDuration: undefined,
			playbackStartTime: 0,
			trimFromStart: 0,
			trimFromEnd: 0,
			settings: { width: 1, height: 1 } as ITextTimelineElementSettings
		};

		expect(normalizeTimelineElementSettings(element)).toMatchObject({ x: 0, y: 0 });
	});

	it('preserves valid text settings while normalizing restored tracks', () => {
		const settings: ITextTimelineElementSettings = {
			text: 'Saved caption',
			fontSize: 80,
			fontWeight: 700,
			lineHeight: 1.5,
			letterSpacing: 4,
			textAlign: 'right',
			underline: true,
			italic: true,
			textCase: 'uppercase',
			textColor: '#123456',
			backgroundColor: '#abcdef',
			borderRadius: 12,
			opacity: 0.75,
			x: 0.1,
			y: 0.2,
			width: 0.6,
			height: 0.3
		};
		const element: ITextTimelineElement = {
			elementId: 'text-1',
			type: TEXT_ELEMENT_TYPE,
			duration: 3000,
			maxDuration: undefined,
			playbackStartTime: 500,
			trimFromStart: 0,
			trimFromEnd: 0,
			settings
		};

		expect(
			normalizeTimelineTracks([{ trackId: 'text-track', elements: [element] }])[0].elements[0]
		).toEqual(element);
	});
});

describe('timeline source timing', () => {
	it.each([MediaType.Audio, MediaType.Video])('treats %s as source-timed', (type) => {
		const element = makeElement(type, getDefaultTimelineElementSettings(type));

		expect(elementUsesSourceTiming(element)).toBe(true);
	});

	it('treats images and text as unbounded visuals', () => {
		const image = makeElement(MediaType.Image, getDefaultTimelineElementSettings(MediaType.Image));
		const text: ITextTimelineElement = {
			elementId: 'text-1',
			type: TEXT_ELEMENT_TYPE,
			duration: 3000,
			maxDuration: undefined,
			playbackStartTime: 0,
			trimFromStart: 0,
			trimFromEnd: 0,
			settings: getDefaultTimelineElementSettings(TEXT_ELEMENT_TYPE)
		};

		expect(elementUsesSourceTiming(image)).toBe(false);
		expect(elementUsesSourceTiming(text)).toBe(false);
	});
});
