<script lang="ts">
	import { onDestroy } from 'svelte';
	import { get } from 'svelte/store';
	import type {
		ITextTimelineElement,
		ITextTimelineElementSettings,
		TextAlignment,
		TextCase
	} from '$lib/interfaces/Timeline';
	import { replaceTextElementSettings } from '$lib/utils/text-overlay.utils';
	import { runTimelineEdit, timelineHistory } from '$lib/utils/timeline-history.utils';
	import { exportOverlayOpen, timelineTracks } from '../../../stores/store';

	export let element: ITextTimelineElement;

	const fontWeights = [100, 200, 300, 400, 500, 600, 700, 800, 900];
	const alignments: TextAlignment[] = ['left', 'center', 'right'];
	const cases: { value: TextCase; label: string }[] = [
		{ value: 'normal', label: 'Normal' },
		{ value: 'capitalize', label: 'Capitalize' },
		{ value: 'uppercase', label: 'Uppercase' }
	];
	let ownsHistorySession = false;
	let previousExportOpen = $exportOverlayOpen;
	let previousElementId = element.elementId;

	$: {
		if ($exportOverlayOpen && !previousExportOpen) {
			commitHistorySession();
		}
		previousExportOpen = $exportOverlayOpen;
	}
	$: if (element.elementId !== previousElementId) {
		commitHistorySession();
		previousElementId = element.elementId;
	}

	function updateSettings(
		createSettings: (settings: ITextTimelineElementSettings) => ITextTimelineElementSettings
	) {
		if (get(timelineHistory.transactionActive) && !ownsHistorySession) {
			return;
		}

		runTimelineEdit(() =>
			timelineTracks.update((tracks) =>
				replaceTextElementSettings(tracks, element.elementId, createSettings)
			)
		);
	}

	function beginHistorySession() {
		if (!ownsHistorySession) {
			ownsHistorySession = timelineHistory.begin();
		}
	}

	function commitHistorySession() {
		if (ownsHistorySession) {
			timelineHistory.commit();
			ownsHistorySession = false;
		}
	}

	function cancelHistorySession() {
		if (ownsHistorySession) {
			timelineHistory.cancel();
			ownsHistorySession = false;
		}
	}

	function historyControl(node: HTMLInputElement) {
		node.addEventListener('pointerdown', beginHistorySession);
		node.addEventListener('focus', beginHistorySession);
		node.addEventListener('keydown', beginHistorySession);
		node.addEventListener('keyup', commitHistorySession);
		node.addEventListener('blur', commitHistorySession);
		node.addEventListener('pointercancel', cancelHistorySession);
		node.addEventListener('change', commitHistorySession);

		return {
			destroy: () => {
				node.removeEventListener('pointerdown', beginHistorySession);
				node.removeEventListener('focus', beginHistorySession);
				node.removeEventListener('keydown', beginHistorySession);
				node.removeEventListener('keyup', commitHistorySession);
				node.removeEventListener('blur', commitHistorySession);
				node.removeEventListener('pointercancel', cancelHistorySession);
				node.removeEventListener('change', commitHistorySession);
				return true;
			}
		};
	}

	function updateNumber(
		event: Event,
		key: 'fontSize' | 'lineHeight' | 'letterSpacing' | 'borderRadius' | 'opacity',
		scale = 1
	) {
		const value = Number((event.currentTarget as HTMLInputElement).value) / scale;
		updateSettings((settings) => ({ ...settings, [key]: value }));
	}

	function inputValue(event: Event): string {
		return (event.currentTarget as HTMLInputElement | HTMLSelectElement).value;
	}

	function textareaValue(event: Event): string {
		return (event.currentTarget as HTMLTextAreaElement).value;
	}

	function inputChecked(event: Event): boolean {
		return (event.currentTarget as HTMLInputElement).checked;
	}

	function applyAtomic(
		createSettings: (settings: ITextTimelineElementSettings) => ITextTimelineElementSettings
	) {
		commitHistorySession();
		updateSettings(createSettings);
	}

	onDestroy(commitHistorySession);
</script>

