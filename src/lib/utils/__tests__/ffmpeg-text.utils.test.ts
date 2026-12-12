import { describe, expect, it, vi } from 'vitest';
import { TEXT_ELEMENT_TYPE, type ITextTimelineElement } from '$lib/interfaces/Timeline';
import { ExportFormat } from '$lib/interfaces/Ffmpeg';
import type { TextCanvasContext } from '../text-overlay.utils';
import {
	getTextExportGeometry,
	prepareTextFfmpegElements,
	prepareTextFfmpegElementsForFormat,
	renderTextElementToCanvas,
	type TextRasterCanvas,
	withGeneratedTextFiles
} from '../ffmpeg-text.utils';

function textElement(overrides: Partial<ITextTimelineElement> = {}): ITextTimelineElement {
	return {
		elementId: 'text-1',
		type: TEXT_ELEMENT_TYPE,
		duration: 2500,
		maxDuration: undefined,
		playbackStartTime: 500,
		trimFromStart: 0,
		trimFromEnd: 0,
		settings: {
			text: 'Caption',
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
			x: 0.1,
			y: 0.2,
			width: 0.25,
			height: 0.2
		},
		...overrides
	};
}

describe('text export geometry', () => {
	it('converts normalized box geometry to output pixels', () => {
		expect(getTextExportGeometry(textElement().settings, 1920, 1080)).toEqual({
			x: 192,
			y: 216,
			width: 480,
			height: 216
		});
	});

	it('clamps every raster dimension to at least one pixel', () => {
		const settings = { ...textElement().settings, width: 0, height: 0 };

		expect(getTextExportGeometry(settings, 320, 180)).toEqual({
			x: 32,
			y: 36,
			width: 1,
			height: 1
		});
	});

	it('keeps rounded geometry inside the output frame', () => {
		const settings = {
			...textElement().settings,
			x: 0.999,
			y: 0.999,
			width: 0.001,
			height: 0.001
		};

		expect(getTextExportGeometry(settings, 100, 50)).toEqual({
			x: 99,
			y: 49,
			width: 1,
			height: 1
		});
	});
});

describe('text export canvas rendering', () => {
	it.each([
		{ width: 1280, height: 720, fontSize: 64 * (2 / 3) },
		{ width: 640, height: 480, fontSize: 64 / 3 }
	])(
		'keeps the authored line intact in a $width x $height export',
		({ width, height, fontSize }) => {
			const pathPoints: Array<{ x: number; y: number }> = [];
			const drawnFonts: string[] = [];
			const context: TextCanvasContext = {
				globalAlpha: 1,
				fillStyle: '',
				font: '',
				textBaseline: 'alphabetic',
				save: () => undefined,
				restore: () => undefined,
				clearRect: () => undefined,
				beginPath: () => undefined,
				moveTo: (x, y) => pathPoints.push({ x, y }),
				lineTo: (x, y) => pathPoints.push({ x, y }),
				quadraticCurveTo: (_cpx, _cpy, x, y) => pathPoints.push({ x, y }),
				closePath: () => undefined,
				fill: () => undefined,
				clip: () => undefined,
				fillRect: () => undefined,
				fillText: () => drawnFonts.push(context.font),
				measureText: (text) => {
					const fontSize = Number(context.font.match(/([\d.]+)px/)?.[1] ?? 0);
					return { width: text.length * fontSize * 0.5 };
				}
			};
			const canvas: TextRasterCanvas = {
				width: 0,
				height: 0,
				getContext: () => context,
				toBlob: (callback) => callback(new Blob(['png'], { type: 'image/png' }))
			};
			const settings = {
				...textElement().settings,
				text: '1234567 1234567',
				backgroundColor: '#000000'
			};
			const box = { width: width * settings.width, height: height * settings.height };
			const result = renderTextElementToCanvas(
				settings,
				box,
				{ width, height },
				16 / 9,
				() => canvas
			);

			expect(result).toBe(canvas);
			expect(canvas).toMatchObject(box);
			expect(pathPoints).toContainEqual({ x: 0, y: 0 });
			expect(pathPoints).toContainEqual({ x: box.width, y: box.height });
			expect(drawnFonts).toEqual([`500 ${fontSize}px "Noto Sans", sans-serif`]);
		}
	);
});

