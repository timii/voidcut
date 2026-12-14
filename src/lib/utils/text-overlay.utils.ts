import type {
	ITextTimelineElement,
	ITextTimelineElementSettings,
	ITimelineTrack,
	TextAlignment,
	TextCase
} from '$lib/interfaces/Timeline';
import { TEXT_ELEMENT_TYPE } from '$lib/interfaces/Timeline';

export const CANONICAL_TEXT_HEIGHT = 1080;

export interface TextMeasureStyle {
	fontSize: number;
	fontWeight: number;
	italic: boolean;
}

export type TextMeasure = (text: string, style: TextMeasureStyle) => number;

export interface TextOverlayLine {
	text: string;
	width: number;
	x: number;
	y: number;
}

export interface TextOverlayLayout {
	frame: { width: number; height: number };
	box: { x: number; y: number; width: number; height: number };
	lines: TextOverlayLine[];
	fontSize: number;
	lineHeight: number;
	letterSpacing: number;
	borderRadius: number;
	clipped: boolean;
}

export interface TextCanvasContext {
	globalAlpha: number;
	fillStyle: string | CanvasGradient | CanvasPattern;
	font: string;
	textBaseline: CanvasTextBaseline;
	save: () => unknown;
	restore: () => unknown;
	clearRect: (x: number, y: number, width: number, height: number) => unknown;
	beginPath: () => unknown;
	moveTo: (x: number, y: number) => unknown;
	lineTo: (x: number, y: number) => unknown;
	quadraticCurveTo: (cpx: number, cpy: number, x: number, y: number) => unknown;
	closePath: () => unknown;
	fill: () => unknown;
	clip: () => unknown;
	fillRect: (x: number, y: number, width: number, height: number) => unknown;
	fillText: (text: string, x: number, y: number) => unknown;
	measureText: (text: string) => { width: number };
}

