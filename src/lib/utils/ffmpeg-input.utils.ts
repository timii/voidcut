import type { IFfmpegElement } from '$lib/interfaces/Ffmpeg';
import { readMediaBytes } from './media-sources.utils';

export interface GeneratedFileDependencies {
	writeFile: (fileName: string, data: Uint8Array) => Promise<unknown>;
	deleteFile: (fileName: string) => Promise<unknown>;
	logCleanupError?: (message: string) => unknown;
}

// each clip keeps its own input stream and trim settings, but shares its source file
export function getFfmpegInputNames(elements: IFfmpegElement[]) {
	const sources = new Map<string, string>();
	return elements.map((element, index) => {
		const id = element.kind === 'media' ? element.mediaId : undefined;
		const existing = id && sources.get(id);
		if (existing) return existing;

		const name = `${element.fileName}_${index + 1}.${element.fileExtension}`;
		if (id) sources.set(id, name);
		return name;
	});
}

export async function withFfmpegInputs<TResult>(
	elements: IFfmpegElement[],
	dependencies: GeneratedFileDependencies,
	operation: () => Promise<TResult>
): Promise<TResult> {
	const names = getFfmpegInputNames(elements);
	const written = new Set<string>();
	try {
		for (const [index, element] of elements.entries()) {
			const name = names[index];
			if (written.has(name)) continue;
			// write one buffer at a time because the worker takes ownership
			const bytes = await readMediaBytes(element.mediaData);
			written.add(name);
			await dependencies.writeFile(name, bytes);
		}
		return await operation();
	} finally {
		for (const name of written) {
			try {
				await dependencies.deleteFile(name);
			} catch (error) {
				reportSafely(
					dependencies.logCleanupError,
					`[FFMPEG] could not delete input ${name} - ${error}`
				);
			}
		}
	}
}

export function reportSafely(
	report: ((message: string) => unknown) | undefined,
	message: string
): unknown {
	try {
		return report?.(message);
	} catch {
		// diagnostics must not change export behavior
		return undefined;
	}
}
