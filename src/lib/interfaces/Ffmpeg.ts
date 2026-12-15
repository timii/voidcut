import type { MediaType } from './Media';
import type { MediaTimelineElementSettings } from './Timeline';

interface IFfmpegElementBase {
	duration: number; // duration in ms
	offset: number; // offset in ms
	fileExtension: string; // file extension
	fileName: string; // file name
}

export interface IFfmpegMediaElement extends IFfmpegElementBase {
	kind: 'media';
	mediaId?: string;
	mediaData: Blob | string | Uint8Array;
	mediaType: MediaType; // type of media
	trimFromStart: number; // how much is trimmed from the start in milliseconds
	trimFromEnd: number; // how much is trimmed from the end in milliseconds
	settings: MediaTimelineElementSettings; // settings applied to this element in preview and export
}

export interface IFfmpegTextElement extends IFfmpegElementBase {
	kind: 'text';
	mediaData: Uint8Array;
	fileExtension: 'png';
	overlayX: number;
	overlayY: number;
}

export type IFfmpegElement = IFfmpegMediaElement | IFfmpegTextElement;

export type OutputMap = Map<OutputMapKey, string[]>;

export enum OutputMapKey {
	TRIM = 'trim',
	RESET = 'reset',
	OVERLAY = 'overlay',
	ATRIM = 'atrim',
	AUDIO_MIX = 'audio_mix'
}

export enum ExportState {
	NOT_STARTED = 'not_started',
	PROCESSING = 'processing',
	COMPLETE = 'complete',
	FAILED = 'failed'
}

export enum ExportFormat {
	MP4 = 'mp4',
	GIF = 'gif',
	PNG = 'png',
	MP3 = 'mp3'
}

export enum ExportResolution {
	AUTO = 'auto',
	P480 = '480p',
	P720 = '720p',
	P1080 = '1080p'
}

export interface IExportSettings {
	format: ExportFormat;
	resolution: ExportResolution;
	compression: number;
	fileName: string;
}
