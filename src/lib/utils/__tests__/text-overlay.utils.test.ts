import { describe, expect, it } from 'vitest';
import type {
	ITextTimelineElement,
	ITextTimelineElementSettings,
	ITimelineTrack
} from '$lib/interfaces/Timeline';
import {
	applyTextCase,
	applyTextOverlayGesture,
	getCanonicalTextFrameSize,
	getTextOverlayKeyboardDelta,
	getTimelineTextLabel,
	layoutTextOverlay,
	replaceTextElementSettings,
	renderTextOverlay,
	TextWidthCache,
	scaleTextOverlayLayout,
	type TextCanvasContext,
	type TextOverlayGeometry,
	type TextMeasure
} from '../text-overlay.utils';

const measure: TextMeasure = (text, style) => text.length * style.fontSize * 0.5;

function settings(
	overrides: Partial<ITextTimelineElementSettings> = {}
): ITextTimelineElementSettings {
	return {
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
		height: 0.2,
		...overrides
	};
}

describe('text casing', () => {
	it('supports normal, capitalize, and uppercase without changing the source', () => {
		const source = 'hello WORLD\nsecond line';

		expect(applyTextCase(source, 'normal')).toBe(source);
		expect(applyTextCase(source, 'capitalize')).toBe('Hello World\nSecond Line');
		expect(applyTextCase(source, 'uppercase')).toBe('HELLO WORLD\nSECOND LINE');
		expect(source).toBe('hello WORLD\nsecond line');
	});

	it('creates a single-line timeline label with an empty fallback', () => {
		expect(getTimelineTextLabel('hello\n  WORLD', 'capitalize')).toBe('Hello World');
		expect(getTimelineTextLabel('  \n\t', 'uppercase')).toBe('Empty text');
	});
});

describe('text layout', () => {
	it('preserves explicit newlines and wraps words', () => {
		const layout = layoutTextOverlay(
			settings({ text: 'one two\nthree four', fontSize: 100, width: 0.25, height: 1, x: 0 }),
			1,
			measure
		);

		expect(layout.lines.map((line) => line.text)).toEqual(['one', 'two', 'three', 'four']);
	});

	it('splits a word that is wider than the box', () => {
		const layout = layoutTextOverlay(
			settings({ text: 'abcdefgh', fontSize: 100, width: 0.2, height: 1, x: 0 }),
			1,
			measure
		);

		expect(layout.lines.map((line) => line.text)).toEqual(['abcd', 'efgh']);
	});

	it('keeps joined emoji graphemes intact when splitting long words', () => {
		const layout = layoutTextOverlay(
			settings({ text: '👩‍💻👩‍💻', fontSize: 100, width: 0.18, height: 1, x: 0 }),
			1,
			measure
		);

		expect(layout.lines.map((line) => line.text)).toEqual(['👩‍💻', '👩‍💻']);
	});

	it('centers the complete overflow block for symmetric clipping', () => {
		const layout = layoutTextOverlay(
			settings({
				text: 'a\nb\nc\nd',
				fontSize: 100,
				lineHeight: 1,
				height: 200 / 1080,
				y: 0
			}),
			1,
			measure
		);

		expect(layout.lines.map((line) => line.text)).toEqual(['a', 'b', 'c', 'd']);
		expect(layout.lines.map((line) => line.y)).toEqual([-100, 0, 100, 200]);
		expect(layout.clipped).toBe(true);
	});

	it.each([
		['left', 0],
		['center', 145],
		['right', 290]
	] as const)('positions %s-aligned text', (textAlign, expectedX) => {
		const layout = layoutTextOverlay(
			settings({ text: 'hello', fontSize: 100, textAlign, x: 0, width: 0.5 }),
			1,
			measure
		);

		expect(layout.lines[0].x).toBe(expectedX);
	});

	it('includes letter spacing in wrapping and line width', () => {
		const layout = layoutTextOverlay(
			settings({ text: 'abcd', fontSize: 100, letterSpacing: 10, x: 0, width: 0.2, height: 1 }),
			1,
			measure
		);

		expect(layout.lines.map((line) => line.text)).toEqual(['abc', 'd']);
		expect(layout.lines[0].width).toBe(170);
	});

	it('counts joined emoji as graphemes when spacing and aligning a line', () => {
		const joinedEmojiMeasure: TextMeasure = (text) => {
			if (text === '👩‍💻👩‍💻') {
				return 100;
			}

			return text ? 50 : 0;
		};
		const layout = layoutTextOverlay(
			settings({
				text: '👩‍💻👩‍💻',
				fontSize: 100,
				letterSpacing: 10,
				x: 0,
				width: 0.5,
				height: 1
			}),
			1,
			joinedEmojiMeasure
		);

		expect(layout.lines).toHaveLength(1);
		expect(layout.lines[0].width).toBe(110);
		expect(layout.lines[0].x).toBe(215);
	});

	it('keeps combining graphemes together when letter spacing still fits', () => {
		const layout = layoutTextOverlay(
			settings({
				text: 'e\u0301e\u0301',
				fontSize: 100,
				letterSpacing: 10,
				x: 0,
				width: 0.2,
				height: 1
			}),
			1,
			measure
		);

		expect(layout.lines.map((line) => line.text)).toEqual(['e\u0301e\u0301']);
		expect(layout.lines[0].width).toBe(210);
	});

	it('measures spaced text from the same grapheme widths used for drawing', () => {
		const kerningMeasure: TextMeasure = (text) => {
			if (text === 'AV') {
				return 70;
			}

			return text.length * 50;
		};
		const layout = layoutTextOverlay(
			settings({
				text: 'AV',
				fontSize: 100,
				letterSpacing: 10,
				x: 0,
				width: 0.5,
				height: 1
			}),
			1,
			kerningMeasure
		);

		expect(layout.lines[0].width).toBe(110);
		expect(layout.lines[0].x).toBe(215);
	});

	it('clamps the rendered border radius to half the shorter box side', () => {
		const layout = layoutTextOverlay(settings({ borderRadius: 999 }), 1, measure);

		expect(layout.borderRadius).toBe(108);
	});
});

