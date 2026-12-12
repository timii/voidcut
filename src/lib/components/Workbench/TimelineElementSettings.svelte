<script lang="ts">
	import { createEventDispatcher } from 'svelte';
	import { MediaType } from '$lib/interfaces/Media';
	import type {
		IAudioTimelineElementSettings,
		IImageTimelineElementSettings,
		IMediaTimelineElement,
		ITimelineElement,
		ITimelineTrack,
		IVideoTimelineElementSettings,
		TimelineElementScaleMode,
		TimelineElementSpeed
	} from '$lib/interfaces/Timeline';
	import { TEXT_ELEMENT_TYPE } from '$lib/interfaces/Timeline';
	import type { PreviewAspectRatio } from '$lib/interfaces/Player';
	import { selectedElement, timelineTracks } from '../../../stores/store';
	import {
		DEFAULT_IMAGE_DURATION_MS,
		IMAGE_DURATION_PRESETS_MS,
		MAX_OPACITY,
		MAX_VOLUME,
		TIMELINE_SPEED_PRESETS,
		clampFade,
		clampNumber,
		elementCanUseDuration,
		getDefaultTimelineElementSettings,
		getTimelineDurationForSpeed,
		normalizeTimelineElementSettings
	} from '$lib/utils/timeline-settings.utils';
	import { formatTime } from '$lib/utils/time.utils';
	import { runTimelineEdit } from '$lib/utils/timeline-history.utils';
	import {
		getDisplayedScaleMode,
		MEDIA_CROP_ASPECT_RATIO_PRESETS
	} from '$lib/utils/media-transform.utils';
	import { replaceTextElementSettings } from '$lib/utils/text-overlay.utils';
	import InspectorHeader from './InspectorHeader.svelte';
	import RangeInput from './RangeInput.svelte';
	import ToggleGroup from './ToggleGroup.svelte';
	import TextElementSettings from './TextElementSettings.svelte';

	const dispatch = createEventDispatcher<{ close: undefined }>();
	let warning = '';
	let lastSelectedElementId = '';
	let cropOptionsOpen = false;

	$: selectedData = getSelectedElementData($timelineTracks, $selectedElement.elementId);
	$: if (lastSelectedElementId !== $selectedElement.elementId) {
		warning = '';
		cropOptionsOpen = false;
		lastSelectedElementId = $selectedElement.elementId;
	}

	function getSelectedElementData(tracks: ITimelineTrack[], elementId: string) {
		if (!elementId) {
			return undefined;
		}

		for (let rowIndex = 0; rowIndex < tracks.length; rowIndex++) {
			const elementIndex = tracks[rowIndex].elements.findIndex((el) => el.elementId === elementId);

			if (elementIndex > -1) {
				return { rowIndex, elementIndex, element: tracks[rowIndex].elements[elementIndex] };
			}
		}

		return undefined;
	}

	function updateSelectedElement(
		createElement: (
			element: IMediaTimelineElement,
			tracks: ITimelineTrack[],
			rowIndex: number,
			elementIndex: number
		) => IMediaTimelineElement | undefined
	) {
		if (!selectedData) {
			return;
		}

		runTimelineEdit(() =>
			timelineTracks.update((tracks) => {
				const currentElement = tracks[selectedData!.rowIndex].elements[selectedData!.elementIndex];
				if (currentElement.type === TEXT_ELEMENT_TYPE) {
					return tracks;
				}

				const nextElement = createElement(
					currentElement,
					tracks,
					selectedData!.rowIndex,
					selectedData!.elementIndex
				);

				if (!nextElement) {
					return tracks;
				}

				return tracks.map((track, rowIndex) => {
					if (rowIndex !== selectedData!.rowIndex) {
						return track;
					}

					return {
						...track,
						elements: track.elements.map((element, elementIndex) =>
							elementIndex === selectedData!.elementIndex ? nextElement : element
						)
					};
				});
			})
		);
	}

	function updateAudioSetting(
		createSettings: (
			settings: IAudioTimelineElementSettings,
			element: ITimelineElement
		) => IAudioTimelineElementSettings
	) {
		updateSelectedElement((element) => {
			const settings = normalizeTimelineElementSettings(element) as IAudioTimelineElementSettings;
			const nextSettings = createSettings(settings, element);
			warning = '';
			return { ...element, settings: nextSettings };
		});
	}

	function updateVideoSetting(
		createSettings: (
			settings: IVideoTimelineElementSettings,
			element: ITimelineElement
		) => IVideoTimelineElementSettings
	) {
		updateSelectedElement((element) => {
			const settings = normalizeTimelineElementSettings(element) as IVideoTimelineElementSettings;
			const nextSettings = createSettings(settings, element);
			warning = '';
			return { ...element, settings: nextSettings };
		});
	}

	function updateImageSetting(
		createSettings: (
			settings: IImageTimelineElementSettings,
			element: ITimelineElement
		) => IImageTimelineElementSettings
	) {
		updateSelectedElement((element) => {
			const settings = normalizeTimelineElementSettings(element) as IImageTimelineElementSettings;
			const nextSettings = createSettings(settings, element);
			warning = '';
			return { ...element, settings: nextSettings };
		});
	}

	function updateVisualScaleSetting(
		scaleMode: TimelineElementScaleMode,
		cropAspectRatio?: PreviewAspectRatio
	) {
		updateSelectedElement((element) => {
			if (element.type === MediaType.Audio) {
				return element;
			}

			const settings = normalizeTimelineElementSettings(element) as
				| IVideoTimelineElementSettings
				| IImageTimelineElementSettings;
			const nextSettings = { ...settings, scaleMode };

			if (scaleMode === 'crop' && cropAspectRatio) {
				nextSettings.cropAspectRatio = cropAspectRatio;
			} else {
				delete nextSettings.cropAspectRatio;
			}

			warning = '';
			return { ...element, settings: nextSettings };
		});
	}

	function applyScaleMode(scaleMode: Exclude<TimelineElementScaleMode, 'crop'>) {
		updateVisualScaleSetting(scaleMode);
		cropOptionsOpen = false;
	}

	function applyCropAspectRatio(cropAspectRatio: PreviewAspectRatio) {
		updateVisualScaleSetting('crop', cropAspectRatio);
	}

	function updateSpeed(speed: TimelineElementSpeed) {
		updateSelectedElement((element, tracks, rowIndex, elementIndex) => {
			if (element.type === MediaType.Image) {
				return element;
			}

			const nextDuration = getTimelineDurationForSpeed(element, speed);
			if (!elementCanUseDuration(tracks, rowIndex, elementIndex, nextDuration)) {
				warning = 'Not enough space to change speed.';
				return undefined;
			}

			// changing speed changes the visible timeline duration, so fades must stay within it
			const settings = normalizeTimelineElementSettings(element) as
				| IAudioTimelineElementSettings
				| IVideoTimelineElementSettings;
			warning = '';
			return {
				...element,
				duration: nextDuration,
				settings: {
					...settings,
					speed,
					...(element.type === MediaType.Audio
						? {
								fadeInMs: clampFade(
									(settings as IAudioTimelineElementSettings).fadeInMs,
									nextDuration
								),
								fadeOutMs: clampFade(
									(settings as IAudioTimelineElementSettings).fadeOutMs,
									nextDuration
								)
						  }
						: {})
				}
			};
		});
	}

	function updateImageDuration(duration: number) {
		updateSelectedElement((element, tracks, rowIndex, elementIndex) => {
			// settings edits should not silently push neighboring timeline elements
			if (!elementCanUseDuration(tracks, rowIndex, elementIndex, duration)) {
				warning = 'Not enough space to change duration.';
				return undefined;
			}

			warning = '';
			return { ...element, duration };
		});
	}

	function resetSettings() {
		if (selectedData?.element.type === TEXT_ELEMENT_TYPE) {
			warning = '';
			runTimelineEdit(() =>
				timelineTracks.update((tracks) =>
					replaceTextElementSettings(tracks, selectedData!.element.elementId, (settings) => ({
						...getDefaultTimelineElementSettings(TEXT_ELEMENT_TYPE),
						text: settings.text
					}))
				)
			);
			return;
		}

		updateSelectedElement((element, tracks, rowIndex, elementIndex) => {
			const defaultSettings = getDefaultTimelineElementSettings(element.type);
			const nextDuration =
				element.type === MediaType.Image
					? DEFAULT_IMAGE_DURATION_MS
					: getTimelineDurationForSpeed(element, 1);

			// resetting speed or image duration can grow the element, so keep the same overlap guard
			if (!elementCanUseDuration(tracks, rowIndex, elementIndex, nextDuration)) {
				warning = 'Not enough space to reset settings.';
				return undefined;
			}

			warning = '';
			return {
				...element,
				duration: nextDuration,
				settings: defaultSettings
			};
		});
	}

	function durationPresetDisabled(duration: number): boolean {
		if (!selectedData) {
			return true;
		}

		return !elementCanUseDuration(
			$timelineTracks,
			selectedData.rowIndex,
			selectedData.elementIndex,
			duration
		);
	}

	function getAudioSettings(element: ITimelineElement): IAudioTimelineElementSettings {
		return element.settings as IAudioTimelineElementSettings;
	}

	function getVideoSettings(element: ITimelineElement): IVideoTimelineElementSettings {
		return normalizeTimelineElementSettings(element) as IVideoTimelineElementSettings;
	}

	function getImageSettings(element: ITimelineElement): IImageTimelineElementSettings {
		return normalizeTimelineElementSettings(element) as IImageTimelineElementSettings;
	}
