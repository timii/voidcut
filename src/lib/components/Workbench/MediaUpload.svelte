<script lang="ts">
	import MediaUploadImage from '$lib/assets/workbench/media-upload.png';
	import Button from '../shared/Button.svelte';
	import UploadIcon from '$lib/assets/workbench/upload.png';
	export let upload: (files: File[]) => Promise<unknown>;
	export let retry: boolean;

	let inputElementRef: HTMLInputElement;

	function onMediaUpload() {
		const files = Array.from(inputElementRef.files ?? []);
		// allow the same file to be picked again after a failed import
		inputElementRef.value = '';
		if (files.length) return upload(files);
	}

	// open media upload on click
	function onButtonClick() {
		inputElementRef.click();
	}
</script>

<div
	class="flex flex-col items-center gap-4 media-upload z-10 relative mb-auto"
	class:mt-auto={!retry}
>
	{#if !retry}
		<img src={MediaUploadImage} class="media-upload-image" alt="Media Upload" />
		<div class="flex flex-col w-full max-w-[16rem] text-center media-upload-info">
			<span>No media yet.</span>
			<span class="text-sm text-text-info">Upload or drop images, video or audio here.</span>
		</div>
	{/if}
	<input
		class="hidden"
		id="media-upload"
		type="file"
		multiple
		accept="image/*,video/*,audio/*"
		on:change={onMediaUpload}
		bind:this={inputElementRef}
	/>
	<Button text="Upload Media" onClickCallback={onButtonClick} icon={UploadIcon}></Button>
</div>
