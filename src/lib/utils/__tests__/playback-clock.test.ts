import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { currentPlaybackTime, maxPlaybackTime, previewPlaying } from '../../../stores/store';
import { pausePlayback, resumePlayback, samplePlaybackTime } from '../playback.utils';

describe('playback clock', () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
		currentPlaybackTime.set(0);
		maxPlaybackTime.set(1025);
	});

	afterEach(() => {
		pausePlayback();
		vi.useRealTimers();
	});

	it('animates between media ticks and freezes at the actual pause time', () => {
		resumePlayback();
		resumePlayback();
		vi.advanceTimersByTime(75);
		expect(get(currentPlaybackTime)).toBe(50);
		expect(samplePlaybackTime()).toBe(75);
		pausePlayback();
		vi.advanceTimersByTime(100);
		expect(get(currentPlaybackTime)).toBe(75);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('follows seeks and stops exactly at an end between ticks', () => {
		resumePlayback();
		vi.advanceTimersByTime(75);
		currentPlaybackTime.set(1000);
		expect(samplePlaybackTime()).toBe(1000);
		vi.advanceTimersByTime(50);
		expect(get(currentPlaybackTime)).toBe(1025);
		expect(get(previewPlaying)).toBe(false);
	});
});
