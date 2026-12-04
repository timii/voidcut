import { MediaType } from '$lib/interfaces/Media';
import { PreviewAspectRatio } from '$lib/interfaces/Player';
import type {
	IAudioTimelineElementSettings,
	IImageTimelineElementSettings,
	IMediaTimelineElement,
	MediaTimelineElementSettings,
	ITimelineElement,
	ITimelineTrack,
	ITextTimelineElementSettings,
	IVideoTimelineElementSettings,
	TextAlignment,
	TextCase,
	TimelineElementType,
	TimelineElementScaleMode,
	TimelineElementSettings,
	TimelineElementSpeed
} from '$lib/interfaces/Timeline';
import { TEXT_ELEMENT_TYPE } from '$lib/interfaces/Timeline';
import { CONSTS } from './consts';

export const TIMELINE_SPEED_PRESETS: TimelineElementSpeed[] = [0.5, 0.75, 1, 1.25, 1.5, 2];
export const DEFAULT_IMAGE_DURATION_MS = 3000;
export const IMAGE_DURATION_PRESETS_MS = [1000, 3000, 5000, 10000];
export const MAX_VOLUME = 2;
export const MIN_SETTING_VALUE = 0;
export const MAX_OPACITY = 1;
export const MIN_TEXT_GEOMETRY = 0.02;

const DEFAULT_TEXT_SETTINGS: ITextTimelineElementSettings = {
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
};

export function getDefaultTimelineElementSettings(type: MediaType): MediaTimelineElementSettings;
export function getDefaultTimelineElementSettings(
	type: typeof TEXT_ELEMENT_TYPE
): ITextTimelineElementSettings;
export function getDefaultTimelineElementSettings(
	type: TimelineElementType
): TimelineElementSettings;
export function getDefaultTimelineElementSettings(
	type: TimelineElementType
): TimelineElementSettings {
	switch (type) {
		case TEXT_ELEMENT_TYPE:
			return { ...DEFAULT_TEXT_SETTINGS };
		case MediaType.Audio:
			return {
				volume: 1,
				fadeInMs: 0,
				fadeOutMs: 0,
				speed: 1
			};
		case MediaType.Video:
			return {
				flipHorizontal: false,
				flipVertical: false,
				volume: 1,
				speed: 1,
				opacity: 1,
				scaleMode: 'fit'
			};
		case MediaType.Image:
		default:
			return {
				flipHorizontal: false,
				flipVertical: false,
				opacity: 1,
				scaleMode: 'fit'
			};
	}
}

export function normalizeTimelineElementSettings(
	element: IMediaTimelineElement
): MediaTimelineElementSettings;
export function normalizeTimelineElementSettings(
	element: Extract<ITimelineElement, { type: typeof TEXT_ELEMENT_TYPE }>
): ITextTimelineElementSettings;
export function normalizeTimelineElementSettings(
	element: ITimelineElement
): TimelineElementSettings;
export function normalizeTimelineElementSettings(
	element: ITimelineElement
): TimelineElementSettings {
	const existingSettings = element.settings as Partial<TimelineElementSettings> | undefined;
	const defaults = getDefaultTimelineElementSettings(element.type);

	if (element.type === TEXT_ELEMENT_TYPE) {
		return normalizeTextSettings(
			existingSettings as Partial<ITextTimelineElementSettings> | undefined
		);
	}

	if (element.type === MediaType.Audio) {
		const settings = existingSettings as Partial<IAudioTimelineElementSettings> | undefined;
		return {
			...defaults,
			volume: clampNumber(settings?.volume, MIN_SETTING_VALUE, MAX_VOLUME, 1),
			fadeInMs: clampFade(settings?.fadeInMs, element.duration),
			fadeOutMs: clampFade(settings?.fadeOutMs, element.duration),
			speed: normalizeSpeed(settings?.speed)
		} as IAudioTimelineElementSettings;
	}

	if (element.type === MediaType.Video) {
		const settings = existingSettings as Partial<IVideoTimelineElementSettings> | undefined;
		return {
			...defaults,
			...normalizeScaleSettings(settings),
			flipHorizontal: settings?.flipHorizontal ?? false,
			flipVertical: settings?.flipVertical ?? false,
			volume: clampNumber(settings?.volume, MIN_SETTING_VALUE, MAX_VOLUME, 1),
			speed: normalizeSpeed(settings?.speed),
			opacity: clampNumber(settings?.opacity, MIN_SETTING_VALUE, MAX_OPACITY, 1)
		} as IVideoTimelineElementSettings;
	}

	const settings = existingSettings as Partial<IImageTimelineElementSettings> | undefined;
	return {
		...defaults,
		...normalizeScaleSettings(settings),
		flipHorizontal: settings?.flipHorizontal ?? false,
		flipVertical: settings?.flipVertical ?? false,
		opacity: clampNumber(settings?.opacity, MIN_SETTING_VALUE, MAX_OPACITY, 1)
	} as IImageTimelineElementSettings;
}

export function normalizeTimelineElement(element: ITimelineElement): ITimelineElement {
	if (element.type === TEXT_ELEMENT_TYPE) {
		return { ...element, settings: normalizeTimelineElementSettings(element) };
	}
	return { ...element, settings: normalizeTimelineElementSettings(element) };
}

export function normalizeTimelineTracks(tracks: ITimelineTrack[]): ITimelineTrack[] {
	return tracks.map((track) => ({
		...track,
		elements: track.elements.map(normalizeTimelineElement)
	}));
}

export function getTimelineElementSpeed(element: ITimelineElement): TimelineElementSpeed {
	if (element.type === MediaType.Image || element.type === TEXT_ELEMENT_TYPE) {
		return 1;
	}

	const settings = normalizeTimelineElementSettings(element) as
		| IAudioTimelineElementSettings
		| IVideoTimelineElementSettings;
	return settings.speed;
}

