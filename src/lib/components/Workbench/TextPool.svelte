<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import DeleteIcon from '$lib/assets/workbench/delete.png';
	import { TEXT_ELEMENT_TYPE, type ITextTimelineElement } from '$lib/interfaces/Timeline';
	import { deleteTimelineElement } from '$lib/utils/timeline-actions.utils';
	import { getTimelineTextLabel } from '$lib/utils/text-overlay.utils';
	import { formatPlaybackTime } from '$lib/utils/time.utils';
	import { hoveredTextClipId, previewPlaying, timelineTracks } from '../../../stores/store';
	import Button from '../shared/Button.svelte';

	export let openText: (clip?: ITextTimelineElement) => unknown;
	let library: HTMLDivElement;

	$: clips = $timelineTracks
		.flatMap((track, index) =>
			track.elements
				.filter((element): element is ITextTimelineElement => element.type === TEXT_ELEMENT_TYPE)
				.map((clip) => ({ clip, trackNumber: index + 1 }))
		)
		.sort((a, b) => a.clip.playbackStartTime - b.clip.playbackStartTime);

	$: if (
		$hoveredTextClipId &&
		($previewPlaying || !clips.some(({ clip }) => clip.elementId === $hoveredTextClipId))
	) {
		hoveredTextClipId.set(null);
	}

	onDestroy(() => hoveredTextClipId.set(null));

	async function removeClip(id: string, index: number) {
		if (!deleteTimelineElement(id)) return;
		await tick();
		// focus an edit action so a second keypress cannot delete another clip
		const entries = library.querySelectorAll<HTMLButtonElement>('[data-text-clip]');
		const next = entries[Math.min(index, entries.length - 1)] ?? library.querySelector('button');
		next?.focus();
	}
</script>

<div class="library" bind:this={library}>
	{#if clips.length}
		<div class="collection">
			<div class="list-header">
				<span>{clips.length} {clips.length === 1 ? 'text clip' : 'text clips'}</span>
				<button
					class="add"
					type="button"
					aria-label="Add text"
					title="Add text"
					disabled={$previewPlaying}
					on:click={() => openText()}>+</button
				>
			</div>
			<ul aria-label="Text clips">
				{#each clips as { clip, trackNumber }, index (clip.elementId)}
					{@const title = getTimelineTextLabel(clip.settings.text, clip.settings.textCase)}
					{@const time = formatPlaybackTime(clip.playbackStartTime)}
					<li
						class:is-hovered={$hoveredTextClipId === clip.elementId}
						on:pointerenter={(event) => {
							if (event.pointerType === 'mouse' && !$previewPlaying) {
								hoveredTextClipId.set(clip.elementId);
							}
						}}
						on:pointerleave={(event) => {
							if (event.pointerType === 'mouse' && $hoveredTextClipId === clip.elementId) {
								hoveredTextClipId.set(null);
							}
						}}
					>
						<button
							class="entry"
							data-text-clip={clip.elementId}
							type="button"
							{title}
							aria-label={title + ' ' + time + ' · Track ' + trackNumber}
							on:click={() => openText(clip)}
							disabled={$previewPlaying}
						>
							<span class="caption">{title}</span>
							<span class="details"
								><span class="time">{time}</span><span>Track {trackNumber}</span></span
							>
						</button>
						<button
							type="button"
							class="remove"
							title="Delete text clip"
							aria-label={'Delete ' + title + ' at ' + time + ', Track ' + trackNumber}
							disabled={$previewPlaying}
							on:click={() => removeClip(clip.elementId, index)}
						>
							<img src={DeleteIcon} alt="" width="15" height="15" />
						</button>
					</li>
				{/each}
			</ul>
		</div>
	{:else}
		<div class="h-full overflow-y-auto">
			<div class="flex min-h-full flex-col items-center justify-center gap-4 p-4 text-center">
				<p>No text clips yet.</p>
				<Button text="Add text" onClickCallback={() => openText()} disabled={$previewPlaying} />
			</div>
		</div>
	{/if}
</div>

<style lang="postcss">
	.library {
		height: 100%;
		container-type: inline-size;
	}
	.collection {
		height: 100%;
		overflow-y: auto;
		scroll-padding-top: 47px;
		--gutter: 12px;
		padding-bottom: 8px;
	}
	.list-header {
		position: sticky;
		top: 0;
		z-index: 1;
		background-color: theme(colors.background-highlight);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		padding: 8px var(--gutter) 8px calc(var(--gutter) + 4px);
		font-size: 12px;
		line-height: 16px;
		font-weight: 500;
		color: theme(colors.text-media-pool-time);
		border-bottom: 1px solid theme(colors.background-icon-button);
	}
	.add,
	.remove {
		flex: none;
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		border-radius: 4px;
	}
	.add {
		border: 1px solid theme(colors.background-icon-button);
		color: theme(colors.text-highlight);
		font-size: 20px;
		line-height: 1;
	}
	li {
		display: flex;
		gap: 4px;
		align-items: center;
		padding-right: var(--gutter);
		border-bottom: 1px solid rgb(255 255 255 / 8%);
	}
	li.is-hovered,
	.add:hover:enabled {
		background-color: theme(colors.background-timeline-row);
	}
	.entry {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 52px;
		padding: 8px 4px 8px calc(var(--gutter) + 4px);
		text-align: left;
	}
	.caption {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
		font-size: 15px;
		line-height: 20px;
		font-weight: 600;
		color: theme(colors.text-highlight);
	}
	.details {
		flex: none;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		color: theme(colors.text-media-pool-time);
		font-size: 12px;
		line-height: 16px;
		font-weight: 400;
	}
	.time {
		font-variant-numeric: tabular-nums;
	}
	.remove img {
		opacity: 0.65;
	}
	.remove:hover img,
	.remove:focus-visible img {
		opacity: 1;
	}
	.remove:hover:enabled {
		background-color: theme(colors.background-icon-button);
	}
	@container (max-width: 280px) {
		.collection {
			--gutter: 8px;
		}
		.entry {
			flex-direction: column;
			align-items: flex-start;
			justify-content: center;
			gap: 3px;
		}
		.details {
			flex-direction: row;
			flex-wrap: wrap;
			gap: 0 7px;
		}
	}
	button:focus-visible {
		outline: 2px solid theme(colors.accent.300);
		outline-offset: -2px;
	}
	button:disabled {
		opacity: 0.5;
	}
</style>
