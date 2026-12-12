<script lang="ts">
	export let id: string;
	export let label: string;
	export let displayValue = '';
</script>

<div class="setting-row" class:range={displayValue !== ''}>
	<label for={id}>{label}</label>
	{#if displayValue}<span>{displayValue}</span>{/if}
	<div class="control"><slot /></div>
</div>

<style lang="postcss">
	.setting-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: 4px;
		min-width: 0;
	}
	span {
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		color: theme(colors.text-info);
	}
	.control {
		display: flex;
		grid-column: 1 / -1;
		min-width: 0;
	}
	@container (min-width: 240px) {
		.range {
			grid-template-columns: auto minmax(0, 1fr) 44px;
			gap: 10px;
		}
		.range span {
			grid-column: 3;
			text-align: right;
		}
		.range .control {
			grid-row: 1;
			grid-column: 2;
		}
	}
</style>
