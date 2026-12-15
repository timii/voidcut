import { expect, test, type Page } from '@playwright/test';

test.skip(process.env.VOIDCUT_PERF !== '1', 'Set VOIDCUT_PERF=1 to profile the timeline');
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

// seed through the saved project format so measurements exclude interactive setup
async function restoreProject(page: Page, count: number, duration = 180000) {
	await page.route('https://unpkg.com/**', (route) => route.abort());
	await page.goto('./');
	await page.locator('#svelte-announcer').waitFor({ state: 'attached' });
	await page.evaluate(
		async ({ count, duration }) => {
			const tracks = Array.from({ length: count }, (_, i) => ({
				trackId: 'row-' + i,
				elements: [
					{
						type: 'TEXT',
						elementId: 'clip-' + i,
						duration: i === 0 ? 5000 : 3000,
						playbackStartTime: i === count - 1 ? duration - 3000 : i * 6000,
						trimFromStart: 0,
						trimFromEnd: 0,
						settings: {
							text: i === 0 ? 'Across the river\nA second line' : 'Caption ' + i,
							fontSize: 56,
							backgroundColor: '#343457',
							borderRadius: 16
						}
					}
				]
			}));
			await new Promise<boolean>((resolve, reject) => {
				const open = indexedDB.open('keyval-store');
				open.onsuccess = () => {
					const tx = open.result.transaction('keyval', 'readwrite');
					const store = tx.objectStore('keyval');
					store.put(tracks, 'tracks');
					store.put([], 'media');
					store.put(40, 'timeline-scale');
					store.put('16/9', 'preview-aspect-ratio');
					store.put('benchmark', 'last-save');
					tx.oncomplete = () => {
						open.result.close();
						resolve(true);
					};
					tx.onabort = () => reject(tx.error);
				};
				open.onerror = () => reject(open.error);
			});
		},
		{ count, duration }
	);
	await page.reload();
	await expect(page.locator('.timeline-row')).toHaveCount(count);
	await expect(page.locator('[data-element-id="clip-0"]')).toBeVisible();
	await page.evaluate(() => document.fonts.ready.then(() => true));
}

async function capture(page: Page, name: string) {
	if (process.env.VOIDCUT_VISUAL === '1') {
		await expect(page).toHaveScreenshot(name + '.png', { maxDiffPixels: 25, threshold: 0 });
	}
	const folder = process.env.VOIDCUT_CAPTURE;
	if (folder) await page.screenshot({ path: folder + '/' + name + '.png', animations: 'disabled' });
}

for (const clips of [10, 50, 100]) {
	test(`move across tracks and undo with ${clips} clips`, async ({ page }) => {
		await restoreProject(page, clips, 600000);
		const mounted = await page.locator('.text-clip').count();
		expect(mounted).toBeLessThan(10);
		if (clips === 100) {
			const scroll = page.locator('#timeline-scroll-container');
			await scroll.evaluate((el) => el.scrollTo(el.scrollWidth, el.scrollHeight));
			await expect(page.locator('[data-element-id="clip-99"]')).toBeInViewport();
			await expect(page.locator('[data-element-id="clip-0"]')).toHaveCount(0);
			await scroll.evaluate((el) => el.scrollTo(0, 0));
			await expect(page.locator('[data-element-id="clip-0"]')).toBeInViewport();
		}
		const session = await page.context().newCDPSession(page);
		await session.send('Performance.enable');
		const read = async () => {
			const { metrics } = await session.send('Performance.getMetrics');
			return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
		};
		const clip = page.locator('[data-element-id="clip-0"]');
		const box = await clip.boundingBox();
		if (!box) throw new Error('Missing caption');
		const x = box.x + 50;
		const y = box.y + 25;
		await page.mouse.move(x, y);
		await page.mouse.down();
		const before = await read();
		await page.mouse.move(x + 32, y + 62, { steps: 40 });
		await page.mouse.move(x + 40, y + 62, { steps: 20 });
		const after = await read();
		if (clips === 10) await capture(page, 'drop');
		const releaseStart = await read();
		await page.mouse.up();
		const released = await read();
		await expect(clip.locator('..').locator('[data-element-id="clip-1"]')).toHaveCount(1);
		await expect(clip).toHaveAttribute('data-element-offset', '1000');
		await page.keyboard.press('ControlOrMeta+z');
		await expect(clip).toHaveAttribute('data-element-row-index', '0');
		await expect(clip).toHaveAttribute('data-element-offset', '0');
		console.log(
			JSON.stringify({
				clips,
				mounted,
				moveMs: Math.round((after.TaskDuration - before.TaskDuration) * 1000),
				layouts: after.LayoutCount - before.LayoutCount,
				releaseMs: Math.round((released.TaskDuration - releaseStart.TaskDuration) * 1000)
			})
		);
	});
}

