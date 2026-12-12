import { type IMedia, MediaType, type IFileMetadata } from '$lib/interfaces/Media';
import { get } from 'svelte/store';
import {
	TimelineDropArea,
	type ITimelineElement,
	type ITimelineElementBounds
} from '$lib/interfaces/Timeline';
import { availableMedia, timelineTracks } from '../../stores/store';
import { CONSTS } from './consts';
import { generateAudioWaveform } from './ffmpeg.utils';
import { createTrackWithElement, handleOverlapping, handleElementIndeces } from './timeline.utils';
import { generateId, convertMsToPx } from './utils';
import { generateAudioWaveformTimelineImage } from './waveform.utils';
import { getDefaultTimelineElementSettings } from './timeline-settings.utils';
import { runTimelineEdit } from './timeline-history.utils';

function getMediaType(file: File) {
	if (!file.size) return;
	if (file.type.startsWith('image/')) return MediaType.Image;
	if (file.type.startsWith('video/')) return MediaType.Video;
	if (file.type.startsWith('audio/')) return MediaType.Audio;
}

export function canUseMedia(media: IMedia) {
	return media.loaded && !!media.src && Object.values(MediaType).includes(media.type);
}

export function getDraggedMedia(transfer: DataTransfer | null) {
	const id = transfer?.getData(CONSTS.mediaPoolTransferKey) || transfer?.getData('text/plain');
	if (id) return get(availableMedia).find((item) => item.mediaId === id && canUseMedia(item));
}

export async function handleFileUpload(files: File[]) {
	const rejected: string[] = [];
	const pending = files.flatMap((file) => {
		const type = getMediaType(file);
		if (!type) {
			rejected.push(file.name);
			return [];
		}

		const item: IMedia = {
			name: file.name,
			mediaId: generateId(),
			type,
			loaded: false,
			previewImage: '',
			src: ''
		};
		return [{ file, item }];
	});

	// reserve the original order while decoding one file at a time
	if (pending.length) {
		availableMedia.update((media) => [...media, ...pending.map(({ item }) => item)]);
	}

	for (const { file, item } of pending) {
		try {
			const details = await readMedia(file, item.type);
			availableMedia.update((media) =>
				media.map((entry) =>
					entry.mediaId === item.mediaId ? { ...entry, ...details, loaded: true } : entry
				)
			);
		} catch {
			// a media MIME type alone doesn't guarantee that the browser can decode it
			rejected.push(file.name);
			availableMedia.update((media) => media.filter((entry) => entry.mediaId !== item.mediaId));
		}
	}
	return rejected;
}

async function readMedia(file: File, type: MediaType) {
	const src = await convertFileToDataUrl(file);
	if (type === MediaType.Image) {
		const image = new Image();
		image.src = src;
		await image.decode();
		const previewImage = drawPreview(image, image.naturalWidth, image.naturalHeight);
		return { src, previewImage, timelineImage: previewImage };
	}

	const player = document.createElement(type === MediaType.Video ? 'video' : 'audio');
	const metadata = await loadMedia(player, src);
	const duration = metadata.duration;
	if (player instanceof HTMLVideoElement) {
		if (!player.videoWidth || !player.videoHeight) throw new Error('Missing video track');
		const previewImage = drawPreview(player, player.videoWidth, player.videoHeight);
		const timelineFrames = await getVideoTimelineFrames(file, duration, previewImage);
		return { ...metadata, previewImage, timelineImage: previewImage, timelineFrames };
	}

	// a missing waveform shouldn't prevent importing playable audio
	const previewImage = await generateAudioWaveform(file).catch(() => undefined);
	const timelineImage = await generateAudioWaveformTimelineImage(
		file,
		convertMsToPx(duration)
	).catch(() => undefined);
	return { ...metadata, previewImage: previewImage ?? '', timelineImage };
}

function loadMedia(player: HTMLMediaElement, src: string): Promise<Required<IFileMetadata>> {
	return new Promise((resolve, reject) => {
		player.preload = 'auto';
		player.onerror = () => reject(new Error('Unreadable media'));
		player.onloadeddata = () => {
			const duration = Math.round(player.duration * CONSTS.secondsMultiplier);
			if (!Number.isFinite(duration) || duration <= 0) {
				reject(new Error('Invalid media duration'));
				return;
			}
			resolve({ src, duration });
		};
		player.src = src;
	});
}