</script>

<div class="inspector">
	{#if selectedData}
		<InspectorHeader
			element={selectedData.element}
			on:reset={resetSettings}
			on:close={() => dispatch('close')}
		/>
		<div class="inspector-content">
			{#if warning}
				<div class="text-xs text-accent-color border border-accent-color rounded p-2">
					{warning}
				</div>
			{/if}

			{#if selectedData.element.type === TEXT_ELEMENT_TYPE}
				<TextElementSettings element={selectedData.element}></TextElementSettings>
			{:else if selectedData.element.type === MediaType.Audio}
				{@const settings = getAudioSettings(selectedData.element)}
				<RangeInput
					id="audio-volume"
					label="Volume"
					displayValue={Math.round(settings.volume * 100) + '%'}
					max={MAX_VOLUME * 100}
					step={5}
					value={settings.volume * 100}
					onInput={(value) =>
						updateAudioSetting((prev) => ({
							...prev,
							volume: clampNumber(value / 100, 0, MAX_VOLUME, 1)
						}))}
				/>

				<RangeInput
					id="audio-fade-in"
					label="Fade In"
					displayValue={formatTime(settings.fadeInMs)}
					max={selectedData.element.duration}
					step={100}
					value={settings.fadeInMs}
					onInput={(value) =>
						updateAudioSetting((prev, element) => ({
							...prev,
							fadeInMs: clampFade(value, element.duration)
						}))}
				/>

				<RangeInput
					id="audio-fade-out"
					label="Fade Out"
					displayValue={formatTime(settings.fadeOutMs)}
					max={selectedData.element.duration}
					step={100}
					value={settings.fadeOutMs}
					onInput={(value) =>
						updateAudioSetting((prev, element) => ({
							...prev,
							fadeOutMs: clampFade(value, element.duration)
						}))}
				/>

				<div class="setting-group">
					<div class="setting-label">Speed</div>
					<ToggleGroup label="Speed">
						{#each TIMELINE_SPEED_PRESETS as speed}
							<button
								type="button"
								aria-pressed={settings.speed === speed}
								on:click={() => updateSpeed(speed)}>{speed}x</button
							>
						{/each}
					</ToggleGroup>
				</div>
			{:else if selectedData.element.type === MediaType.Video}
				{@const settings = getVideoSettings(selectedData.element)}
				{@const displayedScaleMode = getDisplayedScaleMode(settings.scaleMode, cropOptionsOpen)}
				<div class="setting-group">
					<div class="setting-label">Scale</div>
					<div class="button-grid">
						<button
							type="button"
							class:active-button={displayedScaleMode === 'fill'}
							class="preset-button"
							on:click={() => applyScaleMode('fill')}
						>
							Fill
						</button>
						<button
							type="button"
							class:active-button={displayedScaleMode === 'fit'}
							class="preset-button"
							on:click={() => applyScaleMode('fit')}
						>
							Fit
						</button>
						<button
							type="button"
							class:active-button={displayedScaleMode === 'crop'}
							class="preset-button"
							aria-expanded={cropOptionsOpen}
							on:click={() => (cropOptionsOpen = !cropOptionsOpen)}
						>
							Crop
						</button>
					</div>
					{#if cropOptionsOpen}
						<div class="button-grid">
							<button type="button" class="preset-button" on:click={() => applyScaleMode('fit')}>
								Original
							</button>
							{#each MEDIA_CROP_ASPECT_RATIO_PRESETS as ratio}
								<button
									type="button"
									class:active-button={settings.scaleMode === 'crop' &&
										settings.cropAspectRatio === ratio}
									class="preset-button"
									on:click={() => applyCropAspectRatio(ratio)}
								>
									{ratio.replace('/', ':')}
								</button>
							{/each}
						</div>
					{/if}
				</div>

				<div class="setting-group">
					<div class="setting-label">Flip</div>
					<div class="grid grid-cols-2 gap-2">
						<button
							class:active-button={settings.flipHorizontal}
							class="preset-button"
							on:click={() =>
								updateVideoSetting((prev) => ({
									...prev,
									flipHorizontal: !prev.flipHorizontal
								}))}
						>
							Horizontal
						</button>
						<button
							class:active-button={settings.flipVertical}
							class="preset-button"
							on:click={() =>
								updateVideoSetting((prev) => ({
									...prev,
									flipVertical: !prev.flipVertical
								}))}
						>
							Vertical
						</button>
					</div>
				</div>

				<RangeInput
					id="video-volume"
					label="Volume"
					displayValue={Math.round(settings.volume * 100) + '%'}
					max={MAX_VOLUME * 100}
					step={5}
					value={settings.volume * 100}
					onInput={(value) =>
						updateVideoSetting((prev) => ({
							...prev,
							volume: clampNumber(value / 100, 0, MAX_VOLUME, 1)
						}))}
				/>

				<div class="setting-group">
					<div class="setting-label">Speed</div>
					<ToggleGroup label="Speed">
						{#each TIMELINE_SPEED_PRESETS as speed}
							<button
								type="button"
								aria-pressed={settings.speed === speed}
								on:click={() => updateSpeed(speed)}>{speed}x</button
							>
						{/each}
					</ToggleGroup>
				</div>

				<RangeInput
					id="video-opacity"
					label="Opacity"
					displayValue={Math.round(settings.opacity * 100) + '%'}
					max={MAX_OPACITY * 100}
					step={5}
					value={settings.opacity * 100}
					onInput={(value) =>
						updateVideoSetting((prev) => ({
							...prev,
							opacity: clampNumber(value / 100, 0, MAX_OPACITY, 1)
						}))}
				/>
			{:else if selectedData.element.type === MediaType.Image}
				{@const settings = getImageSettings(selectedData.element)}
				{@const displayedScaleMode = getDisplayedScaleMode(settings.scaleMode, cropOptionsOpen)}
				<div class="setting-group">
					<div class="setting-label">Scale</div>
					<div class="button-grid">
						<button
							type="button"
							class:active-button={displayedScaleMode === 'fill'}
							class="preset-button"
							on:click={() => applyScaleMode('fill')}
						>
							Fill
						</button>
						<button
							type="button"
							class:active-button={displayedScaleMode === 'fit'}
							class="preset-button"
							on:click={() => applyScaleMode('fit')}
						>
							Fit
						</button>
						<button
							type="button"
							class:active-button={displayedScaleMode === 'crop'}
							class="preset-button"
							aria-expanded={cropOptionsOpen}
							on:click={() => (cropOptionsOpen = !cropOptionsOpen)}
						>
							Crop
						</button>
					</div>
					{#if cropOptionsOpen}
						<div class="button-grid">
							<button type="button" class="preset-button" on:click={() => applyScaleMode('fit')}>
								Original
							</button>
							{#each MEDIA_CROP_ASPECT_RATIO_PRESETS as ratio}
								<button
									type="button"
									class:active-button={settings.scaleMode === 'crop' &&
										settings.cropAspectRatio === ratio}
									class="preset-button"
									on:click={() => applyCropAspectRatio(ratio)}
								>
									{ratio.replace('/', ':')}
								</button>
							{/each}
						</div>
					{/if}
				</div>

				<div class="setting-group">
					<div class="setting-label">Flip</div>
					<div class="grid grid-cols-2 gap-2">
						<button
							class:active-button={settings.flipHorizontal}
							class="preset-button"
							on:click={() =>
								updateImageSetting((prev) => ({
									...prev,
									flipHorizontal: !prev.flipHorizontal
								}))}
						>
							Horizontal
						</button>
						<button
							class:active-button={settings.flipVertical}
							class="preset-button"
							on:click={() =>
								updateImageSetting((prev) => ({
									...prev,
									flipVertical: !prev.flipVertical
								}))}
						>
							Vertical
						</button>
					</div>
				</div>

				<RangeInput
					id="image-opacity"
					label="Opacity"
					displayValue={Math.round(settings.opacity * 100) + '%'}
					max={MAX_OPACITY * 100}
					step={5}
					value={settings.opacity * 100}
					onInput={(value) =>
						updateImageSetting((prev) => ({
							...prev,
							opacity: clampNumber(value / 100, 0, MAX_OPACITY, 1)
						}))}
				/>

				<div class="setting-group">
					<div class="setting-label">Duration</div>
					<div class="button-grid">
						{#each IMAGE_DURATION_PRESETS_MS as duration}
							<button
								class:active-button={selectedData.element.duration === duration}
								class="preset-button"
								disabled={durationPresetDisabled(duration)}
								on:click={() => updateImageDuration(duration)}
							>
								{formatTime(duration)}
							</button>
						{/each}
					</div>
				</div>
			{/if}
		</div>
	{/if}
</div>

<style lang="postcss">
	.inspector {
		color-scheme: dark;
		container-type: inline-size;
		height: 100%;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 8px 16px 0;
		font-size: 13px;
		line-height: 18px;
	}
	.inspector-content {
		display: flex;
		flex-direction: column;
		gap: 14px;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: theme(colors.background-scrollbar-thumb) transparent;
		margin-inline: -16px;
		padding: 3px 16px 8px;
		scroll-padding: 4px;
	}
	.inspector-content > :global(*) {
		flex-shrink: 0;
	}
	.inspector :global(:focus-visible:not(input[type='number'])) {
		outline: 2px solid theme(colors.accent.300);
		outline-offset: 1px;
	}
	@container (max-width: 190px) {
		.inspector-content {
			padding-inline: 10px;
		}
	}

	.setting-group {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.button-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
	}

	.preset-button {
		border: 1px solid theme(colors.background-icon-button);
		border-radius: 6px;
		padding: 6px 8px;
		font-size: 12px;
		background: transparent;
		color: theme(colors.text-color);
	}

	.preset-button:hover:not(:disabled) {
		background: theme(colors.background-icon-button);
		color: theme(colors.text-highlight);
	}

	.active-button {
		background: theme(colors.background-stripe1);
		border-color: theme(colors.accent-color);
		color: theme(colors.text-highlight);
	}

	.preset-button:disabled {
		cursor: not-allowed;
		opacity: 0.4;
	}
	@container (max-width: 230px) {
		.button-grid,
		.setting-group .grid {
			grid-template-columns: repeat(auto-fit, minmax(min(78px, 100%), 1fr));
		}
	}
</style>