describe('prepareTextFfmpegElements', () => {
	it('does no font or raster work when there are no text elements', async () => {
		const rasterize = vi.fn().mockResolvedValue(new Uint8Array([1]));
		const waitForFonts = vi.fn().mockResolvedValue(undefined);

		await expect(
			prepareTextFfmpegElements([], 1280, 720, { rasterize, waitForFonts })
		).resolves.toEqual([]);
		expect(waitForFonts).not.toHaveBeenCalled();
		expect(rasterize).not.toHaveBeenCalled();
	});

	it('waits for fonts and rasterizes a box-sized PNG against the full output frame', async () => {
		const rasterize = vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]));
		const waitForFonts = vi.fn().mockResolvedValue(undefined);

		const result = await prepareTextFfmpegElements([textElement()], 1280, 720, {
			rasterize,
			waitForFonts
		});

		expect(waitForFonts).toHaveBeenCalledOnce();
		expect(rasterize).toHaveBeenCalledWith(
			textElement().settings,
			{ width: 320, height: 144 },
			{ width: 1280, height: 720 }
		);
		expect(result).toEqual([
			{
				kind: 'text',
				mediaData: new Uint8Array([1, 2, 3]),
				duration: 2500,
				offset: 500,
				fileName: 'text-overlay-0',
				fileExtension: 'png',
				overlayX: 128,
				overlayY: 144
			}
		]);
	});

	it('rasterizes elements sequentially while preserving their order', async () => {
		const releases: Array<() => unknown> = [];
		let activeRasterizations = 0;
		let maxActiveRasterizations = 0;
		let rasterIndex = 0;
		const rasterize = vi.fn(async () => {
			const index = rasterIndex++;
			activeRasterizations++;
			maxActiveRasterizations = Math.max(maxActiveRasterizations, activeRasterizations);
			await new Promise<undefined>((resolve) => releases.push(() => resolve(undefined)));
			activeRasterizations--;
			return new Uint8Array([index]);
		});
		const preparation = prepareTextFfmpegElements(
			[
				textElement({ elementId: 'text-1' }),
				textElement({ elementId: 'text-2' }),
				textElement({ elementId: 'text-3' })
			],
			1280,
			720,
			{ rasterize, waitForFonts: vi.fn().mockResolvedValue(undefined) }
		);

		await vi.waitFor(() => expect(releases.length).toBeGreaterThan(0));
		expect(releases).toHaveLength(1);
		releases.shift()?.();
		await vi.waitFor(() => expect(releases.length).toBeGreaterThan(0));
		expect(releases).toHaveLength(1);
		releases.shift()?.();
		await vi.waitFor(() => expect(releases.length).toBeGreaterThan(0));
		expect(releases).toHaveLength(1);
		releases.shift()?.();

		const result = await preparation;
		expect(maxActiveRasterizations).toBe(1);
		expect(result.map((element) => element.mediaData[0])).toEqual([0, 1, 2]);
	});

	it('logs font-loading failure and uses the renderer fallback', async () => {
		const rasterize = vi.fn().mockResolvedValue(new Uint8Array([4]));
		const logFontLoadError = vi.fn();

		await expect(
			prepareTextFfmpegElements([textElement()], 1280, 720, {
				rasterize,
				waitForFonts: vi.fn().mockRejectedValue(new Error('font failed')),
				logFontLoadError
			})
		).resolves.toHaveLength(1);
		expect(rasterize).toHaveBeenCalledOnce();
		expect(logFontLoadError).toHaveBeenCalledWith(
			'[FFMPEG] text font loading failed; using canvas fallback: Error: font failed'
		);
	});

	it('fails when the rasterizer cannot produce PNG data', async () => {
		await expect(
			prepareTextFfmpegElements([textElement()], 1280, 720, {
				rasterize: vi.fn().mockResolvedValue(null),
				waitForFonts: vi.fn().mockResolvedValue(undefined)
			})
		).rejects.toThrow('Could not rasterize text element text-1');
	});

	it('excludes text from MP3 without waiting for fonts or rasterizing', async () => {
		const rasterize = vi.fn().mockResolvedValue(new Uint8Array([1]));
		const waitForFonts = vi.fn().mockResolvedValue(undefined);

		await expect(
			prepareTextFfmpegElementsForFormat([textElement()], ExportFormat.MP3, 1280, 720, {
				rasterize,
				waitForFonts
			})
		).resolves.toEqual([]);
		expect(waitForFonts).not.toHaveBeenCalled();
		expect(rasterize).not.toHaveBeenCalled();
	});
});

