<script lang="ts">
	import { MediaType, type IMedia } from '$lib/interfaces/Media';
	import { CONSTS } from '$lib/utils/consts';
	import DeleteIcon from '$lib/assets/workbench/delete.png';
	import { formatTime } from '$lib/utils/time.utils';
	import { deleteMediaFromProject } from '$lib/utils/media-actions.utils';
	import { canUseMedia } from '$lib/utils/file.utils';

	export let file: IMedia;

	let isHovering = false;
	let failedPreview = '';
	$: usable = canUseMedia(file);
	// the timeline waveform can be ready before FFmpeg loads the thumbnail generator
	$: preview =
		file.previewImage ||
		(file.type === MediaType.Audio && file.timelineImage
			? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(file.timelineImage)
			: '');
	$: hasPreview = usable && preview && preview !== failedPreview;

	// handle on drag start
	function onDragElement(e: DragEvent) {
		if (!usable) {
			e.preventDefault();
			return;
		}
		// WebKit can strip custom formats, so also pass the local ID as plain text
		e.dataTransfer?.setData(CONSTS.mediaPoolTransferKey, file.mediaId);
		e.dataTransfer?.setData('text/plain', file.mediaId);
		if (!hasPreview) return;

		// create temporary image element that holds the drag image
		const img = new Image();
		img.src = preview;

		// manually set the drag image so it loads directly when dragging
		e.dataTransfer?.setDragImage(
			img,
			// center the drag image
			CONSTS.mediaPoolElementWidth / 2,
			CONSTS.mediaPoolElementHeight / 2
		);
	}

	// handle deleting a media pool element
	function deleteElement() {
		// TODO: show a dialog before deleting it with a warning that the timeline elements will also be deleted
		deleteMediaFromProject(file.mediaId);
	}
</script>

<div class="flex flex-col items-center element-container">
	<div
		class="media relative rounded-lg p-[1px] border-accent-color border"
		class:cursor-grab={usable}
		style="
			width: {CONSTS.mediaPoolElementWidth}px;
			height: {CONSTS.mediaPoolElementHeight}px;
			background-color: {hasPreview && file.type === MediaType.Audio ? '#cc7000' : ''};
		"
		draggable={usable}
		on:dragstart={onDragElement}
		on:mouseenter={() => (isHovering = true)}
		on:mouseleave={() => (isHovering = false)}
		role="none"
	>
		{#if !file.loaded}
			<div
				class="w-full h-full rounded-[6px] bg-hover-stipes animate-loadingStripes bg-[length:300%_200%]"
			></div>
		{:else if hasPreview}
			<img
				src={preview}
				alt=""
				draggable="false"
				class="w-full h-full rounded-[6px]"
				on:error={() => (failedPreview = preview)}
			/>
		{:else}
			<div
				class="flex flex-col items-center justify-center gap-1 w-full h-full rounded-[6px] bg-background-color text-text-info text-xs"
			>
				<svg
					width="20"
					height="20"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path d="M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h4" />
				</svg>
				{usable ? 'No preview' : 'Unavailable'}
			</div>
		{/if}

		<!-- if the file has a duration show it in the element -->
		{#if file.duration && hasPreview}
			<span
				class="absolute bottom-2 left-2 font-medium text-xxs bg-background-media-pool-time pb-[1px] px-1 rounded opacity-80"
				>{formatTime(file.duration)}</span
			>
		{/if}

		<button
			on:click={deleteElement}
			class:pointer-events-none={!isHovering}
			class="cursor-pointer rounded hover:opacity-100 absolute top-2 right-2 bg-background-media-pool-time p-1 opacity-80 transition-opacity delete-button"
			style="opacity: {isHovering ? '0.8' : '0'};"
			tabindex={isHovering ? 0 : -1}
		>
			<img src={DeleteIcon} alt="delete media" width="14" draggable="false" />
		</button>
	</div>
	<span class="h-auto mt-1 text-xxs font-medium text-text-media-pool-time truncate w-[128px]"
		>{file.name}</span
	>
</div>
