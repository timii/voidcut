import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.goto('./');
	// the announcer mounts after Svelte attaches handlers to the server-rendered controls
	await page.locator('#svelte-announcer').waitFor({ state: 'attached' });
});

test('browse media and text, add a caption, and reopen its inspector', async ({ page }) => {
	const media = page.getByRole('tab', { name: 'Media' });
	const text = page.getByRole('tab', { name: 'Text' });
	const add = page.getByRole('button', { name: 'Add text' });
	const content = page.getByRole('textbox', { name: 'Text', exact: true });

	await expect(media).toHaveAttribute('aria-selected', 'true');
	await expect(add).toHaveCount(0);
	await page.locator('input[type=file][accept]').setInputFiles('static/icon-accent-favicon-96.png');
	const filename = page.getByText('icon-accent-favicon-96.png', { exact: true });
	await expect(filename).toBeVisible();

	await media.press('ArrowRight');
	await expect(text).toBeFocused();
	await expect(add).toBeVisible();
	await text.press('Home');
	await expect(media).toBeFocused();
	await expect(filename).toBeVisible();
	await media.press('End');
	await text.press('Tab');
	await expect(add).toBeFocused();
	await add.press('Enter');
	await expect(content).toBeFocused();
	await page.keyboard.type('Opening title');
	await expect(content).toHaveValue('Opening title');
	await page.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(text).toBeFocused();
	await expect(add).toBeVisible();

	await media.click();
	await expect(filename).toBeVisible();
	await page.getByRole('button', { name: 'Select and move text overlay' }).click();
	await expect(text).toHaveAttribute('aria-selected', 'true');
	await expect(content).toHaveValue('Opening title');
});

test('float the color picker without moving the settings and dismiss it from the keyboard or outside', async ({
	page
}) => {
	await page.getByRole('tab', { name: 'Text' }).click();
	await page.getByRole('button', { name: 'Add text' }).click();
	const foreground = page.getByRole('button', { name: /^Text color/ });
	const background = page.getByRole('button', { name: /^Background color/ });
	const picker = page.getByRole('dialog', { name: 'Text color', exact: true });
	await foreground.scrollIntoViewIfNeeded();
	const before = await background.boundingBox();
	await foreground.click();
	await expect(picker).toBeVisible();
	expect(await background.boundingBox()).toEqual(before);
	await picker.getByRole('textbox', { name: 'Text color hex' }).fill('#4ad');
	await page.keyboard.press('Enter');
	await expect(foreground).toHaveAccessibleName('Text color #44AADD');
	await page.keyboard.press('Escape');
	await expect(picker).toBeHidden();
	await expect(foreground).toBeFocused();

	await background.click();
	const fill = page.getByRole('dialog', { name: 'Background color', exact: true });
	await fill.getByRole('button', { name: 'Blue' }).click();
	await expect(background).toHaveAccessibleName('Background color #3B82F6');
	await fill.getByRole('button', { name: 'None' }).click();
	await expect(background).toHaveAccessibleName('Background color None');
	await page.getByRole('tablist', { name: 'Workbench' }).click({ position: { x: 150, y: 10 } });
	await expect(fill).toBeHidden();
	await expect(background).toBeVisible();
	await page.getByRole('tab', { name: 'Media' }).click();
	await expect(page.getByRole('button', { name: /Upload Media/ })).toBeVisible();
});

test('keep the picker on screen in a narrow workbench and close it when its swatch scrolls away', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 740 });
	await page.getByRole('tab', { name: 'Text' }).click();
	await page.getByRole('button', { name: 'Add text' }).click();
	const foreground = page.getByRole('button', { name: /^Text color/ });
	await foreground.click();
	const picker = page.getByRole('dialog', { name: 'Text color', exact: true });
	await expect(picker).toBeVisible();
	const bounds = await picker.boundingBox();
	expect(bounds).toBeTruthy();
	expect(bounds!.x).toBeGreaterThanOrEqual(0);
	expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
	expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(740);

	await page.getByRole('textbox', { name: 'Text', exact: true }).scrollIntoViewIfNeeded();
	await expect(picker).toBeHidden();
});
