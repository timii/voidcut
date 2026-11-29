import { FFmpeg } from '@ffmpeg/ffmpeg';
import {
	availableMedia,
	currentPlaybackTime,
	exportOverlayOpen,
	exportSettings,
	exportState,
	ffmpegLoaded,
	ffmpegProgress,
	ffmpegProgressElapsedTime,
	ffmpegProgressPrevValue,
	maxPlaybackTime,
	outputFileName,
	previewAspectRatio,
	processedFile,
	processedFileSize,
	timelineTracks
} from '../../stores/store';
import { get } from 'svelte/store';
import { debugLog } from './utils';
import {
	ExportFormat,
	ExportState,
	type IExportSettings,
	type OutputMap,
	OutputMapKey,
	type IFfmpegElement,
	type IFfmpegMediaElement
} from '$lib/interfaces/Ffmpeg';
import { adjustingInterval } from './adjusting-interval';
import { CONSTS } from './consts';
import { MediaType } from '$lib/interfaces/Media';
import type {
	IAudioTimelineElementSettings,
	IImageTimelineElementSettings,
	IMediaTimelineElement,
	ITextTimelineElement,
	IVideoTimelineElementSettings
} from '$lib/interfaces/Timeline';
import { TEXT_ELEMENT_TYPE } from '$lib/interfaces/Timeline';
import { convertDataUrlToUIntArray, convertFileToDataUrl } from './file.utils';
import { msToS } from './time.utils';
import {
	getCompressionCrf,
	getExportFileName,
	getExportMimeType,
	getExportResolution,
	getGifFps,
	getMp3Bitrate
} from './export.utils';
import {
	getTimelineElementSpeed,
	normalizeTimelineElementSettings
} from './timeline-settings.utils';
import { getMediaVisualFilters } from './media-transform.utils';
import {
	browserTextRasterDependencies,
	createFfmpegInputFileName,
	prepareTextFfmpegElementsForFormat,
	withGeneratedTextFiles
} from './ffmpeg-text.utils';

const exportFrameRate = 60;

let ffmpeg: FFmpeg;
let workerReady: Promise<boolean>;
let elapsedTimeInterval: {
	start: () => void;
	stop: () => void;
};

// #region initliaze ffmpeg
// initialize FFmpeg, setup logging and load necessary packages
export async function initializeFfmpeg() {
	// create a new ffmpeg instance
	const worker = new FFmpeg();
	ffmpeg = worker;
	ffmpegLoaded.set(false);

	// listen to log events and print them into the console
	ffmpeg.on('log', ({ type, message }) => {
		debugLog(`[LOG] type: ${type}, message: ${message}`);
	});

	// listen to progress events and print them into the console
	worker.on('progress', ({ progress, time }) => {
		if (worker !== ffmpeg) return;
		const progressPercent = progress * 100;
		const progressRounded = Math.round(progressPercent);
		const timeInS = time / 1000000;
		debugLog(`[PROGRESS] progress: ${progressPercent} time: ${timeInS}`);

		// handle weird progress values
		const prevProgessValue = get(ffmpegProgressPrevValue);
		ffmpegProgressPrevValue.set(progressRounded);
		if (prevProgessValue < 0 || progressRounded > 100) {
			ffmpegProgress.update((prevValue) => prevValue);
		} else {
			ffmpegProgress.set(Math.max(0, Math.min(100, progressRounded)));
		}
	});

	// load ffmpeg-core inside web worker
	// it is required to call this method first as it initializes WebAssembly and other essential variables
	const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
	workerReady = worker.load({
		coreURL: `${baseURL}/ffmpeg-core.js`,
		wasmURL: `${baseURL}/ffmpeg-core.wasm`
	});

	await workerReady;
	if (ffmpeg !== worker) return;
	ffmpegLoaded.set(true);
	debugLog('[FFMPEG] Ffmpeg core packages loaded');
}

