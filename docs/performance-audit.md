# Editor performance audit

## Implementation and verification

The following changes are on `perf/editor-responsiveness`. The original v1.1.0 measurements and prioritization below are retained for context.

### Matched development benchmarks

We ran the same headless Chromium gestures against the verified development server at `211e332` and after the changes. Each cell reports the median of three fresh-page runs on the same machine. The mixed project uses the local example files in the Playwright fixture. This comparison uses normal startup and the real handlers throughout.

| Gesture            | Native before | Native after | 4× slowdown before | 4× slowdown after |
| ------------------ | ------------: | -----------: | -----------------: | ----------------: |
| Caption only       |       1.05 ms |      0.09 ms |            3.92 ms |           0.21 ms |
| Caption, ten clips |       1.96 ms |      0.10 ms |            9.96 ms |           0.23 ms |
| Move video         |        145 ms |       146 ms |             575 ms |            275 ms |
| Trim video start   |        266 ms |       161 ms |            1520 ms |            308 ms |
| Trim video end     |        236 ms |       159 ms |            1521 ms |            297 ms |
| Trim audio end     |        253 ms |       152 ms |            1471 ms |            282 ms |

The preview measure is the 95th percentile of event dispatch for 90 moves. The timeline measure is Chromium's accumulated main-thread task time during 60 one-pixel moves, from the DevTools `Performance.getMetrics` counter. We moved a video 60 px right, shortened it separately from each edge and shortened an audio clip from the right. After each edit the test undoes it and checks the original bounds. Measurements end before release, so include pointer-up and rendering in a device trace before drawing conclusions about perceived latency. The automated test duration includes Playwright pacing. Run-to-run CPU variation makes operation counts especially useful.

At 4× slowdown, timeline mutations while moving text fell from 1,800 to 0. Layouts during a timeline move fell from 61 to 3. Video trim mutations fell from 3,300 to 360 on the left and from 2,760 to 60 on the right. Audio trim mutations fell from 2,580 to 60.

### Changes by file

| Files                                                                                                                                                                                                                                                        | Behavior and rationale                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [TextOverlay.svelte](../src/lib/components/Preview/TextOverlay.svelte)                                                                                                                                                                                       | Translates the canvas and handles together while moving. Resizes redraw locally. Pointer-up applies the last clamped coordinates once. Cancellation clears the draft. Undo now reaches the editor even when a resize handle has focus.                              |
| [TimelineRowElement.svelte](../src/lib/components/Timeline/TimelineRowElement.svelte) and [timeline-trim.utils.ts](../src/lib/utils/timeline-trim.utils.ts)                                                                                                  | Capture the pointer on one handle, calculate from the initial position, constrain changes by neighbors and source speed and update only that clip while trimming. The shared timeline, inspector and preview receive the change on release. Undo restores one edit. |
| [Timeline.svelte](../src/lib/components/Timeline/Timeline.svelte), [timeline.utils.ts](../src/lib/utils/timeline.utils.ts), [store.ts](../src/stores/store.ts), [Timeline.ts](../src/lib/interfaces/Timeline.ts) and [consts.ts](../src/lib/utils/consts.ts) | Removed window-wide resize dispatch, its store, event names and types. Removed redundant layout reads from scrolling and scrubbing, and clean up remaining window listeners on unmount.                                                                             |
| [TimelineRow.svelte](../src/lib/components/Timeline/TimelineRow.svelte) and [TimelineFilmstrip.svelte](../src/lib/components/Timeline/TimelineFilmstrip.svelte)                                                                                              | Translate the drop marker and limit filmstrip images to the viewport plus a screen on either side. Source-relative sampling preserves frame alignment through zoom, scroll and trim.                                                                                |
| [waveform.utils.ts](../src/lib/utils/waveform.utils.ts) and [ffmpeg.utils.ts](../src/lib/utils/ffmpeg.utils.ts)                                                                                                                                              | New audio imports generate one SVG path per clip. Existing saved SVGs stay compatible. The optional thumbnail generator reads the original bytes directly and falls back to the timeline SVG during encoder startup.                                                |
| [PreviewPlayer.svelte](../src/lib/components/Preview/PreviewPlayer.svelte)                                                                                                                                                                                   | Index sources by media ID, stop inactive playback before sync, seek on entry or drift and avoid rewriting unchanged gain, volume and speed.                                                                                                                         |
| [+page.svelte](../src/routes/+page.svelte), [persistence.utils.ts](../src/lib/utils/persistence/persistence.utils.ts) and [RestoreStateDialog.svelte](../src/lib/components/persistence/RestoreStateDialog.svelte)                                           | Size and restore independently of FFmpeg, read the project once, serialize changed-store writes and wait for clear before reload. Removed the unused worker in `src/lib/utils/persistence/persistence.worker.js`. Store identity checks rely on immutable edits.    |
| [timeline-trim.utils.test.ts](../src/lib/utils/__tests__/timeline-trim.utils.test.ts) and [persistence.utils.test.ts](../src/lib/utils/__tests__/persistence.utils.test.ts)                                                                                  | Exercise bounds, source speed, no-op saves, clearing, failed writes, restore and edits during a pending save.                                                                                                                                                       |
| [editor-gestures.spec.ts](../tests/browser/editor-gestures.spec.ts) and [preview-drag.spec.ts](../tests/browser/preview-drag.spec.ts)                                                                                                                        | Check live geometry, cancellation, undo and offline restore. The opt-in suite adds mixed-media performance measurements, playback and zoom coverage.                                                                                                                |