<div class="flex flex-col gap-4">
	<div class="setting-group">
		<label class="setting-label" for="text-content">Text</label>
		<textarea
			id="text-content"
			rows="5"
			value={element.settings.text}
			on:focus={beginHistorySession}
			on:input={(event) =>
				updateSettings((settings) => ({
					...settings,
					text: textareaValue(event)
				}))}
			on:blur={commitHistorySession}
		></textarea>
	</div>

	<div class="setting-row">
		<label for="text-font-size">Font size</label>
		<span>{element.settings.fontSize}px</span>
		<input
			use:historyControl
			id="text-font-size"
			type="range"
			min="8"
			max="300"
			step="1"
			value={element.settings.fontSize}
			on:input={(event) => updateNumber(event, 'fontSize')}
		/>
	</div>

	<div class="setting-group">
		<label class="setting-label" for="text-font-weight">Weight</label>
		<select
			id="text-font-weight"
			value={element.settings.fontWeight}
			on:change={(event) =>
				applyAtomic((settings) => ({
					...settings,
					fontWeight: Number(inputValue(event))
				}))}
		>
			{#each fontWeights as weight}
				<option value={weight}>{weight}</option>
			{/each}
		</select>
	</div>

	<div class="setting-row">
		<label for="text-line-height">Line height</label>
		<span>{element.settings.lineHeight.toFixed(1)}</span>
		<input
			use:historyControl
			id="text-line-height"
			type="range"
			min="0.8"
			max="3"
			step="0.1"
			value={element.settings.lineHeight}
			on:input={(event) => updateNumber(event, 'lineHeight')}
		/>
	</div>

	<div class="setting-row">
		<label for="text-letter-spacing">Spacing</label>
		<span>{element.settings.letterSpacing}px</span>
		<input
			use:historyControl
			id="text-letter-spacing"
			type="range"
			min="-20"
			max="100"
			step="1"
			value={element.settings.letterSpacing}
			on:input={(event) => updateNumber(event, 'letterSpacing')}
		/>
	</div>

	<div class="setting-group">
		<div class="setting-label">Alignment</div>
		<div class="button-grid">
			{#each alignments as alignment}
				<button
					type="button"
					class:active-button={element.settings.textAlign === alignment}
					class="preset-button capitalize"
					aria-pressed={element.settings.textAlign === alignment}
					on:click={() => applyAtomic((settings) => ({ ...settings, textAlign: alignment }))}
					>{alignment}</button
				>
			{/each}
		</div>
	</div>

	<div class="grid grid-cols-2 gap-2">
		<button
			type="button"
			class:active-button={element.settings.italic}
			class="preset-button"
			aria-pressed={element.settings.italic}
			on:click={() => applyAtomic((settings) => ({ ...settings, italic: !settings.italic }))}
			>Italic</button
		>
		<button
			type="button"
			class:active-button={element.settings.underline}
			class="preset-button"
			aria-pressed={element.settings.underline}
			on:click={() => applyAtomic((settings) => ({ ...settings, underline: !settings.underline }))}
			>Underline</button
		>
	</div>

	<div class="setting-group">
		<div class="setting-label">Case</div>
		<div class="button-grid">
			{#each cases as textCase}
				<button
					type="button"
					class:active-button={element.settings.textCase === textCase.value}
					class="preset-button"
					aria-pressed={element.settings.textCase === textCase.value}
					on:click={() => applyAtomic((settings) => ({ ...settings, textCase: textCase.value }))}
					>{textCase.label}</button
				>
			{/each}
		</div>
	</div>

	<div class="color-row">
		<label for="text-color">Text color</label>
		<input
			use:historyControl
			id="text-color"
			type="color"
			value={element.settings.textColor}
			on:input={(event) =>
				updateSettings((settings) => ({
					...settings,
					textColor: inputValue(event)
				}))}
		/>
	</div>

	<div class="color-row">
		<label for="transparent-text-background">Transparent background</label>
		<input
			id="transparent-text-background"
			type="checkbox"
			checked={element.settings.backgroundColor === null}
			on:change={(event) =>
				applyAtomic((settings) => ({
					...settings,
					backgroundColor: inputChecked(event) ? null : settings.backgroundColor ?? '#000000'
				}))}
		/>
	</div>

	{#if element.settings.backgroundColor !== null}
		<div class="color-row">
			<label for="text-background-color">Background color</label>
			<input
				use:historyControl
				id="text-background-color"
				type="color"
				value={element.settings.backgroundColor}
				on:input={(event) =>
					updateSettings((settings) => ({
						...settings,
						backgroundColor: inputValue(event)
					}))}
			/>
		</div>
	{/if}

	<div class="setting-row">
		<label for="text-border-radius">Radius</label>
		<span>{element.settings.borderRadius}px</span>
		<input
			use:historyControl
			id="text-border-radius"
			type="range"
			min="0"
			max="300"
			step="1"
			value={element.settings.borderRadius}
			on:input={(event) => updateNumber(event, 'borderRadius')}
		/>
	</div>

	<div class="setting-row">
		<label for="text-opacity">Opacity</label>
		<span>{Math.round(element.settings.opacity * 100)}%</span>
		<input
			use:historyControl
			id="text-opacity"
			type="range"
			min="0"
			max="100"
			step="1"
			value={element.settings.opacity * 100}
			on:input={(event) => updateNumber(event, 'opacity', 100)}
		/>
	</div>
</div>

<style lang="postcss">
	.setting-row {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 8px;
		align-items: center;
	}

	.setting-row label,
	.setting-label {
		font-weight: 600;
	}

	.setting-row span {
		color: theme(colors.text-info);
		font-size: 12px;
	}

	.setting-row input[type='range'] {
		grid-column: 1 / -1;
		width: 100%;
		accent-color: theme(colors.accent-color);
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

	.preset-button:hover {
		border-color: theme(colors.accent-color);
		color: theme(colors.accent-color);
	}

	.active-button {
		background: theme(colors.background-stripe1);
		border-color: theme(colors.accent-color);
		color: theme(colors.text-highlight);
	}

	textarea,
	select {
		width: 100%;
		border: 1px solid theme(colors.background-icon-button);
		border-radius: 6px;
		background: theme(colors.background-color);
		color: theme(colors.text-color);
		padding: 6px 8px;
	}

	textarea {
		resize: vertical;
	}

	.color-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		font-weight: 600;
	}

	.color-row input {
		accent-color: theme(colors.accent-color);
	}
</style>
