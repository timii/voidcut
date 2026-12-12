<script lang="ts">
	import { handleFileUpload } from '$lib/utils/file.utils';
	import { isDraggedElementFromMediaPool } from '$lib/utils/utils';
	import { availableMedia } from '../../../stores/store';
	import MediaPoolElement from './MediaPoolElement.svelte';
	import MediaUpload from './MediaUpload.svelte';

	let hoverFile = false;
	let notice = '';

	async function upload(files: File[]) {
		notice = '';
		const rejected = await handleFileUpload(files);
		if (rejected.length) {
			const subject = rejected.length === 1 ? rejected[0] : rejected.length + ' files';
			notice = `Skipped ${subject}. Choose an image, video or audio file this browser can open.`;
		}
	}

	async function onDropFile(e: DragEvent) {
		e.preventDefault();
		e.stopPropagation();

		hoverFile = false;

		// get file(s) from drop
		const files = e.dataTransfer?.files;

		// only handle files when actually dropped
		if (files?.length) {
			await upload([...files]);
		}
	}

	function onHoverLeave(e: DragEvent) {
		e.preventDefault();
		e.stopPropagation();

		hoverFile = false;
	}

	function onHoverFile(e: DragEvent) {
		e.preventDefault();
		e.stopPropagation();

		// don't highlight media pool if element from media pool is hovered
		if (isDraggedElementFromMediaPool(e.dataTransfer)) {
			return;
		}

		hoverFile = true;
	}
</script>

<div
	class="h-full mediapool-container p-4 relative flex flex-col"
	on:drop={onDropFile}
	on:dragleave={onHoverLeave}
	on:dragenter={onHoverFile}
	on:dragover={onHoverFile}
	role="none"
>
	<div
		class="absolute rounded outline-dashed outline-hover-outline bg-hover-stipes inset-4"
		style="opacity: {hoverFile ? '1' : '0'};"
	></div>

	{#if notice}
		<div role="alert" class="relative flex items-start gap-2 mb-3 text-xs text-text-highlight">
			<span class="break-words min-w-0">{notice}</span>
			<button
				class="ml-auto shrink-0 w-6 h-6 rounded text-base hover:bg-background-icon-button"
				aria-label="Dismiss import message"
				on:click={() => (notice = '')}>×</button
			>
		</div>
	{/if}

	{#if $availableMedia && $availableMedia.length !== 0}
		<div
			class="flex flex-row flex-wrap content-start flex-1 min-h-0 gap-4 overflow-y-auto mediapool z-10"
		>
			{#each $availableMedia as media (media.mediaId)}
				<MediaPoolElement file={media}></MediaPoolElement>
			{/each}
		</div>
	{:else}
		<!-- No media added yet -->
		<div class="flex-1 min-h-0 overflow-y-auto">
			<MediaUpload {upload} />
		</div>
	{/if}
</div>
