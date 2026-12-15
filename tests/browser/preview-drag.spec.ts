import { expect, test, type Page } from '@playwright/test';

// the mixed project uses local media from the ignored examples directory
test.skip(process.env.VOIDCUT_PERF !== '1', 'Set VOIDCUT_PERF=1 to profile preview drags');
test.use({ deviceScaleFactor: 1 });

async function addMixedMedia(page: Page) {
	const files = [
		'testvideo1.mp4',
		'testvideo2.mp4',
		'testvideo3_longer.mp4',
		'testimage1.jpg',
		'testaudio1.wav',
		'testaudio2.wav',
		'testaudio3_60s.wav'
	];
	await page.locator('#media-upload').setInputFiles(files.map((file) => 'examples/' + file));
	const cards = page.locator('.media[draggable=true]');
	await expect(cards).toHaveCount(files.length, { timeout: 30000 });

	// drop on the container to create a track or on an existing row to stagger clips
	const drops = [
		{ card: 4 },
		{ card: 1, row: 0, x: 550 },
		{ card: 5, row: 0, x: 1450 },
		{ card: 4 },
		{ card: 2, row: 1, x: 730 },
		{ card: 3 },
		{ card: 3, row: 2, x: 670 },
		{ card: 0 },
		{ card: 6 }
	];
	for (const { card, row, x } of drops) {
		await cards.nth(card).evaluate(
			(source, { row, x }) => {
				const dataTransfer = new DataTransfer();
				source.dispatchEvent(new DragEvent('dragstart', { dataTransfer }));
				const target =
					row === undefined
						? document.querySelector('#timeline-scroll-container')
						: document.querySelectorAll('.timeline-row')[row];
				if (!target) throw new Error('Missing timeline drop target');

				for (const type of ['dragover', 'drop']) {
					target.dispatchEvent(
						new DragEvent(type, { dataTransfer, clientX: x, bubbles: true, cancelable: true })
					);
				}
			},
			{ row, x }
		);
	}
	// distant sources stay on the timeline until their preview window approaches
	await expect(page.locator('.preview-player video')).toHaveCount(1);
	await expect(page.locator('.preview-player audio')).toHaveCount(3);
	await expect(page.locator('.preview-player img')).toHaveCount(1);
}

function observeDrag() {
	const tracks = document.querySelector('.timeline-tracks');
	if (!tracks) throw new Error('Missing timeline tracks');

	let mutations = 0;
	const observer = new MutationObserver((records) => (mutations += records.length));
	observer.observe(tracks, { attributes: true, childList: true, subtree: true });

	// measure dispatch separately from frame cadence and end-to-end rendering
	const starts: number[] = [];
	const durations: number[] = [];
	const start = () => starts.push(performance.now());
	const end = () => durations.push(performance.now() - starts[starts.length - 1]);
	window.addEventListener('pointermove', start, true);
	window.addEventListener('pointermove', end);

	const gaps: number[] = [];
	let previous = 0;
	function sample(time: number) {
		if (previous) gaps.push(time - previous);
		previous = time;
		frame = requestAnimationFrame(sample);
	}
	let frame = requestAnimationFrame(sample);

	return () => {
		cancelAnimationFrame(frame);
		window.removeEventListener('pointermove', start, true);
		window.removeEventListener('pointermove', end);
		observer.disconnect();

		function p95(values: number[]) {
			const sorted = values.slice().sort((a, b) => a - b);
			return sorted[Math.ceil(sorted.length * 0.95) - 1];
		}

		return {
			moves: starts.length,
			dispatchP95Ms: p95(durations),
			frameGapP95Ms: p95(gaps),
			gapsOver25Ms: gaps.filter((gap) => gap > 25).length,
			dragMs: starts[starts.length - 1] - starts[0],
			mutations
		};
	};
}

