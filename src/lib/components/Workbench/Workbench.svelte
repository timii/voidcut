<script lang="ts">
	import { tick } from 'svelte';
	import { TEXT_ELEMENT_TYPE } from '$lib/interfaces/Timeline';
	import { addTextTimelineElement } from '$lib/utils/timeline-actions.utils';
	import { previewPlaying, selectedElement } from '../../../stores/store';
	import MediaPool from './MediaPool.svelte';
	import TimelineElementSettings from './TimelineElementSettings.svelte';

	const tabs = ['Media', 'Text'] as const;
	type Tab = (typeof tabs)[number];
	let active: Tab = 'Media';
	let buttons: HTMLButtonElement[] = [];
	let workbench: HTMLDivElement;

	$: if ($selectedElement.elementId) {
		active = $selectedElement.elementType === TEXT_ELEMENT_TYPE ? 'Text' : 'Media';
	}

	function browse(tab: Tab) {
		active = tab;
		selectedElement.set({ elementId: '', elementType: undefined });
		buttons[tabs.indexOf(tab)].focus();
	}

	function navigate(event: KeyboardEvent, index: number) {
		let next: number;
		switch (event.key) {
			case 'ArrowLeft':
				next = (index + tabs.length - 1) % tabs.length;
				break;
			case 'ArrowRight':
				next = (index + 1) % tabs.length;
				break;
			case 'Home':
				next = 0;
				break;
			case 'End':
				next = tabs.length - 1;
				break;
			default:
				return;
		}
		event.preventDefault();
		event.stopPropagation();
		browse(tabs[next]);
	}

	async function addText() {
		if (addTextTimelineElement()) {
			await tick();
			const input = workbench.querySelector('textarea');
			input?.focus();
			input?.select();
		}
	}
</script>

<div
	bind:this={workbench}
	class="flex h-full min-h-0 flex-col rounded-r-xl bg-background-highlight"
>
	<div class="tabs" role="tablist" aria-label="Workbench">
		{#each tabs as tab, index}
			<button
				type="button"
				role="tab"
				id={'tab-' + tab}
				aria-selected={active === tab}
				aria-controls={'panel-' + tab}
				tabindex={active === tab ? 0 : -1}
				bind:this={buttons[index]}
				on:click={() => browse(tab)}
				on:keydown={(event) => navigate(event, index)}>{tab}</button
			>
		{/each}
	</div>
	{#each tabs as tab}
		<div
			role="tabpanel"
			id={'panel-' + tab}
			aria-labelledby={'tab-' + tab}
			hidden={active !== tab}
			class="flex-1 min-h-0"
		>
			{#if active === tab}
				{#if $selectedElement.elementId}
					<TimelineElementSettings on:close={() => browse(tab)} />
				{:else if tab === 'Media'}
					<MediaPool />
				{:else}
					<div class="p-4">
						<button type="button" class="add-text" on:click={addText} disabled={$previewPlaying}>
							<span aria-hidden="true" class="sample">Aa</span>
							Add text
							<span aria-hidden="true" class="plus">+</span>
						</button>
					</div>
				{/if}
			{/if}
		</div>
	{/each}
</div>

<style lang="postcss">
	.tabs {
		display: flex;
		gap: 16px;
		padding: 0 16px;
		border-bottom: 1px solid theme(colors.background-icon-button);
	}
	.tabs button {
		padding: 9px 2px 7px;
		border-bottom: 2px solid transparent;
		color: theme(colors.text-color);
		font-weight: 600;
	}
	.tabs button[aria-selected='true'] {
		color: theme(colors.text-highlight);
		border-color: theme(colors.accent-color);
	}
	.tabs button:hover {
		color: white;
	}
	button:focus-visible {
		outline: 2px solid theme(colors.accent.300);
		outline-offset: -2px;
	}
	.add-text {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		padding: 10px 12px;
		border: 1px solid theme(colors.background-icon-button);
		border-radius: 6px;
		color: theme(colors.text-highlight);
		text-align: left;
	}
	.add-text:hover:enabled {
		background: theme(colors.background-timeline-row);
		border-color: theme(colors.accent-color);
	}
	.add-text:disabled {
		opacity: 0.5;
	}
	.sample {
		font-size: 1.5rem;
		line-height: 1;
		font-weight: 600;
	}
	.plus {
		margin-left: auto;
		font-size: 1.25rem;
	}
</style>
