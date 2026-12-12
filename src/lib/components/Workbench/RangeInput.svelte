<script lang="ts">
	import { onDestroy } from 'svelte';
	import { timelineHistory } from '$lib/utils/timeline-history.utils';
	import { exportOverlayOpen, selectedElement } from '../../../stores/store';
	import SettingRow from './SettingRow.svelte';

	export let id: string;
	export let label: string;
	export let displayValue: string;
	export let value: number;
	export let min = 0;
	export let max: number;
	export let step = 1;
	export let onInput: (value: number) => unknown;

	let editingId = '';
	$: if (editingId && ($exportOverlayOpen || editingId !== $selectedElement.elementId)) finish();

	function update(value: number) {
		// only the slider that began this gesture can finish it
		if (!editingId) {
			if (!$selectedElement.elementId || !timelineHistory.begin()) return;
			editingId = $selectedElement.elementId;
		}
		onInput(value);
	}

	function finish() {
		if (!editingId) return;
		editingId = '';
		timelineHistory.commit();
	}

	function cancel() {
		if (!editingId) return;
		editingId = '';
		timelineHistory.cancel();
	}

	onDestroy(finish);
</script>

<SettingRow {id} {label} {displayValue}>
	<input
		{id}
		type="range"
		{min}
		{max}
		{step}
		{value}
		aria-valuetext={displayValue}
		on:input={(event) => update(event.currentTarget.valueAsNumber)}
		on:change={finish}
		on:blur={finish}
		on:pointercancel={cancel}
	/>
</SettingRow>

<style lang="postcss">
	input {
		width: 100%;
		min-width: 0;
		height: 20px;
		accent-color: theme(colors.accent-color);
	}
</style>