for (const clips of [1, 10]) {
	for (const rate of [1, 4]) {
		test(`drag preview text | clips=${clips} CPU=${rate}x`, async ({ page }) => {
			test.setTimeout(60000);
			await page.goto('./');
			await page.locator('#svelte-announcer').waitFor({ state: 'attached' });

			// wait for the same preview geometry in each run
			await page.setViewportSize({ width: 2000, height: 1140 });
			const player = page.locator('.preview-player');
			await expect
				.poll(() => player.evaluate((el) => el.clientWidth / el.clientHeight))
				.toBeCloseTo(16 / 9, 2);

			if (clips === 10) await addMixedMedia(page);
			await page.getByRole('tab', { name: 'Text' }).click();
			await page.getByRole('button', { name: 'Add text' }).click();
			await expect(page.locator('.timeline-row-element')).toHaveCount(clips);

			const overlay = page.locator('.text-hit-area');
			const box = await overlay.boundingBox();
			if (!box) throw new Error('Missing preview text');
			const x = box.x + box.width / 2;
			const y = box.y + box.height / 2;
			const session = await page.context().newCDPSession(page);
			await session.send('Emulation.setCPUThrottlingRate', { rate });

			// warm up rendering and end at the original position
			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x - 40, y - 20, { steps: 10 });
			await page.mouse.move(x, y, { steps: 10 });
			await page.mouse.up();

			await page.mouse.down();
			const finish = await page.evaluateHandle(observeDrag);
			await page.mouse.move(x + 180, y + 90, { steps: 90 });
			const metrics = await finish.evaluate((read) => read());
			await page.mouse.up();
			console.log({ clips, rate, ...metrics });
			expect(metrics.moves).toBe(90);
			expect(metrics.mutations).toBe(0);

			async function expectPosition(left: number, top: number) {
				const position = await overlay.boundingBox();
				if (!position) throw new Error('Overlay disappeared during drag or history edit');
				expect(Math.abs(position.x - left)).toBeLessThan(1);
				expect(Math.abs(position.y - top)).toBeLessThan(1);
			}

			await expectPosition(box.x + 180, box.y + 90);
			if (clips === 10 && rate === 1 && process.env.VOIDCUT_CAPTURE) {
				await page.screenshot({
					path: process.env.VOIDCUT_CAPTURE + '/mixed.png',
					animations: 'disabled'
				});
			}
			await page.keyboard.press('ControlOrMeta+z');
			await expectPosition(box.x, box.y);
			await page.keyboard.press('ControlOrMeta+Shift+z');
			await expectPosition(box.x + 180, box.y + 90);
		});
	}
}

test('playback leaves future clips idle and zoom only renders nearby frames', async ({ page }) => {
	await page.goto('./');
	await page.locator('#svelte-announcer').waitFor({ state: 'attached' });
	await addMixedMedia(page);
	const futureId = await page
		.locator('.timeline-row-element')
		.filter({ has: page.locator('.timeline-filmstrip') })
		.nth(1)
		.getAttribute('data-element-id');
	expect(futureId).toBeTruthy();
	const future = page.locator(`video[data-id="${futureId}"]`);
	await expect(future).toHaveCount(0);

	await page.getByRole('button', { name: 'Play', exact: true }).click();
	await expect
		.poll(() =>
			page
				.locator('.preview-player video')
				.last()
				.evaluate((video) => (video as HTMLVideoElement).currentTime)
		)
		.toBeGreaterThan(0.3);
	await page.getByRole('button', { name: 'Pause', exact: true }).click();
	await expect(future).toHaveCount(0);
	await expect(page.locator('.element-waveform path')).toHaveCount(4);
	await expect(page.locator('.element-waveform rect')).toHaveCount(0);

	for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Zoom In' }).click();
	const strip = page.locator(`[data-element-id="${futureId}"] .timeline-filmstrip`);
	await expect(strip).toHaveCount(0);
	const scroll = page.locator('#timeline-scroll-container');
	await scroll.evaluate((el) => (el.scrollLeft = 4700));
	await expect(strip).toBeInViewport();
	const width = await strip.evaluate((node) => node.clientWidth);
	const tiles = strip.locator('img');
	await expect(tiles.first()).toBeAttached();
	const tileWidth = await tiles.first().evaluate((tile) => tile.clientWidth);
	expect(await tiles.count()).toBeLessThan(Math.ceil(width / tileWidth));
	const ruler = await page.locator('.timeline-ruler').boundingBox();
	if (!ruler) throw new Error('Missing ruler');
	await page.mouse.click(500, ruler.y + 10);
	await expect(future).toBeVisible();
	await expect
		.poll(() => future.evaluate((el) => (el as HTMLVideoElement).currentTime))
		.toBeGreaterThan(0);
});

