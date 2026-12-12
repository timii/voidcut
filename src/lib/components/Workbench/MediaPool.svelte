<script lang="ts">
	import { handleFileUpload } from '$lib/utils/file.utils';
	import { isDraggedElementFromMediaPool } from '$lib/utils/utils';
	import { availableMedia } from '../../../stores/store';
	import MediaPoolElement from './MediaPoolElement.svelte';
	import MediaUpload from './MediaUpload.svelte';

	let hoverFile = false;
	let skipped: string[] = [];
	$: hasMedia = $availableMedia?.length > 0;

	async function upload(files: File[]) {
		skipped = [];
		skipped = await handleFileUpload(files);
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
	class:empty={!hasMedia}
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

	{#if skipped.length}
		<div role="alert" class="notice">
			<svg
				width="20"
				height="20"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path
					d="M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3zM12 9v4M12 17h.01"
				/>
			</svg>
			<strong>{skipped.length === 1 ? 'File skipped' : skipped.length + ' files skipped'}</strong>
			<button type="button" aria-label="Dismiss import message" on:click={() => (skipped = [])}
				>×</button
			>
			<div class="details">
				{#if skipped.length === 1}
					<div class="truncate font-medium text-white" title={skipped[0]}>{skipped[0]}</div>
				{/if}
				Try a supported image, video or audio file.
			</div>
		</div>
	{/if}

	{#if hasMedia}
		<div
			class="flex flex-row flex-wrap content-start flex-1 min-h-0 gap-4 overflow-y-auto mediapool z-10"
		>
			{#each $availableMedia as media (media.mediaId)}
				<MediaPoolElement file={media}></MediaPoolElement>
			{/each}
		</div>
	{:else}
		<MediaUpload {upload} retry={skipped.length > 0} />
	{/if}
</div>

<style lang="postcss">
	.mediapool-container {
		container-type: inline-size;
	}
	.empty {
		overflow-y: auto;
	}
	.empty .notice {
		max-width: 24rem;
		margin: auto auto 1rem;
	}
	.notice {
		position: relative;
		display: grid;
		grid-template-columns: 20px minmax(0, 1fr) 24px;
		align-items: center;
		gap: 4px 8px;
		width: 100%;
		margin-bottom: 12px;
		padding: 10px 12px;
		border: 1px solid theme(colors.amber.400 / 45%);
		border-radius: 8px;
		background: theme(colors.amber.500 / 10%);
		color: theme(colors.amber.300);
		font-size: 14px;
		line-height: 1.35;
	}
	.details {
		grid-column: 2 / -1;
		font-size: 13px;
		line-height: 1.45;
		color: theme(colors.amber.50);
	}
	.details div {
		margin-bottom: 2px;
	}
	button {
		width: 24px;
		height: 24px;
		border-radius: 4px;
		font-size: 20px;
		line-height: 1;
	}
	button:hover,
	button:focus-visible {
		background: theme(colors.amber.400 / 15%);
		color: white;
	}
	@container (max-width: 230px) {
		.notice {
			padding: 8px;
			column-gap: 4px;
		}
		.details {
			grid-column: 1 / -1;
		}
	}
</style>