test('hour-long ruler, scrolling, zoom and scrubbing', async ({ page }) => {
	await restoreProject(page, 10, 3600000);
	const scroll = page.locator('#timeline-scroll-container');
	const ruler = page.locator('.timeline-ruler');
	const ticks = ruler.locator('.timeline-ruler-block');
	const session = await page.context().newCDPSession(page);
	await session.send('Performance.enable');
	const taskTime = async () =>
		(await session.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration')!
			.value;
	const before = await taskTime();
	await page.getByRole('button', { name: 'Zoom In' }).click();
	await page.mouse.move(600, 300);
	await expect.poll(() => scroll.evaluate((el) => el.scrollWidth)).toBeGreaterThan(288000);
	const zoomMs = Math.round(((await taskTime()) - before) * 1000);
	await scroll.evaluate((el) => (el.scrollLeft = 144000));
	await expect(ruler.getByText('30:00', { exact: true })).toBeInViewport();
	await capture(page, 'scrolled');
	const box = await ruler.boundingBox();
	if (!box) throw new Error('Missing ruler');
	const start = await taskTime();
	await page.mouse.move(100, box.y + 10);
	await page.mouse.down();
	await page.mouse.move(900, box.y + 10, { steps: 60 });
	await page.mouse.up();
	await expect(page.locator('.timeline-controls')).toContainText('30:11.00');
	console.log(
		JSON.stringify({
			ticks: await ticks.count(),
			zoomMs,
			scrubMs: Math.round(((await taskTime()) - start) * 1000)
		})
	);
	await capture(page, 'scrubbed');
	expect(await ticks.count()).toBeLessThan(50);
	await page.getByRole('button', { name: 'Fit To Screen' }).click();
	await expect.poll(() => scroll.evaluate((el) => el.scrollLeft)).toBe(0);
	await scroll.evaluate((el) => (el.scrollTop = el.scrollHeight));
	await expect(page.locator('[data-element-id="clip-9"]')).toBeInViewport();
	const last = await page.locator('[data-element-id="clip-9"]').boundingBox();
	if (!last) throw new Error('Missing final clip');
	expect(last.x).toBeGreaterThan(1400);
	expect(last.x + last.width).toBeLessThanOrEqual(1440);
	expect(await ticks.count()).toBeLessThan(100);
	await page.mouse.move(600, 300);
	await scroll.evaluate((el) => (el.scrollTop = 0));
	await expect(page.locator('[data-element-id="clip-0"]')).toBeInViewport();
	await capture(page, 'fit');
	await page.getByRole('button', { name: 'Zoom In' }).click();
	await expect.poll(() => scroll.evaluate((el) => el.scrollWidth)).toBeGreaterThan(4500);
});

test('playback cadence and text layout while resizing', async ({ page }) => {
	await restoreProject(page, 10);
	await page.locator('.text-hit-area').click();
	await page.mouse.move(600, 400);
	await capture(page, 'caption');
	const handle = await page
		.getByRole('button', { name: 'Resize text east', exact: true })
		.boundingBox();
	if (!handle) throw new Error('Missing handle');
	const measure = await page.evaluateHandle(() => {
		const proto = CanvasRenderingContext2D.prototype;
		const original = proto.measureText;
		let calls = 0;
		proto.measureText = function (text) {
			calls++;
			return original.call(this, text);
		};
		return () => {
			proto.measureText = original;
			return calls;
		};
	});
	await page.mouse.move(handle.x + 4, handle.y + 4);
	await page.mouse.down();
	await page.mouse.move(handle.x - 56, handle.y + 4, { steps: 60 });
	await page.mouse.up();
	const measures = await measure.evaluate((read) => read());
	await capture(page, 'resized');
	await page.getByRole('button', { name: 'Play', exact: true }).click();
	const updates = await page.locator('#timeline-thumb').evaluate(async (thumb) => {
		const start = performance.now();
		let previous = thumb.style.transform;
		let changes = 0;
		let frames = 0;
		while (performance.now() - start < 1200) {
			await new Promise(requestAnimationFrame);
			frames++;
			if (previous !== thumb.style.transform) changes++;
			previous = thumb.style.transform;
		}
		return { frames, changes };
	});
	await page.getByRole('button', { name: 'Pause', exact: true }).click();
	console.log(JSON.stringify({ measures, ...updates }));
	expect(measures).toBeLessThan(20);
	expect(updates.changes).toBeGreaterThan(updates.frames * 0.8);
	await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
});