for (const rate of [1, 4]) {
	test(`timeline gestures | clips=10 CPU=${rate}x`, async ({ page }) => {
		test.setTimeout(90000);
		await page.goto('./');
		await page.locator('#svelte-announcer').waitFor({ state: 'attached' });
		await page.setViewportSize({ width: 2000, height: 1140 });
		await addMixedMedia(page);
		await page.getByRole('tab', { name: 'Text' }).click();
		await page.getByRole('button', { name: 'Add text' }).click();

		const session = await page.context().newCDPSession(page);
		await session.send('Emulation.setCPUThrottlingRate', { rate });
		await session.send('Performance.enable');
		async function counters() {
			const { metrics } = await session.send('Performance.getMetrics');
			return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
		}

		for (const gesture of ['move', 'left', 'right', 'audio']) {
			const clip = page
				.locator('.timeline-row-element')
				.filter({
					has: page.locator(gesture === 'audio' ? '.element-waveform' : '.timeline-filmstrip')
				})
				.first();
			await clip.hover();
			const initial = await clip.boundingBox();
			if (!initial) throw new Error('Missing timeline clip');
			const move = gesture === 'move';
			const left = gesture === 'left';
			const dx = move || left ? 60 : -60;
			const x = initial.x + (move ? initial.width / 2 : left ? 4 : initial.width - 4);
			const y = initial.y + initial.height / 2;
			await page.mouse.move(x, y);
			await page.mouse.down();
			const finish = await page.evaluateHandle(observeDrag);
			const before = await counters();
			await page.mouse.move(x + dx, y, { steps: 60 });
			const after = await counters();
			const metrics = await finish.evaluate((read) => read());
			if (!move) {
				const handle = await clip
					.locator('.timeline-row-element-handle')
					.nth(left ? 0 : 1)
					.boundingBox();
				if (!handle) throw new Error('Missing live trim handle');
				expect(handle.x + handle.width / 2).toBeCloseTo(x + dx, 0);
			}
			if (rate === 1 && process.env.VOIDCUT_CAPTURE) {
				await page.locator('.timeline-container').screenshot({
					path: process.env.VOIDCUT_CAPTURE + '/' + gesture + '.png',
					animations: 'disabled'
				});
			}
			await page.mouse.up();
			console.log({
				gesture,
				rate,
				moves: metrics.moves,
				dragMs: metrics.dragMs,
				mutations: metrics.mutations,
				gapsOver25Ms: metrics.gapsOver25Ms,
				taskMs: (after.TaskDuration - before.TaskDuration) * 1000,
				layouts: after.LayoutCount - before.LayoutCount
			});
			expect(metrics.moves).toBe(60);

			const checkPosition = async (offset: number, width: number) => {
				const box = await clip.boundingBox();
				if (!box) throw new Error('Clip disappeared');
				expect(Math.abs(box.x - offset)).toBeLessThan(1);
				expect(Math.abs(box.width - width)).toBeLessThan(1);
			};

			await checkPosition(initial.x + (move || left ? dx : 0), initial.width - (move ? 0 : 60));
			await page.keyboard.press('ControlOrMeta+z');
			await checkPosition(initial.x, initial.width);
		}
	});
}