export interface TextOverlayGeometry {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface TextOverlayViewportOrigin {
	x: number;
	y: number;
}

export type TextOverlayGesture =
	| 'move'
	| 'north'
	| 'north-east'
	| 'east'
	| 'south-east'
	| 'south'
	| 'south-west'
	| 'west'
	| 'north-west';

const MIN_TEXT_OVERLAY_SIZE = 0.02;

interface GraphemeSegment {
	segment: string;
}

interface GraphemeSegmenter {
	segment(value: string): Iterable<GraphemeSegment>;
}

type GraphemeSegmenterConstructor = new (
	locales?: string | string[],
	options?: { granularity: 'grapheme' }
) => GraphemeSegmenter;

export function applyTextCase(text: string, textCase: TextCase): string {
	if (textCase === 'uppercase') {
		return text.toUpperCase();
	}

	if (textCase === 'capitalize') {
		return text.toLowerCase().replace(/(^|\s)(\S)/g, (_match, spacing: string, letter: string) => {
			return `${spacing}${letter.toUpperCase()}`;
		});
	}

	return text;
}

export function getTimelineTextLabel(text: string, textCase: TextCase): string {
	return applyTextCase(text, textCase).replace(/\s+/g, ' ').trim() || 'Empty text';
}

export function getCanonicalTextFrameSize(aspectRatio: number): {
	width: number;
	height: number;
} {
	return { width: CANONICAL_TEXT_HEIGHT * aspectRatio, height: CANONICAL_TEXT_HEIGHT };
}

export function applyTextOverlayGesture(
	initial: TextOverlayGeometry,
	gesture: TextOverlayGesture,
	deltaX: number,
	deltaY: number
): TextOverlayGeometry {
	if (gesture === 'move') {
		return {
			...initial,
			x: normalizeGeometryValue(clamp(initial.x + deltaX, 0, 1 - initial.width)),
			y: normalizeGeometryValue(clamp(initial.y + deltaY, 0, 1 - initial.height))
		};
	}

	const right = initial.x + initial.width;
	const bottom = initial.y + initial.height;
	const movesNorth = gesture.includes('north');
	const movesEast = gesture.includes('east');
	const movesSouth = gesture.includes('south');
	const movesWest = gesture.includes('west');
	const x = movesWest ? clamp(initial.x + deltaX, 0, right - MIN_TEXT_OVERLAY_SIZE) : initial.x;
	const y = movesNorth ? clamp(initial.y + deltaY, 0, bottom - MIN_TEXT_OVERLAY_SIZE) : initial.y;
	const nextRight = movesEast ? clamp(right + deltaX, initial.x + MIN_TEXT_OVERLAY_SIZE, 1) : right;
	const nextBottom = movesSouth
		? clamp(bottom + deltaY, initial.y + MIN_TEXT_OVERLAY_SIZE, 1)
		: bottom;

	return {
		x: normalizeGeometryValue(x),
		y: normalizeGeometryValue(y),
		width: normalizeGeometryValue(nextRight - x),
		height: normalizeGeometryValue(nextBottom - y)
	};
}

export function getTextOverlayKeyboardDelta(key: string): { x: number; y: number } | undefined {
	if (key === 'ArrowLeft') {
		return { x: -0.01, y: 0 };
	}
	if (key === 'ArrowRight') {
		return { x: 0.01, y: 0 };
	}
	if (key === 'ArrowUp') {
		return { x: 0, y: -0.01 };
	}
	if (key === 'ArrowDown') {
		return { x: 0, y: 0.01 };
	}

	return undefined;
}

export function replaceTextElementSettings(
	tracks: ITimelineTrack[],
	elementId: string,
	createSettings: (settings: ITextTimelineElementSettings) => ITextTimelineElementSettings
): ITimelineTrack[] {
	for (let rowIndex = 0; rowIndex < tracks.length; rowIndex++) {
		const elementIndex = tracks[rowIndex].elements.findIndex(
			(element) => element.elementId === elementId
		);
		const element = tracks[rowIndex].elements[elementIndex];
		if (element?.type !== TEXT_ELEMENT_TYPE) {
			continue;
		}

		const nextElement: ITextTimelineElement = {
			...element,
			settings: createSettings(element.settings)
		};
		return tracks.map((track, currentRowIndex) =>
			currentRowIndex === rowIndex
				? {
						...track,
						elements: track.elements.map((currentElement, currentElementIndex) =>
							currentElementIndex === elementIndex ? nextElement : currentElement
						)
				  }
				: track
		);
	}

	return tracks;
}

export function layoutTextOverlay(
	settings: ITextTimelineElementSettings,
	aspectRatio: number,
	measure: TextMeasure
): TextOverlayLayout {
	const frame = getCanonicalTextFrameSize(aspectRatio);
	const box = {
		x: settings.x * frame.width,
		y: settings.y * frame.height,
		width: settings.width * frame.width,
		height: settings.height * frame.height
	};
	const style: TextMeasureStyle = {
		fontSize: settings.fontSize,
		fontWeight: settings.fontWeight,
		italic: settings.italic
	};
	const lineStep = settings.fontSize * settings.lineHeight;
	const wrapped = wrapText(
		applyTextCase(settings.text, settings.textCase),
		box.width,
		settings.letterSpacing,
		style,
		measure
	);
	const blockHeight = wrapped.length * lineStep;
	const firstY = box.y + (box.height - blockHeight) / 2;
	const lines = wrapped.map((text, index) => {
		const width = measureLine(text, settings.letterSpacing, style, measure);
		return {
			text,
			width,
			x: getAlignedX(box.x, box.width, width, settings.textAlign),
			y: firstY + index * lineStep
		};
	});

	return {
		frame,
		box,
		lines,
		fontSize: settings.fontSize,
		lineHeight: lineStep,
		letterSpacing: settings.letterSpacing,
		borderRadius: Math.min(settings.borderRadius, box.width / 2, box.height / 2),
		clipped: blockHeight > box.height
	};
}

export function scaleTextOverlayLayout(
	layout: TextOverlayLayout,
	outputWidth: number,
	outputHeight: number,
	dpr = 1,
	alignment: TextAlignment = 'center'
): TextOverlayLayout {
	const scaleX = (outputWidth * dpr) / layout.frame.width;
	const scaleY = (outputHeight * dpr) / layout.frame.height;
	// preserve glyph proportions and authored line breaks inside the normalized output box
	const scale = Math.min(scaleX, scaleY);
	const centerY = layout.box.y + layout.box.height / 2;
	return {
		...layout,
		frame: { width: outputWidth * dpr, height: outputHeight * dpr },
		box: {
			x: layout.box.x * scaleX,
			y: layout.box.y * scaleY,
			width: layout.box.width * scaleX,
			height: layout.box.height * scaleY
		},
		lines: layout.lines.map((line) => ({
			...line,
			x: getAlignedX(
				layout.box.x * scaleX,
				layout.box.width * scaleX,
				line.width * scale,
				alignment
			),
			y: centerY * scaleY + (line.y - centerY) * scale,
			width: line.width * scale
		})),
		fontSize: layout.fontSize * scale,
		lineHeight: layout.lineHeight * scale,
		letterSpacing: layout.letterSpacing * scale,
		borderRadius: layout.borderRadius * Math.min(scaleX, scaleY)
	};
}

// keep only the current caption's measurements while its box changes size
export class TextWidthCache {
	private font = '';
	private caption = '';
	private widths = new Map<string, number>();

