import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.goto('./');
	// the announcer mounts after Svelte attaches handlers to the server-rendered controls
	await page.locator('#svelte-announcer').waitFor({ state: 'attached' });
});

test('reject a script from the picker and allow a new upload', async ({ page }) => {
	const input = page.locator('#media-upload');
	await input.setInputFiles('tailwind.config.js');
	const notice = page.getByRole('alert');
	await expect(notice).toBeInViewport({ ratio: 1 });
	await expect(notice).toContainText('File skipped');
	await expect(notice).toContainText('tailwind.config.js');
	await expect(page.getByText('No media yet.')).toBeHidden();
	await expect(page.getByRole('button', { name: 'Upload Media' })).toBeInViewport();
	await expect(page.locator('.element-container')).toHaveCount(0);
	await expect(input).toHaveValue('');
	await notice.getByRole('button', { name: 'Dismiss import message' }).press('Enter');
	await expect(page.getByText('No media yet.')).toBeVisible();
	await input.setInputFiles('tailwind.config.js');
	await expect(notice).toBeVisible();
	await input.setInputFiles('static/icon-accent-favicon-96.png');
	await expect(notice).toBeHidden();
	await expect(page.locator('.media[draggable=true]')).toHaveCount(1);
});

test('keep valid items from a drop with unsupported and unreadable files', async ({ page }) => {
	await page.locator('.mediapool-container').evaluate(async (pool) => {
		const dataTransfer = new DataTransfer();
		for (const [name, type] of [
			['examples.js', 'text/javascript'],
			['unknown', ''],
			['broken.jpg', 'image/jpeg'],
			['broken.wav', 'audio/wav'],
			['broken.mp4', 'video/mp4']
		]) {
			dataTransfer.items.add(new File(['invalid'], name, { type }));
		}
		const png = await (await fetch('./icon-accent-favicon-96.png')).blob();
		dataTransfer.items.add(new File([png], 'valid.png', { type: 'image/png' }));
		pool.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true }));
	});
	const notice = page.getByRole('alert');
	await expect(notice).toContainText('5 files skipped');
	await expect(notice).toBeInViewport({ ratio: 1 });
	await expect(page.locator('.media')).toBeInViewport();
	await notice.getByRole('button', { name: 'Dismiss import message' }).click();
	await expect(notice).toBeHidden();
	await expect(page.locator('.element-container')).toHaveCount(1);
	await expect(page.locator('.element-container')).toContainText('valid.png');
	await expect(page.locator('.media[draggable=true]')).toHaveCount(1);
});

test('keep a valid item usable when its thumbnail fails', async ({ page }) => {
	await page.locator('#media-upload').setInputFiles('static/icon-accent-favicon-96.png');
	const card = page.locator('.media');
	await card.locator(':scope > img').evaluate((image: HTMLImageElement) => {
		image.src = 'data:image/png;base64,AAAA';
	});
	await expect(card.getByText('No preview')).toBeVisible();
	await expect(card).toHaveAttribute('draggable', 'true');
	await card.dragTo(page.locator('#timeline-scroll-container'));
	await expect(page.locator('[data-element-id]')).toHaveCount(1);
	await card.hover();
	await card.getByRole('button', { name: /delete media/i }).click();
	await expect(page.getByRole('button', { name: 'Upload Media' })).toBeVisible();
	await expect(page.locator('[data-element-id]')).toHaveCount(0);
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
	await expect(page.getByText('No text clips yet.')).toBeVisible();
	const panelBounds = await page.getByRole('tabpanel', { name: 'Text' }).boundingBox();
	const addBounds = await add.boundingBox();
	if (!panelBounds || !addBounds) throw new Error('Empty Text tab is missing');
	expect(
		Math.abs(addBounds.x + addBounds.width / 2 - panelBounds.x - panelBounds.width / 2)
	).toBeLessThan(2);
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
	await page.getByRole('button', { name: 'Back to text clips', exact: true }).click();
	await expect(text).toBeFocused();
	await expect(add).toBeVisible();

	const entry = page.getByRole('listitem').getByRole('button', { name: /^Opening title/ });
	await entry.click();
	await expect(content).toBeFocused();
	await expect(content).toHaveValue('Opening title');
	await media.click();
	await expect(filename).toBeVisible();
	await page.getByRole('button', { name: 'Select and move text overlay' }).click();
	await expect(text).toHaveAttribute('aria-selected', 'true');
	await expect(content).toHaveValue('Opening title');
});