### Remaining checks

Compare with the affected device and real project, especially at high display scale. Long projects still mount offscreen clips and ruler ticks. Repeated-source export memory remains a separate profiling task. No production build or export speed measurement was part of this comparison.

## Original release audit

**Start with preview text movement.** The amount of work per pointer event grows with the project even though only one caption moves. Keep transient geometry in the overlay and publish one edit on release. Then address periodic save stalls and playback work independently.

## What we measured

The test approximates the reported project at time zero with the inspector open and playback paused. It uses a default caption above three video, four audio and two image clips across six tracks. Some clips start later. The same drag with just the caption provides a control.

We replayed the deployed files from `origin/gh-pages` at `9b51024` locally in headless Chromium 159.0.8154.6. Source was `v1.1.0` at `211e332`. The viewport was 2000 × 1140 at device pixel ratio 1. Each fresh page got a warm-up drag, then 90 mouse moves covering 180 × 90 CSS pixels. Values below are medians of three runs per condition.

| Scenario                             | p95 dispatch, native | p95 dispatch, 4× CPU slowdown | 90 moves, 4× slowdown | Timeline mutations per drag |
| ------------------------------------ | -------------------: | ----------------------------: | --------------------: | --------------------------: |
| Text only                            |               0.7 ms |                        3.7 ms |                1.50 s |                         180 |
| Ten clips                            |               1.7 ms |                       10.3 ms |                2.83 s |                       1,800 |
| Ten clips, local movement experiment |               0.1 ms |                        0.3 ms |                1.48 s |                          20 |

Dispatch measures elapsed time from window capture to bubbling, including intervening reactive work. The experiment timed its intercepted moves through the transform writes. These figures exclude subsequent paint and display latency. Playwright waits for input processing, so a longer gesture can coexist with regular animation callbacks. At native speed all three cases took about 1.48 s. We did **not** reproduce severe stutter at native speed on this machine.

The release replay blocked external downloads, so FFmpeg initialization and automatic backups were inactive. This isolated dragging. The exact user media, hardware, browser, display scale and project history remain unknown.

### Why movement scales with clip count

