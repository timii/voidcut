import { test, expect } from '@playwright/test';

test.skip(process.env.VOIDCUT_PERF !== '1', 'Uses the local video fixture');
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

test('restore twenty clips sharing one video and seek beyond the initial viewport', async ({
	page
}) => {
	await page.route('https://unpkg.com/**', (route) => route.abort());
	await page.goto('./');
	await page.locator('#svelte-announcer').waitFor({ state: 'attached' });
	const session = await page.context().newCDPSession(page);
	await session.send('Performance.enable');
	const taskTime = async () =>
		(await session.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration')!
			.value;
	const before = await taskTime();
	await page.locator('#media-upload').setInputFiles('examples/testvideo1.mp4');
	const card = page.locator('.media[draggable=true]');
	await expect(card).toHaveCount(1);
	const importMs = Math.round(((await taskTime()) - before) * 1000);
	await card.dragTo(page.locator('#timeline-scroll-container'));
	await expect(page.locator('.timeline-filmstrip')).toHaveCount(1);
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByText(/Last Save/)).toBeVisible();

	// duplicate a real imported clip through the saved project format
	const source = await page.evaluate(
		async () =>
			new Promise<{ bytes: number; binary: boolean; duration: number }>((resolve, reject) => {
				const request = indexedDB.open('keyval-store');
				request.onsuccess = () => {
					const db = request.result;
					const tx = db.transaction('keyval', 'readwrite');
					const store = tx.objectStore('keyval');
					const media = store.get('media');
					const tracks = store.get('tracks');
					let duration = 0;
					tracks.onsuccess = () => {
						const row = tracks.result[0];
						const clip = row.elements[0];
						duration = clip.duration;
						row.elements = Array.from({ length: 20 }, (_, i) => ({
							...clip,
							elementId: 'repeat-' + i,
							playbackStartTime: duration * i
						}));
						store.put([row], 'tracks');
					};
					tx.oncomplete = () => {
						const src = media.result[0].src;
						db.close();
						resolve({
							bytes: src instanceof Blob ? src.size : src.length,
							binary: src instanceof Blob,
							duration
						});
					};
					tx.onabort = () => reject(tx.error);
				};
				request.onerror = () => reject(request.error);
			})
	);

	await page.reload();
	const preview = page.locator('.preview-player video');
	const first = page.locator('video[data-id="repeat-0"]');
	await expect
		.poll(() => first.evaluate((node) => (node as HTMLVideoElement).readyState))
		.toBeGreaterThanOrEqual(2);
	const readyMs = await page.evaluate(() => Math.round(performance.now()));
	const clips = page.locator('.timeline-row-element');
	const players = await preview.count();
	const mounted = await clips.count();
	await session.send('HeapProfiler.collectGarbage');
	const { usedSize } = await session.send('Runtime.getHeapUsage');
	console.log(
		JSON.stringify({
			source,
			players,
			mounted,
			importMs,
			readyMs,
			heapMiB: +(usedSize / 1048576).toFixed(2)
		})
	);

	expect(source.binary).toBe(true);
	expect(players).toBe(1);
	expect(mounted).toBeLessThan(6);
	await expect(first).toHaveAttribute('src', /^blob:/);
	const scroll = page.locator('#timeline-scroll-container');
	await scroll.evaluate((el) => (el.scrollLeft = el.scrollWidth));
	const last = page.locator('[data-element-id="repeat-19"]');
	await expect(last).toBeInViewport();
	const box = await last.boundingBox();
	const ruler = await page.locator('.timeline-ruler').boundingBox();
	if (!box || !ruler) throw new Error('Missing final clip');
	await page.mouse.click(box.x + 40, ruler.y + 10);
	const end = page.locator('video[data-id="repeat-19"]');
	await expect(end).toBeVisible();
	await expect(first).toHaveCount(0);
	await expect
		.poll(() => end.evaluate((node) => (node as HTMLVideoElement).currentTime))
		.toBeCloseTo(1, 1);
	await page.getByRole('button', { name: 'Play', exact: true }).click();
	await expect
		.poll(() => end.evaluate((node) => (node as HTMLVideoElement).currentTime))
		.toBeGreaterThan(1.05);
	await page.getByRole('button', { name: 'Pause', exact: true }).click();
	await page.getByRole('button', { name: 'Skip To Start' }).click();
	await expect(first).toBeVisible();
	await scroll.evaluate((el) => (el.scrollLeft = 0));
	await expect(page.locator('[data-element-id="repeat-0"]')).toBeInViewport();

	// the next player should preload and take over at the cut without waiting for another seek
	const second = page.locator('video[data-id="repeat-1"]');
	await page.mouse.click(20 + (source.duration - 400) * 0.04, ruler.y + 10);
	await expect(second).toHaveCount(1);
	await expect(second).toBeHidden();
	await page.getByRole('button', { name: 'Play', exact: true }).click();
	await expect(second).toBeVisible();
	await expect
		.poll(() => second.evaluate((el) => (el as HTMLVideoElement).currentTime))
		.toBeGreaterThan(0.1);
	await page.getByRole('button', { name: 'Pause', exact: true }).click();
	await expect(first).toBeHidden();
});

test('export two clips sharing an imported file and decode the output', async ({ page }) => {
	test.skip(process.env.VOIDCUT_EXPORT !== '1', 'Requires the app’s FFmpeg worker');
	test.setTimeout(60000);
	page.setDefaultTimeout(6000);
	await page.goto('./');
	await page.locator('#svelte-announcer').waitFor({ state: 'attached' });
	await page.locator('#media-upload').setInputFiles('examples/testvideo1.mp4');
	await page.locator('.media[draggable=true]').dragTo(page.locator('#timeline-scroll-container'));
	const clip = page.locator('.timeline-row-element');
	await clip.hover();
	const box = await clip.boundingBox();
	if (!box) throw new Error('Missing source clip');
	await page.mouse.move(box.x + box.width - 4, box.y + 25);
	await page.mouse.down();
	await page.mouse.move(box.x + 36, box.y + 25);
	await page.mouse.up();
	await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
	await expect(clip).toHaveCount(2);
	await page
		.locator('.header')
		.getByRole('button', { name: /Export/ })
		.click();
	const dialog = page.locator('.export-dialog');
	await dialog.locator('button').filter({ hasText: /480p/i }).click();
	await dialog.locator('button').filter({ hasText: 'Export' }).click();
	await expect(dialog.getByText(/Exporting complete|error during processing/)).toBeVisible({
		timeout: 40000
	});
	await expect(dialog.getByText('Exporting complete')).toBeVisible();
	const download = page.waitForEvent('download');
	await dialog.locator('button').filter({ hasText: 'Download' }).click();
	const path = await (await download).path();
	// use the browser decoder to check the downloaded MP4
	const input = await page.evaluateHandle(() => {
		const input = document.createElement('input');
		input.type = 'file';
		return input;
	});
	await input.setInputFiles(path);
	const result = await input.evaluate(async (el) => {
		const video = document.createElement('video');
		const url = URL.createObjectURL(el.files![0]);
		try {
			await new Promise<boolean>((resolve, reject) => {
				video.onloadeddata = () => resolve(true);
				video.onerror = () => reject(new Error('Invalid video'));
				video.src = url;
			});
			return { duration: video.duration, height: video.videoHeight };
		} finally {
			URL.revokeObjectURL(url);
		}
	});
	expect(result.height).toBe(480);
	expect(result.duration).toBeCloseTo(2, 1);
});