describe('withGeneratedTextFiles', () => {
	it('removes generated files after a successful operation', async () => {
		const writeFile = vi.fn().mockResolvedValue(true);
		const deleteFile = vi.fn().mockResolvedValue(true);
		const element = (
			await prepareTextFfmpegElements([textElement()], 1280, 720, {
				rasterize: vi.fn().mockResolvedValue(new Uint8Array([1])),
				waitForFonts: vi.fn().mockResolvedValue(undefined)
			})
		)[0];

		await expect(
			withGeneratedTextFiles([element], { writeFile, deleteFile }, async () => 'done')
		).resolves.toBe('done');
		expect(writeFile).toHaveBeenCalledWith('text-overlay-0_1.png', element.mediaData);
		expect(deleteFile).toHaveBeenCalledWith('text-overlay-0_1.png');
	});

	it('removes written files when the operation or a later write fails', async () => {
		const elements = await prepareTextFfmpegElements(
			[textElement(), textElement({ elementId: 'text-2' })],
			1280,
			720,
			{
				rasterize: vi.fn().mockResolvedValue(new Uint8Array([1])),
				waitForFonts: vi.fn().mockResolvedValue(undefined)
			}
		);
		const deleteFile = vi.fn().mockResolvedValue(true);
		const writeFile = vi
			.fn()
			.mockResolvedValueOnce(true)
			.mockRejectedValueOnce(new Error('write failed'));

		await expect(
			withGeneratedTextFiles(elements, { writeFile, deleteFile }, async () => 'unused')
		).rejects.toThrow('write failed');
		expect(deleteFile).toHaveBeenCalledTimes(2);
		expect(deleteFile).toHaveBeenCalledWith('text-overlay-0_1.png');
		expect(deleteFile).toHaveBeenCalledWith('text-overlay-1_2.png');

		writeFile.mockReset().mockResolvedValue(true);
		deleteFile.mockClear();
		await expect(
			withGeneratedTextFiles(elements, { writeFile, deleteFile }, async () => {
				throw new Error('export failed');
			})
		).rejects.toThrow('export failed');
		expect(deleteFile).toHaveBeenCalledTimes(2);
	});

	it('does not let a throwing cleanup logger replace the export result', async () => {
		const element = (
			await prepareTextFfmpegElements([textElement()], 1280, 720, {
				rasterize: vi.fn().mockResolvedValue(new Uint8Array([1])),
				waitForFonts: vi.fn().mockResolvedValue(undefined)
			})
		)[0];

		await expect(
			withGeneratedTextFiles(
				[element],
				{
					writeFile: vi.fn().mockResolvedValue(true),
					deleteFile: vi.fn().mockRejectedValue(new Error('cleanup failed')),
					logCleanupError: () => {
						throw new Error('logger failed');
					}
				},
				async () => 'result'
			)
		).resolves.toBe('result');
	});

	it('does not let a throwing cleanup logger replace the original error', async () => {
		const element = (
			await prepareTextFfmpegElements([textElement()], 1280, 720, {
				rasterize: vi.fn().mockResolvedValue(new Uint8Array([1])),
				waitForFonts: vi.fn().mockResolvedValue(undefined)
			})
		)[0];

		await expect(
			withGeneratedTextFiles(
				[element],
				{
					writeFile: vi.fn().mockResolvedValue(true),
					deleteFile: vi.fn().mockRejectedValue(new Error('cleanup failed')),
					logCleanupError: () => {
						throw new Error('logger failed');
					}
				},
				async () => {
					throw new Error('export failed');
				}
			)
		).rejects.toThrow('export failed');
	});
});