// #region entry point
// entry point when starting export
export async function callFfmpeg(settings: IExportSettings) {
	if (get(exportState) === ExportState.PROCESSING) return;
	const worker = ffmpeg;
	startTimer();

	const fileName = getExportFileName(settings);
	// each run must produce its own file before it can report success
	const outputPath = `export-${crypto.randomUUID()}.${settings.format}`;
	exportSettings.set(settings);
	outputFileName.set(fileName);
	exportState.set(ExportState.PROCESSING);
	ffmpegProgress.set(0);
	ffmpegProgressPrevValue.set(0);
	processedFileSize.set(0);

	try {
		// map timeline elements so they include all necessary information and can be used in ffmpeg
		await workerReady;
		if (worker !== ffmpeg) return;
		const mediaData = await mapTimelineElements(settings);
		if (worker !== ffmpeg) return;

		// create blank video with only black screen
		const blankVideoReturn = await createBlankVideo(worker, settings);
		if (worker !== ffmpeg) return;

		// handle error cases when executing ffmpeg and stop execution
		if (blankVideoReturn !== 0) {
			stopTimer();
			exportState.set(ExportState.FAILED);
			return;
		}

		// map elements into ffmpeg flags and parameters
		const flags = createFfmpegFlags(mediaData, settings, outputPath);

		const outputData = await withGeneratedTextFiles(
			mediaData,
			{
				writeFile: (name, data) => worker.writeFile(name, data),
				deleteFile: (name) => worker.deleteFile(name),
				logCleanupError: debugLog
			},
			async () => {
				// source files keep their existing lifecycle in the virtual filesystem
				await writeFilesToFfmpeg(worker, mediaData);
				const execReturn = await worker.exec(flags);
				if (execReturn !== 0) {
					return undefined;
				}

				const data = await worker.readFile(outputPath);
				if (!(data instanceof Uint8Array) || !data.length)
					throw new Error('Export produced no data');
				return data;
			}
		);

		if (worker !== ffmpeg) return;
		if (outputData === undefined) {
			stopTimer();
			exportState.set(ExportState.FAILED);
			return;
		}

		// stop the interval before rendering the complete state so elapsed time cannot keep ticking
		stopTimer();
		exportState.set(ExportState.COMPLETE);

		// calculate file size from processed file
		const fileSize = +(outputData.length / 1_048_576).toFixed(2);
		processedFileSize.set(fileSize);

		// write processed file into store
		processedFile.set(outputData);
		debugLog(`[FFMPEG] writing processed file into store successful`);
	} catch (error) {
		if (worker !== ffmpeg) return;
		stopTimer();
		exportState.set(ExportState.FAILED);
		debugLog(`[FFMPEG] export failed: ${error}`);
	} finally {
		if (worker === ffmpeg) {
			// a failed encode can leave a partial file or no file at all
			await worker.deleteFile(outputPath).catch(() => false);
		}
	}
}

// #region mapping timeline
// get and map timeline elements and prepare them so they can be used in ffmpeg
async function mapTimelineElements(settings: IExportSettings): Promise<IFfmpegElement[]> {
	// get all timeline elements and their properties
	const timelineElements = get(timelineTracks)
		.flatMap((track) => track.elements)
		.filter(
			(element) => settings.format !== ExportFormat.MP3 || element.type !== TEXT_ELEMENT_TYPE
		);
	const [frameWidth, frameHeight] = getAspectRatioInPx(settings).split('x').map(Number);
	const textElements = timelineElements.filter(
		(element): element is ITextTimelineElement => element.type === TEXT_ELEMENT_TYPE
	);
	const preparedText = await prepareTextFfmpegElementsForFormat(
		textElements,
		settings.format,
		frameWidth,
		frameHeight,
		{ ...browserTextRasterDependencies, logFontLoadError: debugLog }
	);
	let textIndex = 0;

	return timelineElements.map((timelineElement) => {
		if (timelineElement.type === TEXT_ELEMENT_TYPE) {
			return preparedText[textIndex++];
		}

		return mapMediaTimelineElement(timelineElement);
	});
}

