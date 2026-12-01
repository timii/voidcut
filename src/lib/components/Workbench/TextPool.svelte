<script lang="ts">
	import { TEXT_ELEMENT_TYPE, type ITextTimelineElement } from '$lib/interfaces/Timeline';
	import { getTimelineTextLabel } from '$lib/utils/text-overlay.utils';
	import { formatPlaybackTime } from '$lib/utils/time.utils';
	import { previewPlaying, timelineTracks } from '../../../stores/store';
	import Button from '../shared/Button.svelte';

	export let openText: (clip?: ITextTimelineElement) => unknown;

	$: clips = $timelineTracks
		.flatMap((track, index) =>
			track.elements
				.filter((element): element is ITextTimelineElement => element.type === TEXT_ELEMENT_TYPE)
				.map((clip) => ({ clip, trackNumber: index + 1 }))
		)
		.sort((a, b) => a.clip.playbackStartTime - b.clip.playbackStartTime);
</script>

{#if clips.length}
	<div class="flex h-full flex-col px-4 py-2">
		<div class="flex items-center justify-between gap-2">
			<span class="text-sm text-text-color"
				>{clips.length} {clips.length === 1 ? 'text clip' : 'text clips'}</span
			>
			<button
				class="add"
				type="button"
				aria-label="Add text"
				title="Add text"
				disabled={$previewPlaying}
				on:click={() => openText()}>+</button
			>
		</div>
		<ul class="min-h-0 overflow-y-auto" aria-label="Text clips">
			{#each clips as { clip, trackNumber } (clip.elementId)}
				{@const title = getTimelineTextLabel(clip.settings.text, clip.settings.textCase)}
				<li>
					<button
						class="entry"
						data-text-clip={clip.elementId}
						type="button"
						{title}
						on:click={() => openText(clip)}
						disabled={$previewPlaying}
					>
						<span class="block truncate">{title}</span>
						<span class="timing block text-text-color tabular-nums"
							>{formatPlaybackTime(clip.playbackStartTime)} · Track {trackNumber}</span
						>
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

<style lang="postcss">
	.add,
	.entry {
		border-radius: 4px;
		color: theme(colors.text-highlight);
	}
	.add {
		width: 32px;
		height: 32px;
		font-size: 22px;
		line-height: 1;
	}
	.entry {
		width: 100%;
		padding: 8px;
		text-align: left;
	}
	.timing {
		font-size: 12px;
		line-height: 1.5;
	}
	li + li {
		border-top: 1px solid theme(colors.background-icon-button);
	}
	button:hover:enabled {
		background: theme(colors.background-timeline-row);
	}
	button:focus-visible {
		outline: 2px solid theme(colors.accent.300);
		outline-offset: -2px;
	}
	button:disabled {
		opacity: 0.5;
	}
</style>