1. [TextOverlay.svelte](../src/lib/components/Preview/TextOverlay.svelte#L146) updates `timelineTracks` on every move. [History](../src/lib/utils/history.utils.ts) already groups the gesture into one undo step. That still lets subscribers process every intermediate position.
2. [PreviewPlayer.svelte](../src/lib/components/Preview/PreviewPlayer.svelte#L222) flattens all tracks, finds media and replaces player records. The mixed drag read preview media `src` properties 810 times. These reads do not imply downloads or new decodes.
3. [Timeline.svelte](../src/lib/components/Timeline/Timeline.svelte#L105) rescans clip ends. [TimelineRowElement.svelte](../src/lib/components/Timeline/TimelineRowElement.svelte#L63) resets drag position and reactive class bindings run across clips. We observed 20 timeline mutations per move, including class writes. Mutation counts measure work, not repaints.
4. [The text renderer](../src/lib/utils/text-overlay.utils.ts#L294) clears a full preview canvas and measures and wraps text again. A position change leaves the line breaks unchanged. Doubling display scale quadruples the pixel area.

### First change to try

In the browser experiment, the first 89 moves translated the canvas and hit area together. The final move used the normal handler and landed within one pixel of the target. This reduced canvas clears from 90 to 1 and preview source reads from 810 to 9. It estimates the opportunity for an in-bounds move. The experiment bypassed normal event handling and did not implement resizing or cancellation.

- Keep the initial geometry and latest clamped delta in [TextOverlay.svelte](../src/lib/components/Preview/TextOverlay.svelte). Reuse [applyTextOverlayGesture](../src/lib/utils/text-overlay.utils.ts#L121). Translate the canvas and selection together, keeping overflow inside the preview. Commit the final coordinates once on pointer-up and clear the offset in the same update. Preserve keyboard edits. Coalesce to one animation callback only if multiple moves arrive per frame.
- For resize, try local geometry with at most one redraw per frame. Only cache layout if traces still show significant measurement cost. Invalidate on size, font readiness, text, typography, display scale and aspect changes. Keep the shared export renderer as the reference.
- Compare each step separately. A frame throttle alone still processes the entire project once per frame. Broad changes to store structure or media decoding can wait until the isolated gesture is measured.

## Other findings in priority order

The following probes used the development checkout with the same mixed project. They address separate interactions and potential interruptions during editing.

| Area and likely impact              | Evidence                                                                                                                                                                                                                                                                                                                                                | Change to test and validation                                                                                                                                                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **High · periodic save stalls**     | [Persistence](../src/lib/utils/persistence/persistence.utils.ts#L43) reads and writes five stores every 10 seconds. It calls [IndexedDB helpers](../src/lib/utils/persistence/persistence.worker.js) directly despite creating a worker. Three manual saves took 21–22 ms each just inside the synchronous media `put` call, including unchanged media. | Track dirty stores, write only changed values, await completion and avoid overlapping saves. Measure a 30-second drag across backups. Aim for zero media writes after a text-only edit. Verify reload, deletion and recovery after write failure. |
| **High · playback with many clips** | [PreviewPlayer](../src/lib/components/Preview/PreviewPlayer.svelte#L86) configures and corrects media time before checking whether the clip is active. During about one second of playback three future clips received 60 `currentTime` assignments.                                                                                                    | Check bounds first. Pause on exit, seek on entry or actual drift, and update static settings when changed. Preserve fades. Count inactive seeks and check cuts, trims, speed, scrubbing, audio sync and dropped video frames.                     |
| **Medium · long editing sessions**  | [Row mounts](../src/lib/components/Timeline/TimelineRowElement.svelte#L95) register two window resize listeners without cleanup. Chromium counted 26 such listeners initially and 166 after ten undo/redo cycles of adding the caption, still at ten clips.                                                                                             | Unregister on destroy or route resize through one timeline handler. Repeat 100 cycles, confirm a stable listener count and inspect retained nodes.                                                                                                |
| **Medium · startup and restore**    | [Page startup](../src/routes/+page.svelte#L72) awaits FFmpeg before sizing, restore and backup setup. Two early benchmark runs saw a 76.7 px horizontal mismatch while sizing settled. The benchmark now triggers resize and waits for 16∶9.                                                                                                            | Initialize layout and restore independently of the encoder. Delay the core until needed or load it in parallel. Test offline and delayed loading, first audio import and first export. Measure time to a correctly sized, editable project.       |

### Profile before investing

- **Long timelines.** The fixture had 3,040 [waveform rectangles](../src/lib/utils/waveform.utils.ts#L55) and 44 [filmstrip images](../src/lib/components/Timeline/TimelineFilmstrip.svelte#L50). Tile lists are cached, but tile count follows full source width. Test a long, highly zoomed project. If layout or paint dominates, window visible tiles and ruler ticks and compare a single waveform path with the rectangles. Check trim alignment and scroll latency.
- **Repeated media.** [Import](../src/lib/utils/file.utils.ts#L75) stores full data URLs. [Export](../src/lib/utils/ffmpeg.utils.ts#L239) decodes them per clip. Compare peak memory and preparation time for one source split into 20 clips. Try sharing decoded input per media ID before changing storage formats. Verify worker buffer ownership, cleanup and identical output.

## Repeatable checks

Use the [opt-in Playwright test](../tests/browser/preview-drag.spec.ts) with Chromium, the seven local files listed there under the ignored `examples` directory and an existing server verified to serve the checkout. Adjust the URL for that server. The test does not start one.

```powershell
$env:VOIDCUT_BASE_URL = 'http://127.0.0.1:5191/voidcut/'
$env:VOIDCUT_PERF = '1'
npm run test:browser -- preview-drag --workers=1 --repeat-each=3
```

The test runs the real gesture, checks the final position, undo and redo, and logs dispatch, frame gaps, elapsed input time and timeline mutations. It excludes pointer-up from timing, so inspect release separately. It does not inject the experimental shortcut. Compare like builds with the same browser and assets. The development checkout passed all 12 runs and reproduced 180 versus 1,800 mutations.

**Proposed acceptance criteria**

- During movement, aim for zero timeline changes and no unrelated media updates. Allow one edit at release. Target a ten-clip p95 below 4 ms at 4× slowdown on this machine, with no release hitch. Track timings as diagnostics until variation is known.
- Check the original project on the affected device with a performance recording. Inspect input through presentation, missed frames, layout, paint, garbage collection and saves. Compare fresh and restored projects, 1/10/50 clips, high display scale, overlapping text and multiline resize. A 60 Hz frame allows 16.7 ms for all work, a 120 Hz frame 8.3 ms.
- Verify alignment throughout the drag, clamping at every edge, fast release, pointer cancellation, playback interruption, keyboard nudges, one-step undo/redo, persistence and exported text placement. Run `npm test` and `npm run check` alongside browser checks.