function mapMediaTimelineElement(timelineElement: IMediaTimelineElement): IFfmpegMediaElement {
	const mediaElement = get(availableMedia).find(
		(media) => media.mediaId === timelineElement.mediaId
	);
	if (!mediaElement) {
		throw new Error(`Could not find source media ${timelineElement.mediaId}`);
	}

	const splitFilename = mediaElement.name.split('.');
	const fileExtension = splitFilename.length > 1 ? splitFilename.pop() ?? '' : '';
	return {
		kind: 'media',
		mediaData: convertDataUrlToUIntArray(mediaElement.src),
		duration: timelineElement.duration,
		offset: timelineElement.playbackStartTime,
		mediaType: timelineElement.type,
		fileExtension,
		fileName: timelineElement.mediaName.replace(`.${fileExtension}`, ''),
		trimFromStart: timelineElement.trimFromStart,
		trimFromEnd: timelineElement.trimFromEnd,
		settings: normalizeTimelineElementSettings(timelineElement)
	};
}

// #region blank
async function createBlankVideo(worker: FFmpeg, settings: IExportSettings) {
	// get the latest point of any element for the blank video length
	const durationMs = get(maxPlaybackTime);
	const maxLengthInS =
		settings.format === ExportFormat.PNG
			? pngFrameCount(durationMs) / exportFrameRate
			: msToS(durationMs);

	// create a "video" with just a black screen and no audio
	// we will overlay every element on top of this "base" video
	const flags: string[] = [];

	// get the correct px values from the defined aspect ratio
	const aspectRatio = getAspectRatioInPx(settings);
	flags.push(
		'-f',
		'lavfi',
		'-i',
		`color=size=${aspectRatio}:rate=${exportFrameRate}:color=black`,
		'-f',
		'lavfi',
		'-i',
		'anullsrc=channel_layout=stereo:sample_rate=44100',
		'-t',
		`${maxLengthInS}`,
		'blank.mp4'
	);

	// execute the blank video creation command and wait until its done
	return worker.exec(flags);
}

// #region flags
// use the mapped timeline elements to dynamically create the necessary
// ffmpeg flags and parameters
export function createFfmpegFlags(
	mediaData: IFfmpegElement[],
	settings: IExportSettings,
	fileName: string
): string[] {
	const flags: string[] = [];

	// include the blank video as the first input
	flags.push('-i', 'blank.mp4');

	// add each media element as an input for ffmpeg
	for (let i = 1; i <= mediaData.length; i++) {
		const fileName = createFileName(i, mediaData[i - 1]);

		// push the -i flag with the input name
		flags.push('-i', fileName);
	}

	flags.push('-filter_complex');

	// keep track of all the output variables so we can use them in the filter_complex string
	const outputMap: OutputMap = new Map<OutputMapKey, string[]>();

	// append strings created in the steps to this string
	let filterComplexString = '';
	const needsVideo = settings.format !== ExportFormat.MP3;
	const needsAudio = settings.format === ExportFormat.MP4 || settings.format === ExportFormat.MP3;
	let finalVideoStream = '';
	let finalAudioStream = '';

	// --------------------------------------
	// 1. video processing (except for audio elements)
	// --------------------------------------

	if (needsVideo) {
		// 1.1 trim element videos and shift their timeline forward accordingly so that they appear at the correct times
		const outputResolution = getAspectRatioInPx(settings);
		const updateVideosString = updateElementVideos(mediaData, outputMap, outputResolution);
		filterComplexString += updateVideosString;

		// 1.2 reset the blank video’s (background video) timestamp to the start
		const resetTimestampString = resetBackgroundVideoTimestamp(outputMap);
		filterComplexString += resetTimestampString;

		// 1.3 overlay each element starting from the last timeline row
		const overlayString = overlayElements(mediaData, outputMap);
		filterComplexString += overlayString;

		finalVideoStream = outputMap.get(OutputMapKey.OVERLAY)![0];
	}

	// --------------------------------------
	// 2. audio processing (except for images)
	// --------------------------------------

	if (needsAudio) {
		// 2.1 trim the element audios, resets timestamps and delays them accodingly to their offset
		const updateAudiosString = updateElementAudios(mediaData, outputMap);
		filterComplexString += updateAudiosString;

		// 2.2 mixes the background audio with all overlay audio tracks
		const mixingAudiosString = mixAudioStreams(outputMap);
		filterComplexString += mixingAudiosString;

		finalAudioStream = outputMap.get(OutputMapKey.AUDIO_MIX)![0];
	}

	const outputStreams = getOutputStreams(settings, finalVideoStream, finalAudioStream);
	filterComplexString += outputStreams.filterComplex;

	// push final filter_complex into flags array
	flags.push(normalizeFilterComplex(filterComplexString));

	appendOutputFlags(flags, settings, fileName, outputStreams.video, outputStreams.audio);

	debugLog(`[FFMPEG] flags: ${flags}`);

	return flags;
}