	clear() {
		this.widths.clear();
	}

	measure(context: Pick<TextCanvasContext, 'font' | 'measureText'>, caption: string, text: string) {
		if (this.font !== context.font || this.caption !== caption) {
			this.clear();
			this.font = context.font;
			this.caption = caption;
		}
		const cached = this.widths.get(text);
		if (cached !== undefined) return cached;
		const width = context.measureText(text).width;
		if (this.widths.size < 512) this.widths.set(text, width);
		return width;
	}
}

export function renderTextOverlay(
	context: TextCanvasContext,
	settings: ITextTimelineElementSettings,
	aspectRatio: number,
	outputWidth: number,
	outputHeight: number,
	dpr = 1,
	viewportOrigin?: TextOverlayViewportOrigin,
	cache?: TextWidthCache
): TextOverlayLayout {
	context.clearRect(0, 0, outputWidth * dpr, outputHeight * dpr);
	context.save();
	context.globalAlpha = settings.opacity;
	context.textBaseline = 'top';
	context.font = getTextFont(settings.fontSize, settings.fontWeight, settings.italic);
	const canonical = layoutTextOverlay(settings, aspectRatio, (text) => {
		return cache ? cache.measure(context, settings.text, text) : context.measureText(text).width;
	});
	const scaledLayout = scaleTextOverlayLayout(
		canonical,
		outputWidth,
		outputHeight,
		dpr,
		settings.textAlign
	);
	const layout = viewportOrigin
		? offsetTextOverlayLayout(scaledLayout, viewportOrigin.x * dpr, viewportOrigin.y * dpr)
		: scaledLayout;

	if (settings.backgroundColor) {
		context.fillStyle = settings.backgroundColor;
		addRoundedRectPath(context, layout.box, layout.borderRadius);
		context.fill();
	}

	addRoundedRectPath(context, layout.box, layout.borderRadius);
	context.clip();
	context.fillStyle = settings.textColor;
	context.font = getTextFont(layout.fontSize, settings.fontWeight, settings.italic);

	for (const line of layout.lines) {
		drawSpacedText(context, line.text, line.x, line.y, layout.letterSpacing);
		if (settings.underline && line.width > 0) {
			const thickness = Math.max(1, layout.fontSize * 0.06);
			context.fillRect(line.x, line.y + layout.fontSize, line.width, thickness);
		}
	}

	context.restore();
	return layout;
}

function offsetTextOverlayLayout(
	layout: TextOverlayLayout,
	offsetX: number,
	offsetY: number
): TextOverlayLayout {
	return {
		...layout,
		box: {
			...layout.box,
			x: layout.box.x - offsetX,
			y: layout.box.y - offsetY
		},
		lines: layout.lines.map((line) => ({
			...line,
			x: line.x - offsetX,
			y: line.y - offsetY
		}))
	};
}

function wrapText(
	text: string,
	maxWidth: number,
	letterSpacing: number,
	style: TextMeasureStyle,
	measure: TextMeasure
): string[] {
	return text
		.split('\n')
		.flatMap((paragraph) => wrapParagraph(paragraph, maxWidth, letterSpacing, style, measure));
}

function wrapParagraph(
	paragraph: string,
	maxWidth: number,
	letterSpacing: number,
	style: TextMeasureStyle,
	measure: TextMeasure
): string[] {
	if (paragraph.length === 0) {
		return [''];
	}

	const lines: string[] = [];
	let current = '';
	for (const word of paragraph.trim().split(/\s+/)) {
		const candidate = current ? `${current} ${word}` : word;
		if (measureLine(candidate, letterSpacing, style, measure) <= maxWidth) {
			current = candidate;
			continue;
		}

		if (current) {
			lines.push(current);
			current = '';
		}

		const chunks = splitWord(word, maxWidth, letterSpacing, style, measure);
		lines.push(...chunks.slice(0, -1));
		current = chunks.at(-1) ?? '';
	}

	if (current || lines.length === 0) {
		lines.push(current);
	}
	return lines;
}

function splitWord(
	word: string,
	maxWidth: number,
	letterSpacing: number,
	style: TextMeasureStyle,
	measure: TextMeasure
): string[] {
	const chunks: string[] = [];
	let chunk = '';
	for (const character of splitGraphemes(word)) {
		const candidate = chunk + character;
		if (chunk && measureLine(candidate, letterSpacing, style, measure) > maxWidth) {
			chunks.push(chunk);
			chunk = character;
		} else {
			chunk = candidate;
		}
	}
	chunks.push(chunk);
	return chunks;
}

function splitGraphemes(value: string): string[] {
	const Segmenter = (Intl as typeof Intl & { Segmenter?: GraphemeSegmenterConstructor }).Segmenter;
	if (Segmenter) {
		return Array.from(
			new Segmenter(undefined, { granularity: 'grapheme' }).segment(value),
			({ segment }) => segment
		);
	}

	return Array.from(value);
}

function measureLine(
	text: string,
	letterSpacing: number,
	style: TextMeasureStyle,
	measure: TextMeasure
): number {
	if (letterSpacing === 0) {
		return measure(text, style);
	}

	return splitGraphemes(text).reduce((width, grapheme, index) => {
		return width + measure(grapheme, style) + (index > 0 ? letterSpacing : 0);
	}, 0);
}

function getAlignedX(
	boxX: number,
	boxWidth: number,
	lineWidth: number,
	alignment: TextAlignment
): number {
	if (alignment === 'right') {
		return boxX + boxWidth - lineWidth;
	}
	if (alignment === 'center') {
		return boxX + (boxWidth - lineWidth) / 2;
	}
	return boxX;
}

function getTextFont(fontSize: number, fontWeight: number, italic: boolean): string {
	return `${italic ? 'italic ' : ''}${fontWeight} ${fontSize}px "Noto Sans", sans-serif`;
}

function drawSpacedText(
	context: TextCanvasContext,
	text: string,
	x: number,
	y: number,
	letterSpacing: number
) {
	if (letterSpacing === 0) {
		context.fillText(text, x, y);
		return;
	}

	let currentX = x;
	for (const grapheme of splitGraphemes(text)) {
		context.fillText(grapheme, currentX, y);
		currentX += context.measureText(grapheme).width + letterSpacing;
	}
}

function addRoundedRectPath(
	context: TextCanvasContext,
	box: TextOverlayLayout['box'],
	radius: number
) {
	const right = box.x + box.width;
	const bottom = box.y + box.height;
	context.beginPath();
	context.moveTo(box.x + radius, box.y);
	context.lineTo(right - radius, box.y);
	context.quadraticCurveTo(right, box.y, right, box.y + radius);
	context.lineTo(right, bottom - radius);
	context.quadraticCurveTo(right, bottom, right - radius, bottom);
	context.lineTo(box.x + radius, bottom);
	context.quadraticCurveTo(box.x, bottom, box.x, bottom - radius);
	context.lineTo(box.x, box.y + radius);
	context.quadraticCurveTo(box.x, box.y, box.x + radius, box.y);
	context.closePath();
}

function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

function normalizeGeometryValue(value: number): number {
	return Math.round(value * 1e12) / 1e12;
}
