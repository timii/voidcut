import { currentPlaybackTime, maxPlaybackTime } from '../../../stores/store';
import { describe, expect, it, vi } from 'vitest';
import {
	ExportFormat,
	ExportResolution,
	type IFfmpegElement,
	type IFfmpegMediaElement
} from '$lib/interfaces/Ffmpeg';
import { MediaType } from '$lib/interfaces/Media';
import { withFfmpegInputs } from '../ffmpeg-input.utils';
import { createFfmpegFlags } from '../ffmpeg.utils';
import { prepareTextFfmpegElementsForFormat } from '../ffmpeg-text.utils';
import { TEXT_ELEMENT_TYPE, type ITextTimelineElement } from '$lib/interfaces/Timeline';

const settings = {
	format: ExportFormat.MP4,
	resolution: ExportResolution.P1080,
	compression: 50,
	fileName: 'output'
};

function image(fileName: string): IFfmpegElement {
	return {
		kind: 'media',
		mediaData: new Uint8Array([1]),
		duration: 3000,
		offset: 0,
		mediaType: MediaType.Image,
		fileExtension: 'png',
		fileName,
		trimFromStart: 0,
		trimFromEnd: 0,
		settings: {
			flipHorizontal: false,
			flipVertical: false,
			opacity: 1,
			scaleMode: 'fit'
		}
	};
}

function text(fileName: string, offset = 500, duration = 1000): IFfmpegElement {
	return {
		kind: 'text',
		mediaData: new Uint8Array([2]),
		duration,
		offset,
		fileExtension: 'png',
		fileName,
		overlayX: 120,
		overlayY: 240
	};
}

function video(fileName: string): IFfmpegMediaElement {
	return {
		kind: 'media',
		mediaData: new Uint8Array([3]),
		duration: 4000,
		offset: 1000,
		mediaType: MediaType.Video,
		fileExtension: 'mp4',
		fileName,
		trimFromStart: 250,
		trimFromEnd: 0,
		settings: {
			flipHorizontal: false,
			flipVertical: false,
			volume: 0.8,
			speed: 1,
			opacity: 1,
			scaleMode: 'fit'
		}
	};
}

function audio(fileName: string): IFfmpegElement {
	return {
		kind: 'media',
		mediaData: new Uint8Array([4]),
		duration: 2000,
		offset: 250,
		mediaType: MediaType.Audio,
		fileExtension: 'mp3',
		fileName,
		trimFromStart: 100,
		trimFromEnd: 0,
		settings: {
			volume: 0.6,
			fadeInMs: 0,
			fadeOutMs: 0,
			speed: 1
		}
	};
}

function timelineText(): ITextTimelineElement {
	return {
		elementId: 'text-1',
		type: TEXT_ELEMENT_TYPE,
		duration: 1000,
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
		}
	};
}