test('list captions across tracks in time order and edit the chosen clip', async ({ page }) => {
	const add = page.getByRole('button', { name: 'Add text', exact: true });
	const content = page.getByRole('textbox', { name: 'Text', exact: true });
	const close = page.getByRole('button', { name: 'Back to text clips', exact: true });
	await page.getByRole('tab', { name: 'Text' }).click();
	await add.click();
	await content.fill('Opening');
	await close.click();
	await page.getByRole('button', { name: 'Skip To End' }).click();
	await add.click();
	await content.fill('Closing');
	await close.click();

	const rows = page.getByRole('list', { name: 'Text clips' }).locator('[data-text-clip]');
	await expect(rows).toHaveText([/Opening.*00:00\.00/s, /Closing.*00:03\.00/s]);
	await rows.first().press('Enter');
	await expect(content).toHaveValue('Opening');
	await expect(page.getByText('00:00.00 / 00:06.00')).toBeVisible();
	await content.fill('');
	await close.click();
	await expect(rows.first()).toContainText('Empty text');
	await expect(rows.first()).toBeFocused();
	await rows.last().click();
	await expect(content).toHaveValue('Closing');
	await expect(page.getByText('00:03.00 / 00:06.00')).toBeVisible();
});

test('reset formatting preserves the caption and undoes as one edit', async ({ page }) => {
	await page.getByRole('tab', { name: 'Text' }).click();
	await page.getByRole('button', { name: 'Add text' }).click();
	const content = page.getByRole('textbox', { name: 'Text', exact: true });
	await content.fill('Crossing the Sound');
	await page.getByRole('button', { name: 'Italic', exact: true }).click();
	const reset = page.getByRole('button', { name: /Reset/ });
	await reset.click();
	await expect(content).toHaveValue('Crossing the Sound');
	await page.keyboard.press('ControlOrMeta+z');
	await expect(page.getByRole('button', { name: 'Italic' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await expect(content).toHaveValue('Crossing the Sound');
});

test('edit typography, resize the text field and keep controls inside the panel', async ({
	page
}) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.getByRole('tab', { name: 'Text' }).click();
	await page.getByRole('button', { name: 'Add text' }).click();
	const panel = page.getByRole('tabpanel', { name: 'Text' });
	const content = panel.getByRole('textbox', { name: 'Text', exact: true });
	const size = panel.getByRole('spinbutton', { name: 'Font size' });
	const height = () => content.evaluate((el) => el.clientHeight);
	const initialHeight = await height();
	await content.fill('First\nSecond\nThird\nFourth\nFifth');
	await expect.poll(height).toBeGreaterThan(initialHeight);
	await content.fill('Crossing the Sound');
	await expect.poll(height).toBe(initialHeight);
	await expect(panel.getByRole('button', { name: /^Background color/ })).toBeInViewport({
		ratio: 1
	});
	await size.fill('95');
	await size.press('Enter');
	await expect(size).toHaveValue('95');
	await page.keyboard.press('ControlOrMeta+z');
	await expect(size).toHaveValue('64');
	await size.fill('999');
	await size.press('Enter');
	await expect(size).toHaveValue('300');
	await panel.getByLabel('Weight').selectOption('700');
	await panel.getByLabel('Text case').selectOption('uppercase');
	await expect(page.locator('.text-clip')).toHaveAttribute('title', 'CROSSING THE SOUND');
	await expect(page.locator('.text-clip .truncate')).toHaveCSS('font-size', '12px');
	await panel.getByRole('button', { name: 'Align left' }).click();
	await expect(panel.getByRole('button', { name: 'Align left' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await panel.getByText('Advanced', { exact: true }).press('Space');
	await expect(panel.getByLabel('Letter spacing')).toBeInViewport();
	await expect(panel.getByLabel('Corner radius')).toHaveCount(0);
	for (const width of [1440, 1280, 390]) {
		await page.setViewportSize({ width, height: 800 });
		await expect
			.poll(() =>
				panel.evaluate((el) =>
					Array.from(
						el.querySelectorAll(
							'.inspector-content, .format button, .type-fields, .color-row, summary'
						)
					)
						.filter((node) => node.scrollWidth > node.clientWidth + 1)
						.map((node) => node.tagName)
				)
			)
			.toEqual([]);
	}
	await panel.getByLabel('Line height').press('ArrowRight');
	await expect(panel.getByLabel('Line height')).toHaveValue('1.3');
	await expect(panel.getByRole('button', { name: 'Back to text clips' })).toBeInViewport();
});

test('use the eyedropper when available and share the sampled color between pickers', async ({
	page
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(window, 'EyeDropper', {
			value: class {
				async open() {
					return { sRGBHex: '#38A6B2' };
				}
			}
		});
	});
	await page.reload();
	await page.locator('#svelte-announcer').waitFor({ state: 'attached' });
	await page.getByRole('tab', { name: 'Text' }).click();
	await page.getByRole('button', { name: 'Add text' }).click();
	const foreground = page.getByRole('button', { name: /^Text color/ });
	await foreground.click();
	await page.getByRole('button', { name: 'Eyedropper' }).click();
	await expect(foreground).toHaveAccessibleName('Text color #38A6B2');
	await page.keyboard.press('Escape');
	const background = page.getByRole('button', { name: /^Background color/ });
	await background.click();
	const recent = page.getByRole('group', { name: 'Recent colors' });
	await recent.getByRole('button', { name: '#38A6B2' }).click();
	await expect(background).toHaveAccessibleName('Background color #38A6B2');
	await page.keyboard.press('Escape');
	await page.getByText('Advanced', { exact: true }).click();
	await expect(page.getByLabel('Corner radius')).toBeVisible();
});

test('highlight only the matching timeline clip while hovering over a text row', async ({
	page
}) => {
	const text = page.getByRole('tab', { name: 'Text' });
	await text.click();
	for (let i = 0; i < 2; i++) {
		await page.getByRole('button', { name: 'Add text', exact: true }).click();
		await page.getByRole('button', { name: 'Back to text clips', exact: true }).click();
	}

	const rows = page.getByRole('list', { name: 'Text clips' }).getByRole('listitem');
	const first = rows.first().locator('[data-text-clip]');
	const id = await first.getAttribute('data-text-clip');
	const timelineClip = page.locator(`[data-element-id="${id}"]`);
	const highlights = page.locator('.timeline-row-element.is-linked-hover');
	await text.hover();
	const rowBackground = await rows.first().evaluate((el) => getComputedStyle(el).backgroundColor);
	await first.hover();
	await expect(rows.first()).not.toHaveCSS('background-color', rowBackground);
	const panel = page.getByRole('tabpanel', { name: 'Text' });
	for (const width of [1280, 390]) {
		await page.setViewportSize({ width, height: 740 });
		const panelBounds = await panel.boundingBox();
		const rowBounds = await rows.first().boundingBox();
		if (!panelBounds || !rowBounds) throw new Error('Text panel or row is missing');
		expect(rowBounds.x).toBeCloseTo(panelBounds.x, 0);
		expect(rowBounds.width).toBeCloseTo(panelBounds.width, 0);
		await page.mouse.move(panelBounds.x + 1, rowBounds.y + rowBounds.height / 2);
		await expect(rows.first()).not.toHaveCSS('background-color', rowBackground);
	}
	await expect(first).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
	await expect(timelineClip).toHaveClass(/is-linked-hover/);
	await expect(highlights).toHaveCount(1);
	await expect(timelineClip.getByRole('button')).toHaveCount(0);

	await rows
		.first()
		.getByRole('button', { name: /^Delete/ })
		.hover();
	await expect(timelineClip).toHaveClass(/is-linked-hover/);
	await text.hover();
	await expect(highlights).toHaveCount(0);

	await first.hover();
	await first.click();
	await expect(page.getByRole('textbox', { name: 'Text', exact: true })).toBeVisible();
	await expect(highlights).toHaveCount(0);
});

test('keep overlapping titles distinct and follow timeline deletion and undo', async ({ page }) => {
	await page.getByRole('tab', { name: 'Text' }).click();
	const add = page.getByRole('button', { name: 'Add text', exact: true });
	const close = page.getByRole('button', { name: 'Back to text clips', exact: true });
	const content = page.getByRole('textbox', { name: 'Text', exact: true });
	for (let i = 0; i < 2; i++) {
		await add.click();
		await content.fill('Same title');
		await close.click();
	}
	const library = page.getByRole('list', { name: 'Text clips' });
	await library.getByRole('button', { name: 'Same title 00:00.00 · Track 2' }).click();
	await content.fill('Revised');
	await page.getByText('Text color', { exact: true }).click();
	await page.keyboard.press('Delete');
	await expect(library.getByRole('listitem')).toHaveCount(1);
	await expect(library.getByRole('listitem')).toContainText('Same title');
	await page.keyboard.press('ControlOrMeta+z');
	await expect(content).toHaveValue('Revised');
	await close.click();
	await expect(library.getByRole('listitem')).toHaveText([/Same title/, /Revised/]);
});

test('delete specific captions from the list and undo without opening the inspector', async ({
	page
}) => {
	await page.getByRole('tab', { name: 'Text' }).click();
	const add = page.getByRole('button', { name: 'Add text', exact: true });
	for (let i = 0; i < 2; i++) {
		await add.click();
		await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Same title');
		await page.getByRole('button', { name: 'Back to text clips', exact: true }).click();
	}
	const library = page.getByRole('list', { name: 'Text clips' });
	const first = library.getByRole('button', { name: /^Same title .*Track 1$/ });
	const firstId = await first.getAttribute('data-text-clip');
	expect(firstId).toBeTruthy();
	const deleteOnTrack = (track: number) =>
		library.getByRole('button', { name: `Delete Same title at 00:00.00, Track ${track}` });
	await deleteOnTrack(2).press('Enter');
	await expect(library.getByRole('listitem')).toHaveCount(1);
	await expect(first).toBeFocused();
	expect(await first.getAttribute('data-text-clip')).toBe(firstId);
	await deleteOnTrack(1).click();
	await expect(add).toBeFocused();
	await expect(page.getByText('No text clips yet.')).toBeVisible();
	await page.keyboard.press('ControlOrMeta+z');
	await expect(first).toBeVisible();
	await page.keyboard.press('ControlOrMeta+z');
	await expect(library.getByRole('listitem')).toHaveCount(2);
	await page.keyboard.press('ControlOrMeta+Shift+z');
	await expect(library.getByRole('listitem')).toHaveCount(1);
});

test('keep long caption lists scrollable on a narrow screen', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 740 });
	await page.getByRole('tab', { name: 'Text' }).click();
	const add = page.getByRole('button', { name: 'Add text', exact: true });
	const content = page.getByRole('textbox', { name: 'Text', exact: true });
	const close = page.getByRole('button', { name: 'Back to text clips', exact: true });
	for (let i = 0; i < 8; i++) {
		await add.click();
		await content.fill('A long caption that wraps in the inspector, number ' + i);
		await close.click();
	}
	const list = page.getByRole('list', { name: 'Text clips' });
	expect(
		await list.evaluate((el) => {
			const container = el.parentElement!;
			return (
				container.scrollHeight > container.clientHeight &&
				container.scrollWidth === container.clientWidth
			);
		})
	).toBe(true);
	const last = list.locator('[data-text-clip]').last();
	await last.click();
	await expect(content).toHaveValue(/number 0$/);
	await close.click();
	await expect(last).toBeFocused();
	await expect(add).toBeInViewport();
	const rightEdge = (el: Element) => el.getBoundingClientRect().right;
	const remove = list.getByRole('button', { name: /^Delete/ }).last();
	expect(await remove.evaluate(rightEdge)).toBeCloseTo(await add.evaluate(rightEdge), 0);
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
	const label = page.getByText('Text color', { exact: true });
	await label.hover();
	expect(await foreground.evaluate((button) => button.matches(':hover'))).toBe(false);
	await label.click();
	await expect(picker).toBeHidden();
	const chip = await foreground.boundingBox();
	if (!chip) throw new Error('Text color chip is missing');
	await page.mouse.click(chip.x - 4, chip.y + chip.height / 2);
	await expect(picker).toBeHidden();
	expect(await foreground.evaluate((button) => button.matches(':hover'))).toBe(false);
	await foreground.click();
	await expect(picker).toBeVisible();
	expect(await background.boundingBox()).toEqual(before);
	await picker.getByRole('textbox', { name: 'Text color hex' }).fill('#4ad');
	await page.keyboard.press('Enter');
	await expect(foreground).toHaveAccessibleName('Text color #44AADD');
	await page.keyboard.press('Escape');
	await expect(picker).toBeHidden();
	await expect(foreground).toBeFocused();

	await page.getByText('Background color', { exact: true }).hover();
	expect(await background.evaluate((button) => button.matches(':hover'))).toBe(false);
	await background.click();
	const fill = page.getByRole('dialog', { name: 'Background color', exact: true });
	await fill.getByRole('button', { name: 'Blue' }).click();
	await expect(background).toHaveAccessibleName('Background color #3B82F6');
	await fill.getByRole('button', { name: 'None' }).click();
	await expect(background).toHaveAccessibleName('Background color None');
	const tabs = page.getByRole('tablist', { name: 'Workbench' });
	await expect(fill.getByRole('group', { name: 'Recent colors' })).toBeVisible();
	const tabBottom = await tabs.evaluate((el) => el.getBoundingClientRect().bottom);
	expect(await fill.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(tabBottom);
	await tabs.click({ position: { x: 150, y: 10 } });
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

test('reload an older project with a data URL and reuse the image after undo', async ({ page }) => {
	await page.locator('#media-upload').setInputFiles('static/icon-accent-favicon-96.png');
	const card = page.locator('.media[draggable=true]');
	await card.dragTo(page.locator('#timeline-scroll-container'));
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByText(/Last Save/)).toBeVisible();

	// emulate a pre-Blob project with the same image bytes
	await page.evaluate(async () => {
		const image = await (await fetch('./icon-accent-favicon-96.png')).blob();
		const dataUrl = await new Promise<string>((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(String(reader.result));
			reader.onerror = () => reject(reader.error);
			reader.readAsDataURL(image);
		});
		await new Promise<boolean>((resolve, reject) => {
			const request = indexedDB.open('keyval-store');
			request.onsuccess = () => {
				const tx = request.result.transaction('keyval', 'readwrite');
				const store = tx.objectStore('keyval');
				const media = store.get('media');
				media.onsuccess = () => store.put([{ ...media.result[0], src: dataUrl }], 'media');
				tx.oncomplete = () => {
					request.result.close();
					resolve(true);
				};
				tx.onabort = () => reject(tx.error);
			};
			request.onerror = () => reject(request.error);
		});
	});
	await page.reload();
	const preview = page.locator('.preview-player img');
	await expect(preview).toHaveAttribute('src', /^data:image\/png/);
	await expect
		.poll(() => preview.evaluate((img) => (img as HTMLImageElement).naturalWidth))
		.toBe(96);
	await page.locator('.timeline-row-element-drag-area').click();
	await page.keyboard.press('Delete');
	await expect(preview).toHaveCount(0);
	await page.keyboard.press('ControlOrMeta+z');
	await expect(preview).toBeVisible();
});