function normalizeFilterComplex(filterComplex: string): string {
	// a trailing semicolon creates an empty filter segment, which ffmpeg reports as "No such filter: ''"
	return filterComplex.replace(/;+$/g, '');
}

function getOutputStreams(
	settings: IExportSettings,
	finalVideoStream: string,
	finalAudioStream: string
): { filterComplex: string; video?: string; audio?: string } {
	switch (settings.format) {
		case ExportFormat.GIF: {
			const outputName = 'outgif';
			const filterComplex = `[${finalVideoStream}]fps=${getGifFps(
				settings.compression
			)},split[gif0][gif1];[gif0]palettegen[p];[gif1][p]paletteuse[${outputName}]`;
			return { filterComplex, video: outputName };
		}
		case ExportFormat.PNG:
			return { filterComplex: '', video: finalVideoStream };
		case ExportFormat.MP3:
			return { filterComplex: '', audio: finalAudioStream };
		case ExportFormat.MP4:
		default:
			return { filterComplex: '', video: finalVideoStream, audio: finalAudioStream };
	}
}

function appendOutputFlags(
	flags: string[],
	settings: IExportSettings,
	fileName: string,
	videoStream?: string,
	audioStream?: string
): void {
	switch (settings.format) {
		case ExportFormat.GIF:
			flags.push('-map', `[${videoStream}]`, '-loop', '0', fileName);
			break;
		case ExportFormat.PNG:
			// png export captures the composed timeline frame at the current playhead position
			flags.push('-ss', pngFrameTime(), '-map', `[${videoStream}]`, '-frames:v', '1', fileName);
			break;
		case ExportFormat.MP3:
			flags.push('-map', `[${audioStream}]`, '-b:a', getMp3Bitrate(settings.compression), fileName);
			break;
		case ExportFormat.MP4:
		default:
			flags.push(
				'-map',
				`[${videoStream}]`,
				'-map',
				`[${audioStream}]`,
				'-crf',
				getCompressionCrf(settings.compression),
				'-preset',
				'veryfast',
				fileName
			);
			break;
	}
}

// #region flag helpers
// a partial final frame can still contain the last caption
function pngFrameCount(durationMs: number) {
	return Math.max(1, Math.ceil((durationMs * exportFrameRate) / 1000));
}

function pngFrameTime() {
	const lastFrame = pngFrameCount(get(maxPlaybackTime)) - 1;
	const currentFrame = Math.floor((get(currentPlaybackTime) * exportFrameRate) / 1000);
	return (Math.min(currentFrame, lastFrame) / exportFrameRate).toFixed(6);
}

function getExportSourceDurationInMs(element: IFfmpegMediaElement): number {
	if (element.mediaType === MediaType.Image) {
		return element.duration;
	}

	// timeline duration is already speed-adjusted; ffmpeg trim still needs source-media time
	return Math.round(element.duration * getFfmpegElementSpeed(element));
}

function getFfmpegElementSpeed(element: IFfmpegMediaElement): number {
	if (element.mediaType === MediaType.Image) {
		return 1;
	}

	return getTimelineElementSpeed({
		elementId: '',
		mediaId: '',
		mediaName: element.fileName,
		mediaImage: '',
		type: element.mediaType,
		duration: element.duration,
		maxDuration: undefined,
		playbackStartTime: element.offset,
		trimFromStart: element.trimFromStart,
		trimFromEnd: element.trimFromEnd,
		settings: element.settings
	});
}

