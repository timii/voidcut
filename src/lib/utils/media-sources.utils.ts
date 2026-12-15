import type { IMedia } from '$lib/interfaces/Media';

// the preview owns one URL per source, even when several clips use the same file
export function createPreviewSources() {
	const urls = new Map<Blob, string>();

	function update(media: IMedia[]) {
		const keep = new Set<Blob>();
		const sources = new Map<string, string>();
		for (const { mediaId, src } of media) {
			if (typeof src === 'string') {
				sources.set(mediaId, src);
				continue;
			}
			keep.add(src);
			const url = urls.get(src) ?? URL.createObjectURL(src);
			urls.set(src, url);
			sources.set(mediaId, url);
		}
		for (const [file, url] of urls) {
			if (keep.has(file)) continue;
			URL.revokeObjectURL(url);
			urls.delete(file);
		}
		return sources;
	}

	return { update, destroy: () => update([]) };
}

// older projects store a base64 data URL
export async function readMediaBytes(source: Blob | string | Uint8Array) {
	if (typeof source === 'string') {
		const marker = ';base64,';
		const raw = atob(source.slice(source.indexOf(marker) + marker.length));
		const bytes = new Uint8Array(raw.length);
		for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
		return bytes;
	}
	if (source instanceof Uint8Array) return source;
	return new Uint8Array(await source.arrayBuffer());
}
