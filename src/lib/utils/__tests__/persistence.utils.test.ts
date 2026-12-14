import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMany, setMany } from 'idb-keyval';
import { get } from 'svelte/store';
import {
	availableMedia,
	currentTimelineScale,
	lastSaveTime,
	timelineTracks
} from '../../../stores/store';
import { clearStorage, restoreLastState, updateState } from '../persistence/persistence.utils';

vi.mock('idb-keyval', () => ({ getMany: vi.fn(), setMany: vi.fn(), clear: vi.fn() }));

beforeEach(async () => {
	vi.resetAllMocks();
	await clearStorage();
	availableMedia.set([]);
	timelineTracks.set([]);
	lastSaveTime.set('');
});

describe('editor backups', () => {
	it('saves the project once and excludes media from timeline-only changes', async () => {
		await updateState();
		await updateState();
		expect(setMany).toHaveBeenCalledTimes(1);
		expect(vi.mocked(setMany).mock.calls[0][0]).toHaveLength(5);

		timelineTracks.set([{ trackId: 'edited', elements: [] }]);
		await updateState();
		expect(vi.mocked(setMany).mock.calls[1][0].map(([key]) => key)).toEqual([
			'tracks',
			'last-save'
		]);
		expect(getMany).not.toHaveBeenCalled();

		await clearStorage();
		await updateState();
		expect(vi.mocked(setMany).mock.calls[2][0]).toHaveLength(5);
	});

	it('restores without immediately rewriting the project', async () => {
		vi.mocked(getMany).mockResolvedValueOnce([[], [], 40, '16/9', 'saved']);
		await restoreLastState();
		await updateState();
		expect(get(lastSaveTime)).toBe('saved');
		expect(setMany).not.toHaveBeenCalled();
	});

	it('recovers projects saved with a zero scale and persists the repair', async () => {
		vi.mocked(getMany).mockResolvedValueOnce([[], [], 0, '16/9', 'saved']);
		await restoreLastState();
		expect(get(currentTimelineScale)).toBe(40);
		await updateState();
		expect(vi.mocked(setMany).mock.calls[0][0][0]).toEqual(['timeline-scale', 40]);
	});

	it('retries failed writes without publishing an incorrect timestamp', async () => {
		vi.mocked(setMany).mockRejectedValueOnce(new Error('quota'));
		await expect(updateState()).rejects.toThrow('quota');
		expect(get(lastSaveTime)).toBe('');
		await updateState();
		expect(vi.mocked(setMany).mock.calls[1][0]).toHaveLength(5);
	});

	it('keeps edits made during an in-flight save', async () => {
		let finish: (() => unknown) | undefined;
		vi.mocked(setMany).mockImplementationOnce(
			() =>
				new Promise<undefined>((resolve) => {
					finish = () => resolve(undefined);
				})
		);
		const first = updateState();
		await Promise.resolve();
		availableMedia.set([]);
		const second = updateState();
		expect(setMany).toHaveBeenCalledTimes(1);
		finish?.();
		await Promise.all([first, second]);
		expect(vi.mocked(setMany).mock.calls[1][0].map(([key]) => key)).toEqual(['media', 'last-save']);
	});
});