function drawPreview(source: HTMLImageElement | HTMLVideoElement, width: number, height: number) {
	const canvas = document.createElement('canvas');
	canvas.width = CONSTS.mediaPoolElementWidth;
	canvas.height = CONSTS.mediaPoolElementHeight;
	const ctx = canvas.getContext('2d');
	if (!ctx) return '';

	const ratio = Math.min(canvas.width / width, canvas.height / height);
	const w = width * ratio;
	const h = height * ratio;
	ctx.drawImage(source, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
	return canvas.toDataURL();
}

// handle given media when it's dropped into the timeline
export function handleTimelineMediaDrop(
	media: IMedia,
	dropArea: TimelineDropArea,
	rowIndex?: number,
	startTime?: number
) {
	if (!canUseMedia(media)) return false;

	let maxDuration: number | undefined;

	// for images we need to handle a few properties differently
	if (media.type === MediaType.Image) {
		maxDuration = undefined;
	} else {
		maxDuration = media.duration || 3000;
	}

	// TODO: handle cases for media thats very short (such as half a second or less or so)

	// convert media type to timeline element type
	const timelineEl: ITimelineElement = {
		duration: media.duration ? media.duration : 3000, // starting duration will be the same as the maxDuration
		maxDuration: maxDuration,
		playbackStartTime: startTime ? startTime : 0,
		trimFromStart: 0,
		trimFromEnd: 0,
		mediaId: media.mediaId,
		mediaName: media.name,
		mediaImage: media.previewImage,
		timelineImage: media.timelineImage,
		timelineFrames: media.timelineFrames,
		type: media.type,
		elementId: generateId(),
		settings: getDefaultTimelineElementSettings(media.type)
	};

	// create an empty track with the newly created element
	const timelineTrack = createTrackWithElement(timelineEl);

	// each media drop is one atomic edit regardless of its destination
	return runTimelineEdit(() => switchTimelineMediaDrop());

	function switchTimelineMediaDrop() {
		// handle the element drop differently depending on where the element was dropped (timeline, divider or track)
		switch (dropArea) {
			// element dropped on the timeline but not a track or divider
			case TimelineDropArea.TIMELINE:
				// add the newly created track to the end of the timeline track array
				timelineTracks.update((arr) => [...arr, timelineTrack]);

				break;

			// element dropped on a timeline divider
			case TimelineDropArea.DIVIDER:
				// check if rowIndex is undefind, if thats the case we can't add the new track at the correct position so we break out of the switch case
				if (rowIndex === undefined) {
					break;
				}

				// add the newly created track at the given index into timeline track array
				timelineTracks.update((arr) => arr.toSpliced(rowIndex, 0, timelineTrack));
				break;

			// element dropped on a timeline track
			case TimelineDropArea.TRACK:
				// check if rowIndex or startTime is undefind, if thats the case we can't add the new element at the correct position and time so we break out of the switch cases
				if (rowIndex === undefined || startTime === undefined) {
					break;
				}

				// add new timeline element into given row index
				timelineTracks.update((tracks) => {
					// convert the dragged element bounds from px into ms
					const elBounds: ITimelineElementBounds = {
						start: timelineEl.playbackStartTime,
						end: timelineEl.playbackStartTime + timelineEl.duration
					};

					// check and handle if any elements overlap after adding the element and update the track elements if necessary
					let elements = handleOverlapping(
						elBounds,
						tracks[rowIndex].elements.map((element) => ({ ...element })),
						undefined // we also set this to be undefined since the element was was just created, so it doesn't ahve a previous index
					);

					// check and handle if the element with the updated start time is still at the correct index and if not update the track elements
					elements = handleElementIndeces(
						timelineEl,
						elBounds.start,
						elements,
						elements.length, // we use the current length here and not length - 1 since we will add the element inside the function and then the length will be increased by one and we want the index of the last element
						true
					);

					return tracks.map((track, index) =>
						index === rowIndex ? { ...track, elements } : track
					);
				});

				break;

			default:
				// shouldn't be reachable
				console.error(`No correct drop area was provided: drop area ${dropArea} not defined`);
				break;
		}
		return true;
	}
}

// create multiple preview frames for video timeline filmstrips
function getVideoTimelineFrames(
	file: File,
	duration: number,
	fallbackImage: string
): Promise<string[]> {
	return new Promise((resolve) => {
		if (duration <= 0) {
			resolve([fallbackImage]);
			return;
		}

		const canvas = document.createElement('canvas');
		const video = document.createElement('video');
		const frames: string[] = [];
		const frameCount = getTimelineFrameCount(duration);
		const frameTimes = getTimelineFrameTimes(duration, frameCount);
		const videoSrc = URL.createObjectURL(file);
		const ctx = canvas.getContext('2d');

		if (!ctx) {
			URL.revokeObjectURL(videoSrc);
			resolve([fallbackImage]);
			return;
		}

		canvas.width = CONSTS.timelineFilmstripFrameWidth;
		canvas.height = CONSTS.timelineFilmstripFrameHeight;

		video.preload = 'auto';
		video.muted = true;
		video.src = videoSrc;

		const resolveWithFrames = () => {
			URL.revokeObjectURL(videoSrc);
			resolve(frames.length > 0 ? frames : [fallbackImage]);
		};

		const captureFrameAtTime = (timeInSeconds: number): Promise<void> => {
			return new Promise((frameResolve) => {
				if (timeInSeconds === 0) {
					ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
					frames.push(canvas.toDataURL('image/jpeg', 0.72));
					frameResolve();
					return;
				}

				video.onseeked = () => {
					ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
					frames.push(canvas.toDataURL('image/jpeg', 0.72));
					frameResolve();
				};

				video.onerror = () => frameResolve();
				video.currentTime = timeInSeconds;
			});
		};

		video.onloadeddata = async () => {
			for (const time of frameTimes) {
				await captureFrameAtTime(time);
			}
			video.pause();
			resolveWithFrames();
		};

		video.onerror = () => resolveWithFrames();
	});
}

function getTimelineFrameCount(duration: number): number {
	const durationInSeconds = Math.max(1, Math.ceil(duration / CONSTS.secondsMultiplier));
	const oneFrameEveryTwoSeconds = Math.ceil(durationInSeconds / 2);
	return Math.max(1, Math.min(CONSTS.timelineFilmstripMaxFrames, oneFrameEveryTwoSeconds));
}

function getTimelineFrameTimes(duration: number, frameCount: number): number[] {
	const durationInSeconds = duration / CONSTS.secondsMultiplier;

	if (frameCount === 1) {
		return [0];
	}

	return Array.from({ length: frameCount }, (_, index) => {
		const progress = index / (frameCount - 1);
		return Math.max(0, Math.min(durationInSeconds - 0.05, durationInSeconds * progress));
	});
}

// convert a given file into a data url string
export function convertFileToDataUrl(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		if (!FileReader) {
			console.error('Error getting FileReader');
			reject('Error getting FileReader');
		}

		const fr = new FileReader();

		// read file content as a dataUrl
		fr.readAsDataURL(file);

		// add eventlistener to when the FileReader finished loading
		fr.onload = () => {
			// return result of the reader as a dataUrl
			resolve(fr.result as string);
		};

		// add eventlistener to when the FileReader throws an error
		fr.onerror = (err) => {
			console.error('Error while converting File to DataUrl', err);
			reject(err);
		};
	});
}

// source: https://gist.github.com/borismus/1032746
// convert a base64 string into a binary UInt8Array
export function convertDataUrlToUIntArray(dataUrl: string) {
	const BASE64_MARKER = ';base64,';
	const base64Index = dataUrl.indexOf(BASE64_MARKER) + BASE64_MARKER.length;
	const base64 = dataUrl.substring(base64Index);
	const raw = window.atob(base64);
	const rawLength = raw.length;
	const array = new Uint8Array(new ArrayBuffer(rawLength));

	for (let i = 0; i < rawLength; i++) {
		array[i] = raw.charCodeAt(i);
	}
	return array;
}