describe('canonical layout scaling', () => {
	it('uses a 1080-high frame for every aspect ratio', () => {
		expect(getCanonicalTextFrameSize(16 / 9)).toEqual({ width: 1920, height: 1080 });
		expect(getCanonicalTextFrameSize(9 / 16)).toEqual({ width: 607.5, height: 1080 });
	});

	it('keeps line breaks identical across preview, export, and DPR scales', () => {
		const canonical = layoutTextOverlay(
			settings({ text: 'one two three four', width: 0.25 }),
			16 / 9,
			measure
		);
		const preview = scaleTextOverlayLayout(canonical, 960, 540, 2);
		const exportLayout = scaleTextOverlayLayout(canonical, 3840, 2160);

		expect(preview.lines.map((line) => line.text)).toEqual(
			canonical.lines.map((line) => line.text)
		);
		expect(exportLayout.lines.map((line) => line.text)).toEqual(
			canonical.lines.map((line) => line.text)
		);
		expect(preview.frame).toEqual({ width: 1920, height: 1080 });
		expect(exportLayout.frame).toEqual({ width: 3840, height: 2160 });
		expect(exportLayout.fontSize).toBe(canonical.fontSize * 2);
	});
});

describe('text overlay gestures', () => {
	const initial: TextOverlayGeometry = { x: 0.2, y: 0.3, width: 0.4, height: 0.2 };

	it('moves the box and clamps it fully inside the frame', () => {
		expect(applyTextOverlayGesture(initial, 'move', 0.15, -0.1)).toEqual({
			x: 0.35,
			y: 0.2,
			width: 0.4,
			height: 0.2
		});
		expect(applyTextOverlayGesture(initial, 'move', 1, -1)).toEqual({
			x: 0.6,
			y: 0,
			width: 0.4,
			height: 0.2
		});
	});

	it.each([
		['north', 0, -0.1, { x: 0.2, y: 0.2, width: 0.4, height: 0.3 }],
		['north-east', 0.1, -0.1, { x: 0.2, y: 0.2, width: 0.5, height: 0.3 }],
		['east', 0.1, 0, { x: 0.2, y: 0.3, width: 0.5, height: 0.2 }],
		['south-east', 0.1, 0.1, { x: 0.2, y: 0.3, width: 0.5, height: 0.3 }],
		['south', 0, 0.1, { x: 0.2, y: 0.3, width: 0.4, height: 0.3 }],
		['south-west', -0.1, 0.1, { x: 0.1, y: 0.3, width: 0.5, height: 0.3 }],
		['west', -0.1, 0, { x: 0.1, y: 0.3, width: 0.5, height: 0.2 }],
		['north-west', -0.1, -0.1, { x: 0.1, y: 0.2, width: 0.5, height: 0.3 }]
	] as const)('resizes from the %s handle', (handle, deltaX, deltaY, expected) => {
		expect(applyTextOverlayGesture(initial, handle, deltaX, deltaY)).toEqual(expected);
	});

	it.each([
		['north', 0, 1, { x: 0.2, y: 0.48, width: 0.4, height: 0.02 }],
		['north-east', 1, 1, { x: 0.2, y: 0.48, width: 0.8, height: 0.02 }],
		['east', -1, 0, { x: 0.2, y: 0.3, width: 0.02, height: 0.2 }],
		['south-east', -1, -1, { x: 0.2, y: 0.3, width: 0.02, height: 0.02 }],
		['south', 0, 1, { x: 0.2, y: 0.3, width: 0.4, height: 0.7 }],
		['south-west', -1, 1, { x: 0, y: 0.3, width: 0.6, height: 0.7 }],
		['west', 1, 0, { x: 0.58, y: 0.3, width: 0.02, height: 0.2 }],
		['north-west', 1, 1, { x: 0.58, y: 0.48, width: 0.02, height: 0.02 }]
	] as const)(
		'clamps the %s handle to frame bounds and minimum size',
		(handle, deltaX, deltaY, expected) => {
			expect(applyTextOverlayGesture(initial, handle, deltaX, deltaY)).toEqual(expected);
		}
	);

	it.each([
		['ArrowLeft', { x: -0.01, y: 0 }],
		['ArrowRight', { x: 0.01, y: 0 }],
		['ArrowUp', { x: 0, y: -0.01 }],
		['ArrowDown', { x: 0, y: 0.01 }]
	] as const)('maps %s to a one-percent geometry delta', (key, expected) => {
		expect(getTextOverlayKeyboardDelta(key)).toEqual(expected);
	});

	it('ignores non-arrow keys for geometry edits', () => {
		expect(getTextOverlayKeyboardDelta('Enter')).toBeUndefined();
	});
});

