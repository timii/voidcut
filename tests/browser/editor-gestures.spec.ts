import { expect, test, type Locator } from '@playwright/test';

async function bounds(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error('Missing editor element');
	return box;
}

test.beforeEach(async ({ page }) => {
	await page.route('https://unpkg.com/**', (route) => route.abort());
	await page.goto('./');
	await page.locator('#svelte-announcer').waitFor({ state: 'attached' });
	await page.getByRole('tab', { name: 'Text' }).click();
	await page.getByRole('button', { name: 'Add text' }).click();
});

test('preview movement follows the pointer, cancels and resizes as one edit', async ({ page }) => {
	const overlay = page.locator('.text-hit-area');
	const initial = await bounds(overlay);
	const x = initial.x + initial.width / 2;
	const y = initial.y + initial.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 50, y + 20);
	expect((await bounds(overlay)).x).toBeCloseTo(initial.x + 50, 0);
	await overlay.dispatchEvent('pointercancel', { pointerId: 1 });
	await page.mouse.up();
	expect(await bounds(overlay)).toEqual(initial);

	const handle = await bounds(page.getByRole('button', { name: 'Resize text east', exact: true }));
	await page.mouse.move(handle.x + 4, handle.y + 4);
	await page.mouse.down();
	await page.mouse.move(handle.x + 44, handle.y + 4, { steps: 10 });
	expect((await bounds(overlay)).width).toBeCloseTo(initial.width + 40, 0);
	await page.mouse.up();
	expect((await bounds(overlay)).width).toBeCloseTo(initial.width + 40, 0);
	await page.keyboard.press('ControlOrMeta+z');
	expect(await bounds(overlay)).toEqual(initial);
});

test('trim stays anchored beyond the minimum and cancels without a history entry', async ({
	page
}) => {
	const clip = page.locator('.text-clip');
	const initial = await bounds(clip);
	const x = initial.x + initial.width - 4;
	const y = initial.y + initial.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(0, y);
	expect((await bounds(clip)).width).toBe(20);
	await page.mouse.move(x - 30, y);
	expect((await bounds(clip)).width).toBeCloseTo(initial.width - 30, 0);
	await clip
		.locator('.timeline-row-element-handle')
		.last()
		.dispatchEvent('pointercancel', { pointerId: 1 });
	await page.mouse.up();
	expect(await bounds(clip)).toEqual(initial);
	await page.keyboard.press('ControlOrMeta+z');
	await expect(clip).toHaveCount(0);
});

test('restore a committed drag even when the encoder is offline', async ({ page }) => {
	const overlay = page.locator('.text-hit-area');
	const initial = await bounds(overlay);
	await page.mouse.move(initial.x + 30, initial.y + 30);
	await page.mouse.down();
	await page.mouse.move(initial.x + 70, initial.y + 60);
	await page.mouse.up();
	const moved = await bounds(overlay);
	expect(moved.x).toBeCloseTo(initial.x + 40, 0);
	await expect(page.getByText(/Last Save/)).toBeVisible({ timeout: 15000 });
	await page.reload();
	await expect(overlay).toBeVisible();
	expect(await bounds(overlay)).toEqual(moved);
});

test('clip moves snap, cancel and commit as a single edit', async ({ page }) => {
	const clip = page.locator('.text-clip');
	const initial = await bounds(clip);
	const x = initial.x + 50;
	const y = initial.y + 25;
	const marker = page.locator('.clone-drop-zone:visible');
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 2, y);
	await expect(marker).toHaveCount(0);
	await page.mouse.move(x + 15, y);
	expect((await bounds(marker)).x).toBe(initial.x);
	await page.mouse.move(x + 40, y);
	expect((await bounds(marker)).x).toBe(initial.x + 40);
	await clip
		.locator('.timeline-row-element-drag-area')
		.dispatchEvent('pointercancel', { pointerId: 1 });
	await page.mouse.up();
	await expect(marker).toHaveCount(0);
	expect(await bounds(clip)).toEqual(initial);

	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 60, y);
	await page.mouse.up();
	await expect(clip).toHaveAttribute('data-element-offset', '1500');
	await page.keyboard.press('ControlOrMeta+z');
	expect(await bounds(clip)).toEqual(initial);
	await page.keyboard.press('ControlOrMeta+z');
	await expect(clip).toHaveCount(0);
});

test('dropping on a divider preserves clip timing and undo restores the row', async ({ page }) => {
	await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
	const clips = page.locator('.text-clip');
	await expect(clips).toHaveCount(2);
	const second = clips.nth(1);
	const initial = await bounds(second);
	const divider = await bounds(page.locator('.track-divider').last());
	await page.mouse.move(initial.x + 50, initial.y + 25);
	await page.mouse.down();
	await page.mouse.move(initial.x + 85, divider.y + 6);
	await page.mouse.up();
	await expect(page.locator('.timeline-row')).toHaveCount(2);
	expect((await bounds(second)).x).toBe(initial.x);
	await page.keyboard.press('ControlOrMeta+z');
	await expect(page.locator('.timeline-row')).toHaveCount(1);
	expect(await bounds(second)).toEqual(initial);
});

test('playback stops at the last frame and restarts after skipping back', async ({ page }) => {
	const clip = await bounds(page.locator('.text-clip'));
	const ruler = await bounds(page.locator('.timeline-ruler'));
	const play = page.getByRole('button', { name: 'Play', exact: true });
	await page.mouse.click(clip.x + clip.width - 11, ruler.y + 10);
	await play.click();
	await expect(play).toBeDisabled();
	const thumb = page.locator('#timeline-thumb');
	expect((await bounds(thumb)).x + 6).toBe(clip.x + clip.width);
	await page.getByRole('button', { name: 'Skip To Start' }).click();
	expect((await bounds(thumb)).x + 6).toBe(clip.x);
	await play.click();
	await page.getByRole('button', { name: 'Pause', exact: true }).click();
	await expect(play).toBeEnabled();
});