export function elementUsesSourceTiming(element: ITimelineElement): boolean {
	return element.type === MediaType.Audio || element.type === MediaType.Video;
}

export function getSourceSegmentDuration(element: ITimelineElement): number {
	if (element.type === MediaType.Image || element.type === TEXT_ELEMENT_TYPE) {
		return element.duration;
	}

	// media speed changes timeline length, but trim values stay in source-media milliseconds
	if (element.maxDuration !== undefined) {
		return Math.max(0, element.maxDuration - element.trimFromStart - element.trimFromEnd);
	}

	return element.duration * getTimelineElementSpeed(element);
}

export function getTimelineDurationForSpeed(
	element: ITimelineElement,
	speed: TimelineElementSpeed
): number {
	return Math.max(
		CONSTS.timelineElementMinWidthMs,
		Math.round(getSourceSegmentDuration(element) / speed)
	);
}

export function elementCanUseDuration(
	tracks: ITimelineTrack[],
	rowIndex: number,
	elementIndex: number,
	duration: number
): boolean {
	const element = tracks[rowIndex]?.elements[elementIndex];
	const nextElement = tracks[rowIndex]?.elements[elementIndex + 1];

	if (!element) {
		return false;
	}

	if (duration < CONSTS.timelineElementMinWidthMs) {
		return false;
	}

	if (!nextElement) {
		return true;
	}

	return element.playbackStartTime + duration <= nextElement.playbackStartTime;
}

export function clampFade(value: number | undefined, duration: number): number {
	return clampNumber(value, MIN_SETTING_VALUE, duration, 0);
}

export function clampNumber(
	value: number | undefined,
	min: number,
	max: number,
	fallback: number
): number {
	const normalized = value === undefined || !Number.isFinite(value) ? fallback : value;
	return Math.max(min, Math.min(max, normalized));
}

function normalizeSpeed(value: number | undefined): TimelineElementSpeed {
	return TIMELINE_SPEED_PRESETS.includes(value as TimelineElementSpeed)
		? (value as TimelineElementSpeed)
		: 1;
}

function normalizeScaleSettings(
	settings:
		| {
				scaleMode?: unknown;
				cropAspectRatio?: unknown;
		  }
		| undefined
): {
	scaleMode: TimelineElementScaleMode;
	cropAspectRatio?: PreviewAspectRatio;
} {
	if (settings?.scaleMode === 'crop' && isPreviewAspectRatio(settings.cropAspectRatio)) {
		return {
			scaleMode: 'crop',
			cropAspectRatio: settings.cropAspectRatio
		};
	}

	// legacy or incomplete crop settings fall back to fit
	return { scaleMode: settings?.scaleMode === 'fill' ? 'fill' : 'fit' };
}

function isPreviewAspectRatio(value: unknown): value is PreviewAspectRatio {
	return Object.values(PreviewAspectRatio).some((aspectRatio) => aspectRatio === value);
}

function normalizeTextSettings(
	settings: Partial<ITextTimelineElementSettings> | undefined
): ITextTimelineElementSettings {
	const width = clampNumber(settings?.width, MIN_TEXT_GEOMETRY, 1, DEFAULT_TEXT_SETTINGS.width);
	const height = clampNumber(settings?.height, MIN_TEXT_GEOMETRY, 1, DEFAULT_TEXT_SETTINGS.height);

	return {
		text: typeof settings?.text === 'string' ? settings.text : DEFAULT_TEXT_SETTINGS.text,
		fontSize: clampNumber(settings?.fontSize, 8, 300, DEFAULT_TEXT_SETTINGS.fontSize),
		fontWeight: normalizeFontWeight(settings?.fontWeight),
		lineHeight: clampNumber(settings?.lineHeight, 0.8, 3, DEFAULT_TEXT_SETTINGS.lineHeight),
		letterSpacing: clampNumber(
			settings?.letterSpacing,
			-20,
			100,
			DEFAULT_TEXT_SETTINGS.letterSpacing
		),
		textAlign: normalizeTextAlignment(settings?.textAlign),
		underline: typeof settings?.underline === 'boolean' ? settings.underline : false,
		italic: typeof settings?.italic === 'boolean' ? settings.italic : false,
		textCase: normalizeTextCase(settings?.textCase),
		textColor:
			typeof settings?.textColor === 'string'
				? settings.textColor
				: DEFAULT_TEXT_SETTINGS.textColor,
		backgroundColor:
			typeof settings?.backgroundColor === 'string' || settings?.backgroundColor === null
				? settings.backgroundColor
				: null,
		borderRadius: Math.max(0, finiteNumber(settings?.borderRadius, 0)),
		opacity: clampNumber(settings?.opacity, 0, 1, DEFAULT_TEXT_SETTINGS.opacity),
		x: clampNumber(settings?.x, 0, 1 - width, DEFAULT_TEXT_SETTINGS.x),
		y: clampNumber(settings?.y, 0, 1 - height, DEFAULT_TEXT_SETTINGS.y),
		width,
		height
	};
}

function finiteNumber(value: number | undefined, fallback: number): number {
	return value === undefined || !Number.isFinite(value) ? fallback : value;
}

function normalizeFontWeight(value: number | undefined): number {
	const clamped = clampNumber(value, 100, 900, DEFAULT_TEXT_SETTINGS.fontWeight);
	return Math.round(clamped / 100) * 100;
}

function normalizeTextAlignment(value: unknown): TextAlignment {
	return value === 'left' || value === 'right' || value === 'center' ? value : 'center';
}

function normalizeTextCase(value: unknown): TextCase {
	return value === 'capitalize' || value === 'uppercase' || value === 'normal' ? value : 'normal';
}
