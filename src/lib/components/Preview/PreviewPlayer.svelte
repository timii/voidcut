<script lang="ts">
	import { MediaType } from '$lib/interfaces/Media';
	import type {
		IAudioTimelineElementSettings,
		IImageTimelineElementSettings,
		ITextTimelineElement,
		IVideoTimelineElementSettings
	} from '$lib/interfaces/Timeline';
	import type { IPlayerElement, IPlayerElementsMap } from '$lib/interfaces/Player';
	import { TEXT_ELEMENT_TYPE } from '$lib/interfaces/Timeline';
	import type { ITimelineTrack } from '$lib/interfaces/Timeline';
	import {
		getCurrentMediaTime,
		getFadeVolumeMultiplier,
		syncMediaElementPlayback
	} from '$lib/utils/playback.utils';
	import { isSameAspectRatio } from '$lib/utils/utils';
	import {
		getTimelineElementSpeed,
		normalizeTimelineElementSettings
	} from '$lib/utils/timeline-settings.utils';
	import {
		getMediaTransformLayout,
		type MediaTransformLayout
	} from '$lib/utils/media-transform.utils';
	import TextOverlay from './TextOverlay.svelte';
	import {
		availableMedia,
		currentPlaybackTime,
		maxPlaybackTime,
		previewAspectRatio,
		previewPlaying,
		timelineTracks,
		windowHeight,
		windowWidth
	} from '../../../stores/store';

	let previewPlayerRef: HTMLDivElement;
	let fullWidth = true;
	let audioContext: AudioContext | undefined;
	type PreviewTimelineElement = IPlayerElement | ITextTimelineElement;

	$: timelineElements = flattenTimelineTracks($timelineTracks);

	$: previewTime =
		$currentPlaybackTime === $maxPlaybackTime && $maxPlaybackTime > 0
			? $currentPlaybackTime - 0.001
			: $currentPlaybackTime;

	// map to hold references to each player element and its properties using its elementId as a key
	let playerElementsMap: IPlayerElementsMap = {};
	$: filterPlayerElementsMap(playerElementsMap);

	let wasPlaying = false;
	$: syncPlayback($previewPlaying, $currentPlaybackTime);

	// handle preview player sizing when either window height or width change
	$: $windowWidth, $windowHeight, handleWindowWidthOrHeightChange();

	// check if preview player sizing needs to be updated on window size change
	function handleWindowWidthOrHeightChange() {
		if (!previewPlayerRef) {
			return;
		}

		// get the height and width from the preview player
		const previewBoundingRect = previewPlayerRef.getBoundingClientRect();
		const previewWidth = previewBoundingRect.width;
		const previewHeight = previewBoundingRect.height;

		// check if the current width and height of the player match the aspect ratio defined in the store
		const sameAspectRatio = isSameAspectRatio(previewWidth, previewHeight);

		// if the aspect ratio of the preview player doesn't match the on in the store
		if (!sameAspectRatio) {
			// if the height was cut off (width: 100%, height: auto) before, cut off width (width: auto, height: 100%) now and the other way around
			fullWidth = !fullWidth;
		}
	}

	// inactive clips need a pause on exit, never a seek on every playback tick
	function syncPlayback(playing: boolean, time: number) {
		if (!playing && !wasPlaying) return;
		if (playing && !wasPlaying && audioContext?.state === 'suspended') {
			audioContext.resume();
		}
		wasPlaying = playing;

		for (const { el, properties } of Object.values(playerElementsMap)) {
			if (!(el instanceof HTMLMediaElement)) continue;
			if (!playing || !isTimelineElementVisible(time, properties)) {
				if (!el.paused) el.pause();
				continue;
			}

			configureMediaElement(el, properties);
			const mediaTime = getCurrentMediaTime(properties);
			if (el.paused) {
				syncMediaElementPlayback(el, true, mediaTime, true);
			} else if (Math.abs(mediaTime - el.currentTime) > 0.2) {
				el.currentTime = mediaTime;
			}
		}
	}

	function configureMediaElement(htmlEl: HTMLMediaElement, element: IPlayerElement) {
		const speed = getTimelineElementSpeed(element);
		if (htmlEl.playbackRate !== speed) htmlEl.playbackRate = speed;
		const gainNode = getMediaGainNode(htmlEl, element);
		const volume = getMediaVolume(element);

		if (gainNode) {
			// use Web Audio gain so preview volume can go above the native media cap of 100%
			if (htmlEl.volume !== 1) htmlEl.volume = 1;
			if (gainNode.gain.value !== Math.fround(volume)) gainNode.gain.value = volume;
		} else {
			const capped = Math.max(0, Math.min(1, volume));
			if (htmlEl.volume !== capped) htmlEl.volume = capped;
		}
	}

	function getMediaVolume(element: IPlayerElement): number {
		if (element.type === MediaType.Audio) {
			const settings = normalizeTimelineElementSettings(element) as IAudioTimelineElementSettings;
			return Math.max(0, settings.volume * getFadeVolumeMultiplier(element));
		}

		if (element.type === MediaType.Video) {
			const settings = normalizeTimelineElementSettings(element) as IVideoTimelineElementSettings;
			return Math.max(0, settings.volume);
		}

		return 1;
	}

	function getMediaGainNode(
		htmlEl: HTMLMediaElement,
		element: IPlayerElement
	): GainNode | undefined {
		const playerElement = playerElementsMap[element.elementId];

		if (!playerElement) {
			return undefined;
		}

		if (playerElement.audio) {
			return playerElement.audio.gainNode;
		}

		if (!audioContext) {
			audioContext = new AudioContext();
		}

		// each media element can only be connected to one source node, so keep the node on the map
		const sourceNode = audioContext.createMediaElementSource(htmlEl);
		const gainNode = audioContext.createGain();
		sourceNode.connect(gainNode).connect(audioContext.destination);
		playerElement.audio = { sourceNode, gainNode };

		return gainNode;
	}

	// filter the given map by removing keys where the "el" property in the value is null
	function filterPlayerElementsMap(map: IPlayerElementsMap) {
		// loop through map and filter out elements where the element is null
		for (const [key, value] of Object.entries(map)) {
			if (value.el === null) {
				delete playerElementsMap[key];
			}
		}
	}

	// create a flattened array of timeline elements from a given array of tracks
	function flattenTimelineTracks(arr: ITimelineTrack[]): PreviewTimelineElement[] {
		// go through each track, return the flattened elements array and flatten the end result after all tracks have been iterated through so we end up with a flat array of all elements in all tracks
		const sources = new Map($availableMedia.map((media) => [media.mediaId, media.src]));
		const flatArr = arr.flatMap((track) =>
			track.elements.map((el) => {
				if (el.type === TEXT_ELEMENT_TYPE) {
					return el;
				}

				const playerEl: IPlayerElement = { ...el, src: sources.get(el.mediaId) };

				// if key with matching element id exists, add the media properties to the value
				playerElementsMap[playerEl.elementId] = {
					...playerElementsMap[playerEl.elementId],
					properties: playerEl
				};

				return playerEl;
			})
		);

		return flatArr.length > 0 ? flatArr : [];
	}

	function isTimelineElementVisible(time: number, element: PreviewTimelineElement): boolean {
		return time >= element.playbackStartTime && time < element.playbackStartTime + element.duration;
	}

	// calculate if given element should be displayed or not by checking if the current playback time is within the element time on the timeline
	function displayMediaElement(time: number, el: IPlayerElement) {
		return isTimelineElementVisible(time, el) ? 'unset' : 'none';
	}

	function displayVisualElement(time: number, element: IPlayerElement): string {
		return displayMediaElement(time, element) === 'none' ? 'none' : 'flex';
	}

	function getVisualLayout(element: IPlayerElement): MediaTransformLayout {
		const settings = normalizeTimelineElementSettings(element) as
			| IVideoTimelineElementSettings
			| IImageTimelineElementSettings;
		return getMediaTransformLayout(settings, $previewAspectRatio);
	}

	function getFrameStyle(layout: MediaTransformLayout): string {
		if (layout.frameSize === 'full') {
			return 'width: 100%; height: 100%;';
		}

		return layout.frameSize === 'width'
			? `width: 100%; height: auto; aspect-ratio: ${layout.frameAspectRatio};`
			: `height: 100%; width: auto; aspect-ratio: ${layout.frameAspectRatio};`;
	}

	function getVisualOpacity(element: IPlayerElement): number {
		if (element.type === MediaType.Audio) {
			return 1;
		}

		const settings = normalizeTimelineElementSettings(element) as
			| IVideoTimelineElementSettings
			| IImageTimelineElementSettings;
		return settings.opacity;
	}

	function getVisualTransform(element: IPlayerElement): string {
		if (element.type === MediaType.Audio) {
			return 'none';
		}

		const settings = normalizeTimelineElementSettings(element) as
			| IVideoTimelineElementSettings
			| IImageTimelineElementSettings;
		const x = settings.flipHorizontal ? -1 : 1;
		const y = settings.flipVertical ? -1 : 1;

		return `scale(${x}, ${y})`;
	}