describe('createFfmpegFlags text inputs', () => {
	it('ends visual clips at the cut and preserves media output maps', () => {
		const flags = createFfmpegFlags([image('photo')], settings, 'output.mp4');
		const filter = flags[flags.indexOf('-filter_complex') + 1];

		expect(flags.slice(0, 4)).toEqual(['-i', 'blank.mp4', '-i', 'photo_1.png']);
		expect(filter).toBe(
			"[1:v]trim=start=0:duration=3,setpts=(PTS-STARTPTS)/1+0/TB,scale=w=1920:h=1080:force_original_aspect_ratio=decrease:force_divisible_by=2[trim1];[0:v]setpts=PTS-STARTPTS[bg];[bg][trim1]overlay=(W-w)/2:(H-h)/2:enable='gte(t,0)*lt(t,3)'[ovrl0];[0:a]amix=inputs=1[outa]"
		);
		expect(flags.slice(-9)).toEqual([
			'-map',
			'[ovrl0]',
			'-map',
			'[outa]',
			'-crf',
			'27',
			'-preset',
			'veryfast',
			'output.mp4'
		]);
	});

	it('uses consecutive input indices and text-only visual filters', () => {
		const flags = createFfmpegFlags(
			[image('photo'), text('caption'), image('logo')],
			settings,
			'output.mp4'
		);
		const filter = flags[flags.indexOf('-filter_complex') + 1];

		expect(flags.slice(0, 8)).toEqual([
			'-i',
			'blank.mp4',
			'-i',
			'photo_1.png',
			'-i',
			'caption_2.png',
			'-i',
			'logo_3.png'
		]);
		expect(filter).toContain('[2:v]setpts=PTS-STARTPTS[trim2]');
		expect(filter).not.toMatch(/\[2:v\][^;]*(crop|scale|hflip|vflip|volume|atempo)/);
		expect(filter).toContain("overlay=120:240:enable='gte(t,0.5)*lt(t,1.5)'");
	});

	it('preserves reverse timeline and track order for mixed overlays', () => {
		const flags = createFfmpegFlags(
			[image('front'), text('back', 1000, 2000)],
			settings,
			'output.mp4'
		);
		const filter = flags[flags.indexOf('-filter_complex') + 1];

		expect(filter.indexOf('[0:v]setpts=PTS-STARTPTS[bg]')).toBeLessThan(
			filter.indexOf("[bg][trim2]overlay=120:240:enable='gte(t,1)*lt(t,3)'[ovrl1]")
		);
		expect(filter).toContain(
			"[ovrl1][trim1]overlay=(W-w)/2:(H-h)/2:enable='gte(t,0)*lt(t,3)'[ovrl0]"
		);
	});

	it('exports text over the blank video without source media', () => {
		const flags = createFfmpegFlags([text('caption')], settings, 'output.mp4');
		const filter = flags[flags.indexOf('-filter_complex') + 1];

		expect(filter).toContain("[bg][trim1]overlay=120:240:enable='gte(t,0.5)*lt(t,1.5)'[ovrl0]");
		expect(flags).toContain('[ovrl0]');
		expect(flags).toContain('[outa]');
	});

	it.each([
		[6000, 6000, 5.983333],
		[6001, 6001, 6],
		[1, 1, 0],
		[500, 6000, 0.5]
	])('captures playhead %i in a %i ms timeline', (time, duration, expectedSeconds) => {
		currentPlaybackTime.set(time);
		maxPlaybackTime.set(duration);
		try {
			const flags = createFfmpegFlags(
				[text('caption')],
				{ ...settings, format: ExportFormat.PNG },
				'frame.png'
			);
			expect(Number(flags[flags.indexOf('-ss') + 1])).toBe(expectedSeconds);
		} finally {
			currentPlaybackTime.set(0);
			maxPlaybackTime.set(0);
		}
	});

	it.each([
		[3006, 1, 0],
		[3007, 0, 1],
		[6000, 0, 1]
	])('selects PNG captions at exact playhead %i', (time, outgoing, incoming) => {
		currentPlaybackTime.set(time);
		maxPlaybackTime.set(6000);
		try {
			const flags = createFfmpegFlags(
				[text('outgoing', 0, 3007), text('incoming', 3007, 2993)],
				{ ...settings, format: ExportFormat.PNG },
				'frame.png'
			);
			const filter = flags[flags.indexOf('-filter_complex') + 1];
			expect(filter).toContain(`[bg][trim2]overlay=120:240:enable='${incoming}'`);
			expect(filter).toContain(`[ovrl1][trim1]overlay=120:240:enable='${outgoing}'`);
			expect(filter).toContain('[2:v]setpts=PTS-STARTPTS[trim2]');
		} finally {
			currentPlaybackTime.set(0);
			maxPlaybackTime.set(0);
		}
	});

	it.each([image, video])(
		'switches the background together with the caption at an off-frame cut',
		(background) => {
			currentPlaybackTime.set(3007);
			maxPlaybackTime.set(6000);
			try {
				const flags = createFfmpegFlags(
					[
						text('caption', 3007, 2993),
						{ ...background('outgoing'), offset: 0, duration: 3007 },
						{ ...background('incoming'), offset: 3007, duration: 2993 }
					],
					{ ...settings, format: ExportFormat.PNG },
					'cut.png'
				);
				const graph = flags[flags.indexOf('-filter_complex') + 1];
				expect(graph).toContain("[bg][trim3]overlay=(W-w)/2:(H-h)/2:enable='1'");
				expect(graph).toContain("[ovrl2][trim2]overlay=(W-w)/2:(H-h)/2:enable='0'");
				expect(graph).toContain("[ovrl1][trim1]overlay=120:240:enable='1'");
				expect(graph).toMatch(/\[3:v\][^;]+setpts=\(PTS-STARTPTS\)\/1\+3\/TB/);
			} finally {
				currentPlaybackTime.set(0);
				maxPlaybackTime.set(0);
			}
		}
	);

	it('keeps full input indices while audio filters skip generated text', () => {
		const flags = createFfmpegFlags(
			[video('video'), text('caption'), audio('voice')],
			settings,
			'output.mp4'
		);
		const filter = flags[flags.indexOf('-filter_complex') + 1];

		expect(flags.slice(0, 8)).toEqual([
			'-i',
			'blank.mp4',
			'-i',
			'video_1.mp4',
			'-i',
			'caption_2.png',
			'-i',
			'voice_3.mp3'
		]);
		expect(filter).toContain('[3:a]atrim=start=0.1:duration=2');
		expect(filter).toContain('[1:a]atrim=start=0.25:duration=4');
		expect(filter).toContain('[0:a][atrim3][atrim1]amix=inputs=3[outa]');
		expect(filter).not.toContain('[2:a]');
		expect(filter).not.toContain('[3:v]');
		expect(filter).toContain("[bg][trim2]overlay=120:240:enable='gte(t,0.5)*lt(t,1.5)'");
	});

	it('maps GIF output through palette generation without audio', () => {
		const flags = createFfmpegFlags(
			[text('caption')],
			{ ...settings, format: ExportFormat.GIF },
			'output.gif'
		);
		const filter = flags[flags.indexOf('-filter_complex') + 1];

		expect(filter).toContain(
			'[ovrl0]fps=14,split[gif0][gif1];[gif0]palettegen[p];[gif1][p]paletteuse[outgif]'
		);
		expect(flags.slice(-5)).toEqual(['-map', '[outgif]', '-loop', '0', 'output.gif']);
		expect(filter).not.toContain('amix');
	});

	it('excludes text before MP3 source inputs are reindexed', async () => {
		const rasterize = vi.fn().mockResolvedValue(new Uint8Array([2]));
		const preparedText = await prepareTextFfmpegElementsForFormat(
			[timelineText()],
			ExportFormat.MP3,
			1920,
			1080,
			{ rasterize, waitForFonts: vi.fn().mockResolvedValue(undefined) }
		);
		const flags = createFfmpegFlags(
			[video('video'), ...preparedText, audio('voice')],
			{ ...settings, format: ExportFormat.MP3 },
			'output.mp3'
		);
		const filter = flags[flags.indexOf('-filter_complex') + 1];

		expect(rasterize).not.toHaveBeenCalled();
		expect(flags.slice(0, 6)).toEqual([
			'-i',
			'blank.mp4',
			'-i',
			'video_1.mp4',
			'-i',
			'voice_2.mp3'
		]);
		expect(flags).not.toContain('caption_2.png');
		expect(filter).toContain('[2:a]atrim=start=0.1:duration=2');
		expect(filter).toContain('[1:a]atrim=start=0.25:duration=4');
		expect(flags.slice(-5)).toEqual(['-map', '[outa]', '-b:a', '224k', 'output.mp3']);
	});
});