describe('text settings replacement', () => {
	it('immutably replaces settings for the matching text element only', () => {
		const element: ITextTimelineElement = {
			elementId: 'text-1',
			type: 'TEXT',
			duration: 3000,
			maxDuration: undefined,
			playbackStartTime: 0,
			trimFromStart: 0,
			trimFromEnd: 0,
			settings: settings()
		};
		const tracks: ITimelineTrack[] = [{ trackId: 'track-1', elements: [element] }];
		const next = replaceTextElementSettings(tracks, 'text-1', (current) => ({
			...current,
			text: 'Changed'
		}));

		expect(next).not.toBe(tracks);
		expect(next[0]).not.toBe(tracks[0]);
		expect(next[0].elements[0]).not.toBe(element);
		expect((next[0].elements[0] as ITextTimelineElement).settings.text).toBe('Changed');
		expect(element.settings.text).toBe('Text');
	});

	it('returns the original tracks when the id is missing or belongs to media', () => {
		const tracks: ITimelineTrack[] = [];

		expect(replaceTextElementSettings(tracks, 'missing', (current) => current)).toBe(tracks);
	});
});

describe('canvas text rendering', () => {
	it('reuses widths until the text, font or loaded font metrics change', () => {
		const cache = new TextWidthCache();
		let calls = 0;
		const context = { font: 'bold 16px sans-serif', measureText: () => ({ width: ++calls }) };
		expect(cache.measure(context, 'one two', 'one')).toBe(1);
		expect(cache.measure(context, 'one two', 'one')).toBe(1);
		context.font = 'italic 16px sans-serif';
		expect(cache.measure(context, 'one two', 'one')).toBe(2);
		expect(cache.measure(context, 'one three', 'one')).toBe(3);
		cache.clear();
		expect(cache.measure(context, 'one three', 'one')).toBe(4);
	});

	it('draws styled text, background, clipping, spacing, underline, opacity, and DPR backing units', () => {
		const calls: string[] = [];
		const context: TextCanvasContext = {
			globalAlpha: 1,
			fillStyle: '',
			font: '',
			textBaseline: 'alphabetic',
			save: () => calls.push('save'),
			restore: () => calls.push('restore'),
			clearRect: (_x, _y, width, height) => calls.push(`clear:${width}x${height}`),
			beginPath: () => calls.push('begin'),
			moveTo: () => undefined,
			lineTo: () => undefined,
			quadraticCurveTo: () => undefined,
			closePath: () => undefined,
			fill: () => calls.push(`fill:${context.fillStyle}:${context.globalAlpha}`),
			clip: () => calls.push('clip'),
			fillRect: (x, y, width, height) =>
				calls.push(`rect:${x}:${y}:${width}:${height}:${context.fillStyle}`),
			fillText: (text) => calls.push(`text:${text}:${context.fillStyle}:${context.font}`),
			measureText: (text) => ({ width: text.length * 32 })
		};

		renderTextOverlay(
			context,
			settings({
				text: 'AB',
				letterSpacing: 10,
				underline: true,
				italic: true,
				textColor: '#123456',
				backgroundColor: '#654321',
				borderRadius: 12,
				opacity: 0.5
			}),
			1,
			540,
			540,
			2
		);

		expect(calls).toContain('clear:1080x1080');
		expect(calls).toContain('fill:#654321:0.5');
		expect(calls).toContain('clip');
		expect(calls.some((call) => call.startsWith('text:A:#123456:italic 500'))).toBe(true);
		expect(calls.some((call) => call.startsWith('text:B:#123456:italic 500'))).toBe(true);
		expect(calls.some((call) => call.startsWith('rect:') && call.endsWith(':#123456'))).toBe(true);
	});
});
