import { describe, expect, it, vi, afterEach } from 'vitest';
import { MediaType } from '$lib/interfaces/Media';
import { createPreviewSources } from '../media-sources.utils';

afterEach(() => {
	vi.restoreAllMocks();
});

describe('preview source URLs', () => {
	it('retains shared files and releases removed, replaced and unmounted sources', () => {
		const create = vi
			.spyOn(URL, 'createObjectURL')
			.mockReturnValueOnce('blob:first')
			.mockReturnValueOnce('blob:second');
		const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
		const urls = createPreviewSources();
		const item = {
			mediaId: 'a',
			src: new Blob(['data']),
			name: 'a.png',
			type: MediaType.Image,
			loaded: true,
			previewImage: ''
		};
		const other = { ...item, mediaId: 'b' };
		const legacy = { ...item, mediaId: 'old', src: 'data:image/png;base64,AAAA' };
		const sources = urls.update([item, other, legacy]);
		expect(sources.get('a')).toBe('blob:first');
		expect(sources.get('b')).toBe('blob:first');
		expect(sources.get('old')).toBe(legacy.src);
		urls.update([other]);
		expect(create).toHaveBeenCalledTimes(1);
		expect(revoke).not.toHaveBeenCalled();
		urls.update([{ ...other, src: new Blob(['new']) }]);
		expect(revoke).toHaveBeenCalledWith('blob:first');
		urls.destroy();
		expect(revoke.mock.calls).toEqual([['blob:first'], ['blob:second']]);
	});
});