function getAudioFilterChain(element: IFfmpegMediaElement): string {
	if (element.mediaType === MediaType.Image) {
		return '';
	}

	const speed = getFfmpegElementSpeed(element);
	const settings = element.settings as
		| IAudioTimelineElementSettings
		| IVideoTimelineElementSettings;
	const filters: string[] = [];

	if (speed !== 1) {
		// UI presets stay in ffmpeg atempo's simple range, so one filter is enough here
		filters.push(`atempo=${speed}`);
	}

	filters.push(`volume=${settings.volume}`);

	if (element.mediaType === MediaType.Audio) {
		const audioSettings = settings as IAudioTimelineElementSettings;
		const durationInS = msToS(element.duration);
		const fadeInInS = Math.min(msToS(audioSettings.fadeInMs), durationInS);
		const fadeOutInS = Math.min(msToS(audioSettings.fadeOutMs), durationInS);

		if (fadeInInS > 0) {
			filters.push(`afade=t=in:st=0:d=${fadeInInS.toFixed(2)}`);
		}

		if (fadeOutInS > 0) {
			const start = Math.max(0, durationInS - fadeOutInS);
			filters.push(`afade=t=out:st=${start.toFixed(2)}:d=${fadeOutInS.toFixed(2)}`);
		}
	}

	return filters.length > 0 ? `,${filters.join(',')}` : '';
}

// handle trimming, timestamps and delays for the video streams
function updateElementVideos(
	mediaData: IFfmpegElement[],
	outputMap: OutputMap,
	outputResolution: string
): string {
	// create a "trim" key with an empty array that will keep track of the output variable names to be used later
	outputMap.set(OutputMapKey.TRIM, []);

	let trimString = '';

	// loop through all elements beginning from the last and ending with the first element
	for (let i = mediaData.length - 1; i >= 0; i--) {
		// get current element
		const curEl = mediaData[i];

		// if current element is an audio element, skip current iteration since there is no video stream to offset or trim
		if (curEl.kind === 'media' && curEl.mediaType === MediaType.Audio) {
			// get the previous array
			const prevMapValue = outputMap.get(OutputMapKey.TRIM) ?? '';
			// add 'null' into map value so the overlay later knows to skip it
			outputMap.set(OutputMapKey.TRIM, [...prevMapValue, 'null']);
			continue;
		}

		// get all necessary properties and convert them to seconds with two digits after the dot
		const offsetInS = msToS(curEl.offset);
		const durationInS = msToS(
			curEl.kind === 'text' ? curEl.duration : getExportSourceDurationInMs(curEl)
		);
		const trimFromStart = curEl.kind === 'text' ? 0 : +msToS(curEl.trimFromStart).toFixed(2);
		const speed = curEl.kind === 'text' ? 1 : getFfmpegElementSpeed(curEl);

		// decrement indeces
		const inputIndex = i + 1;
		const outputName = `trim${inputIndex}`;
		const visualFilters =
			curEl.kind === 'text'
				? []
				: getMediaVisualFilters(
						curEl.settings as IVideoTimelineElementSettings | IImageTimelineElementSettings,
						outputResolution
				  );
		const visualFilterChain = visualFilters.length > 0 ? `,${visualFilters.join(',')}` : '';
		const timestampExpression =
			curEl.kind === 'text'
				? `PTS-STARTPTS+${offsetInS}/TB`
				: `(PTS-STARTPTS)/${speed}+${offsetInS}/TB`;

		// build the filter string for current element by appending it to the previous element(s)
		trimString += `[${inputIndex}:v]trim=start=${trimFromStart}:duration=${durationInS},setpts=${timestampExpression}${visualFilterChain}[${outputName}];`;

		// get the previous array
		const prevMapValue = outputMap.get(OutputMapKey.TRIM) ?? '';
		// add the output name of created filter into map value
		outputMap.set(OutputMapKey.TRIM, [...prevMapValue, outputName]);
	}

	return trimString;
}

// reset the blank video’s (background video) timestamp to the start
function resetBackgroundVideoTimestamp(outputMap: OutputMap): string {
	const outputName = 'bg';
	// create the string to reset the background video timestamp to the start
	const resetString = `[0:v]setpts=PTS-STARTPTS[${outputName}];`;

	// add the output name to the map with only one element as the value
	outputMap.set(OutputMapKey.RESET, [outputName]);

	return resetString;
}

