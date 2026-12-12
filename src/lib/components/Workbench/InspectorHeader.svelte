<script lang="ts">
	import { createEventDispatcher } from 'svelte';
	import { TEXT_ELEMENT_TYPE, type ITimelineElement } from '$lib/interfaces/Timeline';
	import { formatTime } from '$lib/utils/time.utils';

	export let element: ITimelineElement;
	const dispatch = createEventDispatcher<{ close: undefined; reset: undefined }>();
	$: isText = element.type === TEXT_ELEMENT_TYPE;
	$: backLabel = isText ? 'Back to text clips' : 'Back to media';
</script>

<header>
	<button
		type="button"
		class="back"
		aria-label={backLabel}
		title={backLabel}
		on:click={() => dispatch('close')}
	>
		<svg
			width="16"
			height="16"
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.6"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<path d="M7 3 2 8l5 5M2 8h12" />
		</svg>
	</button>
	{#if element.type === TEXT_ELEMENT_TYPE}
		<h2>Edit text</h2>
	{:else}
		<div class="min-w-0">
			<h2 class="truncate" title={element.mediaName}>{element.mediaName}</h2>
			<div class="text-xs text-text-info capitalize">
				{element.type.toLowerCase()} · {formatTime(element.duration)}
			</div>
		</div>
	{/if}
	<button
		type="button"
		class="reset"
		title={isText ? 'Reset formatting and position' : 'Reset settings'}
		on:click={() => dispatch('reset')}>Reset</button
	>
</header>

<style lang="postcss">
	header {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	h2 {
		font-size: 14px;
		font-weight: 600;
		color: theme(colors.text-highlight);
	}
	button {
		display: grid;
		place-items: center;
		min-height: 28px;
		border-radius: 4px;
	}
	.back {
		flex: none;
		width: 28px;
		margin-left: -6px;
	}
	.reset {
		margin-left: auto;
		color: theme(colors.text-info);
		font-size: 12px;
		padding: 0 6px;
	}
	button:hover {
		color: theme(colors.text-highlight);
		background: theme(colors.background-icon-button);
	}
	@container (max-width: 190px) {
		header {
			gap: 4px;
		}
		h2 {
			font-size: 13px;
		}
		.reset {
			padding: 0 2px;
		}
	}
</style>
