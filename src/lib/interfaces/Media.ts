export interface IMedia {
	name: string; // name of media
	mediaId: string; // unique id of media
	type: MediaType; // enum type of media
	src: Blob | string; // original file or a data URL from an older project
	loaded: boolean; // is media finished uploading
	previewImage: string; // dataUrl string of preview image shown in the media pool
	timelineImage?: string; // dataUrl string of image used in the timeline element
	timelineFrames?: string[]; // dataUrl strings of frames used for video timeline filmstrips
	duration?: number; // duration in milliseconds (only relevant for video and audio)
}

export enum MediaType {
	Video = 'VIDEO',
	Audio = 'AUDIO',
	Image = 'IMAGE'
}
