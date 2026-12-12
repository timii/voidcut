<script lang="ts">
	export let label: string;
</script>

<div role="group" aria-label={label}><slot /></div>

<style lang="postcss">
	div {
		display: flex;
		flex-wrap: wrap;
		gap: 2px;
		min-width: 0;
		padding: 2px;
		border: 1px solid theme(colors.background-icon-button);
		border-radius: 6px;
		background: theme(colors.background-color);
	}
	div > :global(button) {
		display: grid;
		place-items: center;
		flex: 1 1 auto;
		min-width: max-content;
		min-height: 26px;
		padding: 0 6px;
		border-radius: 3px;
		font-size: 12px;
	}
	div > :global(button:hover) {
		background: theme(colors.background-timeline-row);
		color: theme(colors.text-highlight);
	}
	div > :global(button[aria-pressed='true']) {
		background: theme(colors.accent.800);
		color: theme(colors.accent.100);
		box-shadow: inset 0 0 0 1px theme(colors.accent.600);
	}
</style>
