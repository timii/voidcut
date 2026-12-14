import { clear, getMany, setMany } from 'idb-keyval';
import { get, type Writable } from 'svelte/store';
import {
	availableMedia,
	currentTimelineScale,
	exportOverlayOpen,
	lastSaveTime,
	previewAspectRatio,
	restoreStateOverlayOpen,
	timelineTracks
} from '../../../stores/store';
import { CONSTS } from '../consts';
import { normalizeTimelineTracks } from '../timeline-settings.utils';
import { timelineHistory } from '../timeline-history.utils';

const stores = new Map<string, Writable<unknown>>([
	[CONSTS.tracksStorageKey, timelineTracks],
	[CONSTS.mediaStorageKey, availableMedia],
	[CONSTS.timelineScaleStorageKey, currentTimelineScale],
	[CONSTS.previewAspectRatioStorageKey, previewAspectRatio],
	[CONSTS.lastSaveStorageKey, lastSaveTime]
]);

// edits replace arrays, so unchanged media can stay in IndexedDB without another structured clone
const saved = new Map<string, unknown>();
let pending = Promise.resolve();

export function setupBackupInterval() {
	const timer = setInterval(() => {
		if (!get(restoreStateOverlayOpen) && !get(exportOverlayOpen)) {
			updateState().catch((error) => console.error('Unable to back up project', error));
		}
	}, 10000);

	return () => clearInterval(timer);
}

async function saveChanges() {
	const changes: [string, unknown][] = [];
	for (const [key, store] of stores) {
		if (key === CONSTS.lastSaveStorageKey) continue;

		const value = get(store);
		if (saved.get(key) !== value) changes.push([key, value]);
	}
	if (!changes.length) return;

	// acknowledge only the snapshot that actually committed, including its timestamp
	const timestamp = new Date().toLocaleString();
	await setMany([...changes, [CONSTS.lastSaveStorageKey, timestamp]]);
	for (const [key, value] of changes) saved.set(key, value);
	lastSaveTime.set(timestamp);
}

export function updateState() {
	pending = pending.then(saveChanges, saveChanges);
	return pending;
}

export function getState() {
	return getMany([...stores.keys()]);
}

export async function restoreLastState() {
	restoreStateOverlayOpen.set(true);
	try {
		const values = await getState();
		if (values.some((value) => value === undefined)) return;

		let index = 0;
		for (const [key, store] of stores) {
			const raw = values[index++];
			const value = key === CONSTS.tracksStorageKey ? normalizeTimelineTracks(raw) : raw;
			// earlier versions could save a zero scale after fitting a long timeline
			if (key === CONSTS.timelineScaleStorageKey && (!Number.isFinite(raw) || raw <= 0)) {
				currentTimelineScale.set(CONSTS.timelineStartingScale);
				saved.delete(key);
				continue;
			}
			store.set(value);
			saved.set(key, value);
		}
		timelineHistory.reset();
	} finally {
		restoreStateOverlayOpen.set(false);
	}
}

export function clearStorage() {
	async function clearSavedProject() {
		await clear();
		saved.clear();
	}

	pending = pending.then(clearSavedProject, clearSavedProject);
	return pending;
}
