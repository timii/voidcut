import { describe, expect, it } from 'vitest';
import { getPopoverPosition } from '../popover-position.utils';

describe('color picker placement', () => {
	const panel = { width: 260, height: 230 };
	const viewport = { width: 800, height: 600 };

	it('aligns the right edges and leaves a gap below the swatch', () => {
		expect(getPopoverPosition({ top: 100, bottom: 128, right: 400 }, panel, viewport)).toEqual({
			left: 140,
			top: 136
		});
	});

	it('opens above a swatch near the bottom of the viewport', () => {
		expect(getPopoverPosition({ top: 510, bottom: 538, right: 400 }, panel, viewport)).toEqual({
			left: 140,
			top: 272
		});
	});

	it('keeps the picker visible in a narrow or short viewport', () => {
		expect(
			getPopoverPosition({ top: 110, bottom: 138, right: 140 }, panel, { width: 320, height: 270 })
		).toEqual({ left: 8, top: 32 });
	});
});