</script>

<!-- set either height or width value to 100% to keep aspect ratio -->
<div
	class="relative bg-black preview-player max-h-full max-w-full"
	style="
		aspect-ratio: {$previewAspectRatio};
		{fullWidth ? 'width: 100%;' : 'height: 100%'}
	"
	bind:this={previewPlayerRef}
>
	<!-- for each element in the timeline show either text, video, audio or image -->
	{#each timelineElements as element, i (element.elementId)}
		{#if element.type === TEXT_ELEMENT_TYPE}
			{#if isTimelineElementVisible(previewTime, element)}
				<TextOverlay {element} zIndex={timelineElements.length - i}></TextOverlay>
			{/if}
		{:else if element.type === MediaType.Video}
			{@const layout = getVisualLayout(element)}
			<div
				class="absolute top-0 left-0 w-full h-full pointer-events-none items-center justify-center"
				style="
					display: {displayVisualElement(previewTime, element)};
					z-index:{timelineElements.length - i};
				"
			>
				<div class="overflow-hidden" style={getFrameStyle(layout)}>
					<!-- svelte-ignore a11y-media-has-caption -->
					<video
						data-id={element.elementId}
						data-duration={element.duration}
						preload="auto"
						class="w-full h-full pointer-events-none"
						style="
							object-fit: {layout.objectFit};
							opacity: {getVisualOpacity(element)};
							transform: {getVisualTransform(element)};
						"
						src={element.src}
						bind:this={playerElementsMap[element.elementId].el}
					></video>
				</div>
			</div>
		{:else if element.type === MediaType.Audio}
			<audio
				data-id={element.elementId}
				data-duration={element.duration}
				preload="auto"
				class="absolute top-0 left-0 w-full h-full pointer-events-none"
				style="
					display: {displayMediaElement(previewTime, element)};
					z-index:{timelineElements.length - i};
				"
				src={element.src}
				bind:this={playerElementsMap[element.elementId].el}
			></audio>
		{:else if element.type === MediaType.Image}
			{@const layout = getVisualLayout(element)}
			<div
				class="absolute top-0 left-0 w-full h-full pointer-events-none items-center justify-center"
				style="
					display: {displayVisualElement(previewTime, element)};
					z-index:{timelineElements.length - i};
				"
			>
				<div class="overflow-hidden" style={getFrameStyle(layout)}>
					<img
						src={element.src}
						alt=""
						bind:this={playerElementsMap[element.elementId].el}
						class="w-full h-full pointer-events-none"
						style="
							object-fit: {layout.objectFit};
							opacity: {getVisualOpacity(element)};
							transform: {getVisualTransform(element)};
						"
						data-id={element.elementId}
					/>
				</div>
			</div>
		{:else}
			<!-- default case that should not be reached usually -->
			<div class="no-matching-element-type"></div>
		{/if}
	{/each}
</div>