// handle overlapping elements in the correct order
function overlayElements(mediaData: IFfmpegElement[], outputMap: OutputMap): string {
	let overlayString = '';

	// keep track of the output name from the last overlay
	let outputName = null;

	// get all elements to overlay
	const overlayElements = outputMap.get(OutputMapKey.TRIM)!;

	// loop through all elements beginning from the last and ending with the first element to correctly overlay them
	for (let i = mediaData.length - 1; i >= 0; i--) {
		// get current element
		const curEl = mediaData[i];

		// determine what element is the background for the overlay (first iteration is the blank video)
		const outputToOverlayOn = outputName ?? outputMap.get(OutputMapKey.RESET)![0];

		// get the next element and remove it from the array
		const nextElement = overlayElements.shift();

		// if the next element should be skipped, continue to next iteration
		if (nextElement === 'null') {
			continue;
		}

		// if there is no next element break out of loop
		if (!nextElement) {
			break;
		}

		// use the current i to create a "unique" output name
		outputName = `ovrl${i}`;

		// get all necessary properties and convert them to seconds with two digits after the dot
		const startInS = msToS(curEl.offset);
		const endInS = msToS(curEl.offset + curEl.duration);

		// build string with times for when to show the overlay for each element and center element on the x and y axis
		const position =
			curEl.kind === 'text' ? `${curEl.overlayX}:${curEl.overlayY}` : '(W-w)/2:(H-h)/2';
		overlayString += `[${outputToOverlayOn}][${nextElement}]overlay=${position}:enable='gte(t,${startInS})*lt(t,${endInS})'[${outputName}];`;
	}

	// add the output name of the last overlay to the map
	outputMap.set(OutputMapKey.OVERLAY, [outputName ?? outputMap.get(OutputMapKey.RESET)![0]]);

	return overlayString;
}

// handle trimming, timestamps and delays for the audio streams
function updateElementAudios(mediaData: IFfmpegElement[], outputMap: OutputMap): string {
	let atrimString = '';

	// add the background audio to the output map
	outputMap.set(OutputMapKey.ATRIM, ['0:a']);

	// loop through all elements beginning from the last and ending with the first element
	for (let i = mediaData.length - 1; i >= 0; i--) {
		// get current element
		const curEl = mediaData[i];

		// if current element is an image, skip current iteration since there is no audio stream to offset or trim
		if (curEl.kind === 'text' || curEl.mediaType === MediaType.Image) {
			continue;
		}

		// get all necessary properties and convert them to seconds with two digits after the dot
		const durationInS = +msToS(getExportSourceDurationInMs(curEl)).toFixed(2);
		const trimFromStart = +msToS(curEl.trimFromStart).toFixed(2);
		const audioFilters = getAudioFilterChain(curEl);

		// decrement indeces
		const inputIndex = i + 1;
		const outputName = `atrim${inputIndex}`;

		// build the filter string for current element by appending it to the previous element(s)
		atrimString += `[${inputIndex}:a]atrim=start=${trimFromStart}:duration=${durationInS},asetpts=PTS-STARTPTS${audioFilters},adelay=${curEl.offset}:all=1[${outputName}];`;

		// get the previous array
		const prevMapValue = outputMap.get(OutputMapKey.ATRIM) ?? '';
		// add the output name of created filter into map value
		outputMap.set(OutputMapKey.ATRIM, [...prevMapValue, outputName]);
	}

	return atrimString;
}

// handle mixing all updated audio streams with the background audio stream
function mixAudioStreams(outputMap: OutputMap): string {
	const outputName = 'outa';

	// get all audio streams and their length from the map
	const allAudioStreams = outputMap.get(OutputMapKey.ATRIM)!;
	const amountOfAudioStreams = allAudioStreams.length;

	// join all audio streams into one string and each stream surrounded by "[]"
	let audioString = `[${allAudioStreams.join('][')}]`;

	// build audio mixing string
	audioString += `amix=inputs=${amountOfAudioStreams}[${outputName}]`;

	// add output name of filter into map
	outputMap.set(OutputMapKey.AUDIO_MIX, [outputName]);

	return audioString;
}

