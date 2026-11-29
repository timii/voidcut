import type { IFfmpegElement, IFfmpegTextElement } from '$lib/interfaces/Ffmpeg';
import { ExportFormat } from '$lib/interfaces/Ffmpeg';
import type { ITextTimelineElement, ITextTimelineElementSettings } from '$lib/interfaces/Timeline';
import { renderTextOverlay, type TextCanvasContext } from './text-overlay.utils';
import { debugLog } from './utils';
import { get } from 'svelte/store';
import { previewAspectRatio } from '../../stores/store';

export interface TextExportSize {
	width: number;
	height: number;
}

export interface TextExportGeometry extends TextExportSize {
	x: number;
	y: number;
}

export interface TextRasterDependencies {
	waitForFonts: (elements: ITextTimelineElement[]) => Promise<unknown>;
	rasterize: (
		settings: ITextTimelineElementSettings,
		box: TextExportSize,
		frame: TextExportSize
	) => Promise<Uint8Array | null>;
	logFontLoadError?: (message: string) => unknown;
}

export interface TextRasterCanvas {
	width: number;
	height: number;
	getContext: (contextId: '2d') => TextCanvasContext | null;
	toBlob: (callback: (blob: Blob | null) => unknown, type: string) => unknown;
}

export type TextRasterCanvasFactory = () => TextRasterCanvas;

export interface GeneratedFileDependencies {
	writeFile: (fileName: string, data: Uint8Array) => Promise<unknown>;
	deleteFile: (fileName: string) => Promise<unknown>;
	logCleanupError?: (message: string) => unknown;
}

export function getTextExportGeometry(
	settings: ITextTimelineElementSettings,
	frameWidth: number,
	frameHeight: number
): TextExportGeometry {
	const width = Math.max(1, Math.round(frameWidth));
	const height = Math.max(1, Math.round(frameHeight));
	const x = Math.max(0, Math.min(width - 1, Math.round(settings.x * width)));
	const y = Math.max(0, Math.min(height - 1, Math.round(settings.y * height)));
	return {
		x,
		y,
		width: Math.max(1, Math.min(width - x, Math.round(settings.width * width))),
		height: Math.max(1, Math.min(height - y, Math.round(settings.height * height)))
	};
}

export async function prepareTextFfmpegElements(
	elements: ITextTimelineElement[],
	frameWidth: number,
	frameHeight: number,
	dependencies: TextRasterDependencies = browserTextRasterDependencies
): Promise<IFfmpegTextElement[]> {
	if (elements.length === 0) {
		return [];
	}

	try {
		await dependencies.waitForFonts(elements);
	} catch (error) {
		// the canvas renderer keeps its sans-serif fallback when web fonts fail
		reportSafely(
			dependencies.logFontLoadError,
			`[FFMPEG] text font loading failed; using canvas fallback: ${error}`
		);
	}

	const preparedElements: IFfmpegTextElement[] = [];
	for (const [index, element] of elements.entries()) {
		const geometry = getTextExportGeometry(element.settings, frameWidth, frameHeight);
		const mediaData = await dependencies.rasterize(
			element.settings,
			{ width: geometry.width, height: geometry.height },
			{ width: frameWidth, height: frameHeight }
		);
		if (mediaData === null) {
			throw new Error(`Could not rasterize text element ${element.elementId}`);
		}

		preparedElements.push({
			kind: 'text',
			mediaData,
			duration: element.duration,
			offset: element.playbackStartTime,
			fileName: `text-overlay-${index}`,
			fileExtension: 'png',
			overlayX: geometry.x,
			overlayY: geometry.y
		});
	}

	return preparedElements;
}

export async function prepareTextFfmpegElementsForFormat(
	elements: ITextTimelineElement[],
	format: ExportFormat,
	frameWidth: number,
	frameHeight: number,
	dependencies?: TextRasterDependencies
): Promise<IFfmpegTextElement[]> {
	if (format === ExportFormat.MP3) {
		return [];
	}

	return await prepareTextFfmpegElements(
		elements,
		frameWidth,
		frameHeight,
		dependencies ?? browserTextRasterDependencies
	);
}

export async function withGeneratedTextFiles<TResult>(
	elements: IFfmpegElement[],
	dependencies: GeneratedFileDependencies,
	operation: () => Promise<TResult>
): Promise<TResult> {
	const writtenFiles: string[] = [];

	try {
		for (const [index, element] of elements.entries()) {
			if (element.kind !== 'text') {
				continue;
			}

			const fileName = createFfmpegInputFileName(index + 1, element);
			writtenFiles.push(fileName);
			await dependencies.writeFile(fileName, element.mediaData);
		}

		return await operation();
	} finally {
		for (const fileName of writtenFiles) {
			try {
				await dependencies.deleteFile(fileName);
			} catch (error) {
				reportSafely(
					dependencies.logCleanupError,
					`[FFMPEG] could not delete generated text file ${fileName}: ${error}`
				);
			}
		}
	}
}

export function createFfmpegInputFileName(
	index: number,
	element: Pick<IFfmpegElement, 'fileName' | 'fileExtension'>
): string {
	return `${element.fileName}_${index}.${element.fileExtension}`;
}

export const browserTextRasterDependencies: TextRasterDependencies = {
	waitForFonts: async (elements) => {
		if (!document.fonts) {
			return;
		}

		const fontFaces = new Set(
			elements.map(
				(element) =>
					`${element.settings.italic ? 'italic ' : ''}${element.settings.fontWeight} ${
						element.settings.fontSize
					}px "Noto Sans"`
			)
		);
		await Promise.all([...fontFaces].map((font) => document.fonts.load(font)));
		await document.fonts.ready;
	},
	rasterize: async (settings, box, frame) => {
		const [width, height] = get(previewAspectRatio).split('/').map(Number);
		const canvas = renderTextElementToCanvas(settings, box, frame, width / height);
		const blob = await canvasToBlob(canvas);
		return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
	},
	logFontLoadError: debugLog
};

export function renderTextElementToCanvas(
	settings: ITextTimelineElementSettings,
	box: TextExportSize,
	frame: TextExportSize,
	aspectRatio: number,
	createCanvas: TextRasterCanvasFactory = () => document.createElement('canvas')
): TextRasterCanvas {
	const canvas = createCanvas();
	canvas.width = box.width;
	canvas.height = box.height;
	const context = canvas.getContext('2d');
	if (!context) {
		throw new Error('Could not create a canvas context for text export');
	}

	renderTextOverlay(context, settings, aspectRatio, frame.width, frame.height, 1, {
		x: settings.x * frame.width,
		y: settings.y * frame.height
	});
	return canvas;
}

function canvasToBlob(canvas: TextRasterCanvas): Promise<Blob | null> {
	return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

function reportSafely(
	report: ((message: string) => unknown) | undefined,
	message: string
): unknown {
	try {
		return report?.(message);
	} catch {
		// diagnostics must not change export behavior
		return undefined;
	}
}
