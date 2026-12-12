import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: './tests/browser',
	use: { baseURL: process.env.VOIDCUT_BASE_URL ?? 'http://localhost:5173/voidcut/' }
});