// #region write files
// write given video data into ffmpeg.wasm filesystem
async function writeFilesToFfmpeg(worker: FFmpeg, mediaData: IFfmpegElement[]) {
	for (const [i, el] of mediaData.entries()) {
		if (el.kind === 'text') {
			continue;
		}
		const fileName = createFileName(i + 1, el);

		await worker.writeFile(fileName, el.mediaData);
	}
}

// #region create file name
// create a ffmpeg input file name string using the given index, media name and file extension
function createFileName(index: number, mediaElement: IFfmpegElement) {
	return createFfmpegInputFileName(index, mediaElement);
}

// #region download output
// convert output data into blob and download it
export function downloadOutput() {
	const data = get(processedFile);
	const settings = get(exportSettings);
	const a = document.createElement('a');
	a.href = URL.createObjectURL(
		new Blob([data.buffer as ArrayBuffer], { type: getExportMimeType(settings.format) })
	);
	a.download = getExportFileName(settings);

	setTimeout(() => {
		a.click();
	}, 1000);
}

// #region clean up
// clean up everything and reset store variables
export async function terminateFfmpegExecution() {
	// terminate all api calls and web worker
	stopTimer();
	ffmpeg.terminate();

	// reset store values
	exportState.set(ExportState.NOT_STARTED);
	exportOverlayOpen.set(false);

	// initialize ffmpeg again so its directly usable again
	await initializeFfmpeg();
}

// #region export timer
// set up the interval for updating the elapsed time
function startTimer(): void {
	//reset the previous store value
	ffmpegProgressElapsedTime.set(0);

	const intervalCallback = () => {
		ffmpegProgressElapsedTime.update((value) => value + CONSTS.exportIntervalTimer);
	};

	const doError = () => {
		// console.warn('The drift exceeded the interval.');
	};

	// set up and start self adjusting interval
	elapsedTimeInterval = adjustingInterval(intervalCallback, CONSTS.exportIntervalTimer, doError);
	elapsedTimeInterval.start();
}

// clear the interval
function stopTimer(): void {
	if (elapsedTimeInterval) {
		elapsedTimeInterval.stop();
	}
}

// get the height and width of the current aspect ratio defined in the store (in the format VALUExVALUE)
function getAspectRatioInPx(settings: IExportSettings): string {
	const aspectRatio = get(previewAspectRatio);

	// return the mapped aspect ratio to the correct px values
	return getExportResolution(settings.resolution, aspectRatio);
}

// #region waveform
// generates an image of the waveform from a given file using ffmpeg
export async function generateAudioWaveform(file: File, size?: string) {
	// convert audio file to DataUrl and then UIntArray first
	const audioDataUrl = await convertFileToDataUrl(file);
	const audioUIntArray = await convertDataUrlToUIntArray(audioDataUrl);

	// calculate the output image size
	const imageSize = size && size !== '' ? size : getMediaPoolImageSize();

	const inputName = 'audioInput.wav';
	const outputName = 'audioOutput.png';
	// write audio in ffmpeg.wasm filesystem
	await ffmpeg.writeFile(inputName, audioUIntArray);

	const flags = [
		'-i',
		inputName,
		'-filter_complex',
		`aformat=channel_layouts=mono,compand=gain=7:soft-knee=1,showwavespic=s=${imageSize}:colors=#ff981a`,
		'-frames:v',
		'1',
		outputName
	];
	// execute ffmpeg with the created flags
	const execReturn = await ffmpeg.exec(flags);

	// handle error cases when executing ffmpeg and stop execution
	if (execReturn !== 0) {
		return undefined;
	}

	// read output file from ffmpeg.wasm
	const outputData = (await ffmpeg.readFile(outputName)) as Uint8Array;

	// turn outpout UIntArray into dataUrl
	const blob = new Blob([outputData.buffer as ArrayBuffer], { type: 'image/png' });
	const dataUrl = await convertFileToDataUrl(blob as File);

	return dataUrl;
}

// gets the default image size for the waveform
function getMediaPoolImageSize(): string {
	// create the size string out of the const values for the media pool dimensions
	return `${CONSTS.mediaPoolElementWidth}x${CONSTS.mediaPoolElementHeight}`;
}
