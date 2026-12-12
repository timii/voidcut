<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import type { Action } from 'svelte/action';
	import { get } from 'svelte/store';
	import SettingRow from './SettingRow.svelte';
	import RangeInput from './RangeInput.svelte';
	import ToggleGroup from './ToggleGroup.svelte';
	import ColorPicker from '$lib/components/shared/ColorPicker.svelte';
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

	const fontWeights = [
		'Thin',
		'Extra light',
		'Light',
		'Regular',
		'Medium',
		'Semibold',
		'Bold',
		'Extra bold',
		'Black'
	];
	const alignments: TextAlignment[] = ['left', 'center', 'right'];
	const cases: Record<TextCase, { label: string; icon: string }> = {
		normal: { label: 'Normal', icon: 'Aa' },
		capitalize: { label: 'Capitalize', icon: 'Ab' },
		uppercase: { label: 'Uppercase', icon: 'AA' }
	};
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

	type Edit = (settings: ITextTimelineElementSettings) => ITextTimelineElementSettings;

	function updateSettings(edit: Edit) {
		if (get(timelineHistory.transactionActive) && !ownsHistorySession) return;
		writeSettings(edit);
	}

	function writeSettings(createSettings: Edit) {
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

	function applyAtomic(edit: Edit) {
		commitHistorySession();
		updateSettings(edit);
	}

	function setCase(value: string) {
		const textCase = value as TextCase;
		applyAtomic((settings) => ({ ...settings, textCase }));
	}

	const fitText: Action<HTMLTextAreaElement, string> = (node) => {
		async function resize() {
			await tick();
			node.style.height = 'auto';
			const borders = node.offsetHeight - node.clientHeight;
			node.style.height = node.scrollHeight + borders + 'px';
		}

		// only width changes affect wrapping, resizing the field also changes its height
		let width = 0;
		const observer = new ResizeObserver(([entry]) => {
			if (width !== entry.contentRect.width) {
				width = entry.contentRect.width;
				resize();
			}
		});
		observer.observe(node);
		return { update: resize, destroy: () => observer.disconnect() };
	};

	function finishSize(input: HTMLInputElement) {
		const value = input.valueAsNumber;
		const size = Number.isFinite(value)
			? Math.min(300, Math.max(8, Math.round(value)))
			: element.settings.fontSize;
		input.value = String(size);
		if (size !== element.settings.fontSize) {
			updateSettings((settings) => ({ ...settings, fontSize: size }));
		}
		commitHistorySession();
	}

	onDestroy(commitHistorySession);
</script>

<div class="text-settings">
	<textarea
		aria-label="Text"
		id="text-content"
		rows="3"
		placeholder="Enter text"
		use:fitText={element.settings.text}
		value={element.settings.text}
		on:focus={beginHistorySession}
		on:input={(event) => {
			const text = event.currentTarget.value;
			updateSettings((settings) => ({ ...settings, text }));
		}}
		on:blur={commitHistorySession}
	></textarea>

	<div class="type-fields">
		<SettingRow id="text-font-size" label="Font size">
			<div class="size">
				<input
					id="text-font-size"
					type="number"
					min="8"
					max="300"
					step="1"
					value={element.settings.fontSize}
					on:focus={beginHistorySession}
					on:input={(event) => {
						const input = event.currentTarget;
						if (input.validity.valid && input.value) {
							updateSettings((settings) => ({ ...settings, fontSize: input.valueAsNumber }));
						}
					}}
					on:keydown={(event) => {
						if (event.key === 'Enter') event.currentTarget.blur();
					}}
					on:blur={(event) => finishSize(event.currentTarget)}
				/>
				<span>px</span>
			</div>
		</SettingRow>
		<SettingRow id="text-font-weight" label="Weight">
			<select
				id="text-font-weight"
				value={element.settings.fontWeight}
				on:change={(event) => {
					const fontWeight = Number(event.currentTarget.value);
					applyAtomic((settings) => ({ ...settings, fontWeight }));
				}}
			>
				{#each fontWeights as name, i}
					<option value={(i + 1) * 100}>{name} · {(i + 1) * 100}</option>
				{/each}
			</select>
		</SettingRow>
	</div>

	<div class="format">
		<ToggleGroup label="Alignment">
			{#each alignments as alignment}
				<button
					type="button"
					title={'Align ' + alignment}
					aria-label={'Align ' + alignment}
					aria-pressed={element.settings.textAlign === alignment}
					on:click={() => applyAtomic((settings) => ({ ...settings, textAlign: alignment }))}
				>
					<span
						class="lines"
						class:left={alignment === 'left'}
						class:right={alignment === 'right'}
						aria-hidden="true"
					>
						<span></span><span></span><span></span><span></span>
					</span>
				</button>
			{/each}
		</ToggleGroup>
		<div class="style-controls">
			<ToggleGroup label="Style">
				<button
					type="button"
					title="Italic"
					aria-label="Italic"
					aria-pressed={element.settings.italic}
					on:click={() => applyAtomic((settings) => ({ ...settings, italic: !settings.italic }))}
					><i>I</i></button
				>
				<button
					type="button"
					title="Underline"
					aria-label="Underline"
					aria-pressed={element.settings.underline}
					on:click={() =>
						applyAtomic((settings) => ({ ...settings, underline: !settings.underline }))}
					><u>U</u></button
				>
			</ToggleGroup>
			<div class="case">
				<span aria-hidden="true">{cases[element.settings.textCase].icon}</span>
				<select
					aria-label="Text case"
					title={'Text case · ' + cases[element.settings.textCase].label}
					value={element.settings.textCase}
					on:change={(event) => setCase(event.currentTarget.value)}
				>
					{#each Object.entries(cases) as [value, option]}
						<option {value}>{option.label}</option>
					{/each}
				</select>
			</div>
		</div>
	</div>

	<div class="appearance">
		{#key element.elementId}
			<ColorPicker
				label="Text color"
				value={element.settings.textColor}
				on:start={beginHistorySession}
				on:finish={commitHistorySession}
				on:change={(event) =>
					updateSettings((settings) => ({ ...settings, textColor: event.detail }))}
			/>
			<ColorPicker
				label="Background color"
				value={element.settings.backgroundColor}
				allowNone
				on:start={beginHistorySession}
				on:finish={commitHistorySession}
				on:clear={() => applyAtomic((settings) => ({ ...settings, backgroundColor: null }))}
				on:change={(event) =>
					updateSettings((settings) => ({ ...settings, backgroundColor: event.detail }))}
			/>
		{/key}
		<RangeInput
			id="text-opacity"
			label="Opacity"
			max={100}
			value={element.settings.opacity * 100}
			displayValue={Math.round(element.settings.opacity * 100) + '%'}
			onInput={(value) => writeSettings((settings) => ({ ...settings, opacity: value / 100 }))}
		/>
	</div>

	<details
		on:toggle={(event) => {
			const details = event.currentTarget;
			if (details.open) details.scrollIntoView({ block: 'nearest' });
		}}
	>
		<summary>Advanced</summary>
		<div class="advanced">
			<RangeInput
				id="text-line-height"
				label="Line height"
				min={0.8}
				max={3}
				step={0.1}
				value={element.settings.lineHeight}
				displayValue={element.settings.lineHeight.toFixed(1)}
				onInput={(lineHeight) => writeSettings((settings) => ({ ...settings, lineHeight }))}
			/>
			<RangeInput
				id="text-letter-spacing"
				label="Letter spacing"
				min={-20}
				max={100}
				value={element.settings.letterSpacing}
				displayValue={element.settings.letterSpacing + 'px'}
				onInput={(letterSpacing) => writeSettings((settings) => ({ ...settings, letterSpacing }))}
			/>
			{#if element.settings.backgroundColor}
				<RangeInput
					id="text-border-radius"
					label="Corner radius"
					max={300}
					value={element.settings.borderRadius}
					displayValue={element.settings.borderRadius + 'px'}
					onInput={(borderRadius) => writeSettings((settings) => ({ ...settings, borderRadius }))}
				/>
			{/if}
		</div>
	</details>
</div>

<style lang="postcss">
	.text-settings,
	.appearance,
	.advanced {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
	}
	.text-settings {
		container-type: inline-size;
		gap: 8px;
	}
	textarea,
	select,
	.size,
	.case {
		width: 100%;
		min-width: 0;
		background: theme(colors.background-color);
		border: 1px solid theme(colors.background-icon-button);
		border-radius: 5px;
		color: theme(colors.text-highlight);
	}
	textarea {
		padding: 6px 8px;
		line-height: 18px;
		max-height: 158px;
		resize: none;
		font-size: 14px;
	}
	.type-fields {
		display: grid;
		grid-template-columns: 90px minmax(0, 1fr);
		gap: 10px;
	}
	select,
	.size {
		height: 32px;
		padding: 0 7px;
	}
	.size,
	.case {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.size input {
		width: 100%;
		min-width: 0;
		background: transparent;
		outline: none;
	}
	.size span {
		color: theme(colors.text-info);
		font-size: 12px;
	}
	.size:focus-within,
	.case:focus-within {
		outline: 2px solid theme(colors.accent.300);
		outline-offset: 1px;
	}
	.format {
		display: grid;
		grid-template-columns: 3fr 2fr 50px;
		gap: 8px;
	}
	.style-controls {
		display: contents;
	}
	.lines {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
	}
	.lines.left {
		align-items: flex-start;
	}
	.lines.right {
		align-items: flex-end;
	}
	.lines span {
		width: 14px;
		height: 1.5px;
		background: currentColor;
	}
	.lines span:nth-child(even) {
		width: 9px;
	}
	i {
		font:
			bold italic 16px Georgia,
			serif;
	}
	u {
		font-size: 14px;
		text-underline-offset: 2px;
	}
	.case {
		position: relative;
		width: 50px;
		height: 32px;
		justify-content: center;
	}
	.case::after {
		content: '';
		width: 6px;
		height: 6px;
		border-right: 1px solid;
		border-bottom: 1px solid;
		transform: translateY(-2px) rotate(45deg);
	}
	.case select {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.case:hover,
	select:hover,
	.size:hover {
		border-color: theme(colors.text-info);
	}
	.appearance,
	details {
		border-top: 1px solid theme(colors.background-icon-button);
		padding-top: 8px;
	}
	.appearance {
		gap: 6px;
	}
	summary {
		cursor: pointer;
		color: theme(colors.text-highlight);
		font-weight: 600;
	}
	.advanced {
		margin-top: 10px;
	}
	@container (max-width: 239px) {
		.type-fields {
			grid-template-columns: minmax(0, 1fr);
			gap: 6px;
		}
		.format {
			grid-template-columns: minmax(0, 1fr);
			gap: 6px;
		}
		.style-controls {
			display: grid;
			grid-template-columns: 1fr 50px;
			gap: 4px;
		}
	}
</style>
