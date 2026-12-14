import type { IPlayerElement } from '$lib/interfaces/Player';
import type { ITimelineElementBounds } from '$lib/interfaces/Timeline';
import { get } from 'svelte/store';
import { previewPlaying, currentPlaybackTime, maxPlaybackTime } from '../../stores/store';
import { CONSTS } from './consts';
import { MediaType } from '$lib/interfaces/Media';
import type { IAudioTimelineElementSettings } from '$lib/interfaces/Timeline';
import {
	getTimelineElementSpeed,
	normalizeTimelineElementSettings
} from './timeline-settings.utils';

let clock: { origin: number; published: number; timer: ReturnType<typeof setInterval> } | undefined;

// only the playhead samples between media updates
export function samplePlaybackTime() {
	const time = get(currentPlaybackTime);
	if (!clock) return time;
	const now = performance.now();
	if (time !== clock.published) {
		// a seek starts a new elapsed-time interval
		clock.origin = now - time;
		clock.published = time;
	}
	return Math.min(get(maxPlaybackTime), Math.round(now - clock.origin));
}

export function pausePlayback() {
	if (clock) {
		const time = samplePlaybackTime();
		clearInterval(clock.timer);
		clock = undefined;
		currentPlaybackTime.set(time);
	}
	previewPlaying.set(false);
}

export function resumePlayback() {
	if (clock) return;
	const time = get(currentPlaybackTime);
	clock = {
		origin: performance.now() - time,
		published: time,
		timer: setInterval(() => {
			if (!clock) return;
			const next = samplePlaybackTime();
			clock.published = next;
			currentPlaybackTime.set(next);
			if (next >= get(maxPlaybackTime)) pausePlayback();
		}, CONSTS.playbackIntervalTimer)
	};
	previewPlaying.set(true);
}

// check if the current playback time is inside given element bounds
export function isPlaybackInElement(el: IPlayerElement): boolean {
	// calculate element bounds using the playback start time and the duration
	const elBounds: ITimelineElementBounds = {
		start: el.playbackStartTime,
		end: el.playbackStartTime + el.duration
	};

	const playbackTime = get(currentPlaybackTime);

	// return if the current playback time is between the start and end time of the element
	return playbackTime >= elBounds.start && playbackTime < elBounds.end;
}

// get the current element time for a given media element
export function getCurrentMediaTime(el: IPlayerElement): number {
	// get the start time of the element considering the playback start time and the left trim
	const speed = getTimelineElementSpeed(el);
	const timelineElapsed = get(currentPlaybackTime) - el.playbackStartTime;
	const mediaTimeInMs = el.trimFromStart + timelineElapsed * speed;

	// calculate the time where from where the media element should be played
	return mediaTimeInMs / CONSTS.secondsMultiplier;
}

type PlayableMediaElement = Pick<HTMLMediaElement, 'currentTime' | 'pause' | 'play'>;

export function syncMediaElementPlayback(
	element: PlayableMediaElement,
	playing: boolean,
	currentMediaTime: number,
	playbackInElement: boolean
) {
	if (!playing) {
		element.pause();
		return;
	}

	if (currentMediaTime < 0 || !playbackInElement) {
		return;
	}

	element.currentTime = currentMediaTime;
	element.play();
}

export function getFadeVolumeMultiplier(el: IPlayerElement): number {
	if (el.type !== MediaType.Audio) {
		return 1;
	}

	const settings = normalizeTimelineElementSettings(el) as IAudioTimelineElementSettings;
	const playbackTime = get(currentPlaybackTime);
	const elapsed = playbackTime - el.playbackStartTime;
	const remaining = el.playbackStartTime + el.duration - playbackTime;
	let multiplier = 1;

	if (settings.fadeInMs > 0 && elapsed < settings.fadeInMs) {
		multiplier = Math.min(multiplier, Math.max(0, elapsed / settings.fadeInMs));
	}

	if (settings.fadeOutMs > 0 && remaining < settings.fadeOutMs) {
		multiplier = Math.min(multiplier, Math.max(0, remaining / settings.fadeOutMs));
	}

	return multiplier;
}