describe('shared export sources', () => {
	it('writes one transferable buffer for twenty inputs while keeping every clip in the filter graph', async () => {
		const source = new Blob([new Uint8Array([10, 20, 30])]);
		const read = vi.spyOn(source, 'arrayBuffer');
		const clips = Array.from({ length: 20 }, (_, i) => ({
			...video('river'),
			mediaId: 'video1',
			mediaData: source,
			offset: i * 4000
		}));
		const flags = createFfmpegFlags(clips, settings, 'out.mp4');
		expect(flags.filter((arg) => arg === 'river_1.mp4')).toHaveLength(20);
		expect(flags.filter((arg) => arg === '-i')).toHaveLength(21);
		const writeFile = vi.fn(async (_name: string, bytes: Uint8Array) => {
			expect([...bytes]).toEqual([10, 20, 30]);
			structuredClone(bytes, { transfer: [bytes.buffer] });
			return true;
		});
		const deleteFile = vi.fn().mockResolvedValue(true);
		await withFfmpegInputs(clips, { writeFile, deleteFile }, async () => true);
		expect(read).toHaveBeenCalledTimes(1);
		expect(writeFile).toHaveBeenCalledTimes(1);
		expect(deleteFile).toHaveBeenCalledTimes(1);
		expect(deleteFile).toHaveBeenCalledWith('river_1.mp4');
	});

	it('keeps same-name sources separate and cleans legacy and binary inputs on failure', async () => {
		const entries = [
			{ ...video('same'), mediaId: 'old', mediaData: 'data:video/mp4;base64,AQI=' },
			{ ...video('same'), mediaId: 'new', mediaData: new Blob([new Uint8Array([3, 4])]) }
		];
		const writeFile = vi.fn().mockResolvedValue(true);
		const deleteFile = vi.fn().mockResolvedValue(true);
		await expect(
			withFfmpegInputs(entries, { writeFile, deleteFile }, async () => {
				throw new Error('failed');
			})
		).rejects.toThrow('failed');
		expect(writeFile.mock.calls).toEqual([
			['same_1.mp4', new Uint8Array([1, 2])],
			['same_2.mp4', new Uint8Array([3, 4])]
		]);
		expect(deleteFile.mock.calls).toEqual([['same_1.mp4'], ['same_2.mp4']]);
	});
});
