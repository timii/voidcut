export function getPopoverPosition(
	anchor: Pick<DOMRect, 'right' | 'top' | 'bottom'>,
	panel: Pick<DOMRect, 'width' | 'height'>,
	viewport: Pick<DOMRect, 'width' | 'height'>
) {
	const gap = 8;
	const below = viewport.height - anchor.bottom;
	const above = anchor.top;
	const flip = below < panel.height + 2 * gap && above > below;
	const top = flip ? anchor.top - panel.height - gap : anchor.bottom + gap;

	return {
		left: Math.max(gap, Math.min(anchor.right - panel.width, viewport.width - panel.width - gap)),
		top: Math.max(gap, Math.min(top, viewport.height - panel.height - gap))
	};
}
