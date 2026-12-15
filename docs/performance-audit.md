# Editor performance audit

## Phase 3 · Media memory, offscreen clips and trimming

### Results against Phase 2

We reran the benchmarks against `c10aba1` on the same development server. Values are medians of three Chromium runs per revision. The media case imports a 15.023 s MP4, saves it, then restores 20 sequential clips using the same source at 40 px/s in a 1440 × 900 viewport.

| At the start of the repeated-video project      |                    Phase 2 |         Phase 3 |
| ----------------------------------------------- | -------------------------: | --------------: |
| Source payload                                  | 3,330,858 ASCII characters | 2,498,125 bytes |
| Preview video elements                          |                         20 |               1 |
| Mounted timeline clips                          |                         20 |               5 |
| JavaScript heap after forced garbage collection |                   8.82 MiB |        5.35 MiB |
| Main-thread task time during import             |                      50 ms |           34 ms |

The file payload is 25% smaller without base64 encoding. The heap sample was 39% lower after reload. The payload excludes thumbnails, tracks and IndexedDB overhead. Chromium’s heap counter excludes most native decoder, GPU and file storage costs. The number of players still grows with simultaneous layers. A unit test verifies that 20 clips sharing one source require one worker file write while keeping all 20 FFmpeg inputs. We did not measure encoding speed.

At 10, 50 and 100 staggered caption tracks, nine clip components mounted initially in each test. The row containers remain available for drops. Median cross-row movement took 87 → 90 ms, 81 → 72 ms and 85 → 74 ms respectively. The hour-long timeline took 16 → 15 ms to zoom and 85 → 81 ms to scrub. The playhead moved on 73 of 73 sampled frames in both versions.

In the original ten-element mixed project, dragging preview text caused zero timeline mutations. The 95th percentile frame interval held at 16.67 ms with no gaps above 25 ms at either CPU setting. At 4× slowdown, median p95 pointer dispatch increased from 0.22 to 0.38 ms. Dispatch measures synchronous handlers only. These results do not establish an improvement in perceived text drag latency.

### Live trimming

The mixed-media benchmark at 2000 × 1140 records main-thread task time and layout counts over 60 pointer moves before release. These are medians from the final gesture rerun.

| Gesture                  | Normal CPU, Phase 2 → 3 | 4× slowdown, Phase 2 → 3 | Layouts at 4×, Phase 2 → 3 |
| ------------------------ | ----------------------: | -----------------------: | -------------------------: |
| Move video               |              75 → 75 ms |             278 → 262 ms |                      3 → 4 |
| Shorten video from start |            108 → 109 ms |             373 → 297 ms |                     60 → 0 |
| Shorten video from end   |             99 → 100 ms |             501 → 301 ms |                     60 → 0 |
| Shorten audio from end   |            109 → 110 ms |             384 → 298 ms |                     60 → 1 |

The consistent gain was eliminating repeated layout during shortening. The slower CPU simulation showed 20–40% lower trim task time. At normal speed the median difference was 1 ms. Runs varied considerably. Before the final outline adjustment the Phase 3 medians at 4× were 344, 356 and 309 ms for those three trims. Both batches had the same trim layout counts and no sampled gaps above 25 ms. Moving the handle and clipping the strip also increased DOM mutations on end trims from 60 to 122. The timings are diagnostic and exclude release, decoding after a seek and the time until a frame reaches the display.

### Verification

The final checks passed all 259 unit tests, 35 browser tests, Svelte diagnostics, ESLint and Prettier on the changed code. The three-run benchmark passed 39 cases. After refining the trim outline we reran the full suite and the six gesture benchmarks. The real export test trimmed a clip to one second, duplicated it and decoded the downloaded MP4 in Chromium. It verified a height of 480 pixels and a duration of two seconds.

All six automated screenshot comparisons passed. Against the local Phase 2 captures, the final caption, resize, move, drop, scroll and scrub images matched exactly. Fit to Screen differed at one pixel by at most 2/255. The mixed preview had small color differences up to 7/255. The two live video trim captures differed at 85 and 84 of 776,000 pixels, confined to the edges of the handles. We inspected the outlines, filmstrips and audio waveform and verified live handle position, committed geometry and undo. These checks cover development Chromium with example media. Production builds, other browsers, total system memory and the original project on the user's hardware remain unverified.

To reproduce, use the verification steps below and choose a new `VOIDCUT_CAPTURE` directory. The media cases require the ignored local examples listed in `preview-drag.spec.ts`. Set `$env:VOIDCUT_EXPORT = '1'` alongside `VOIDCUT_PERF` for the export test. It downloads the application's FFmpeg core from unpkg. For three timing samples without re-encoding each time, run `npm run test:browser -- --workers=1 preview-drag timeline-performance media-performance --repeat-each=3 --grep-invert "export two"`. Captures and visual checks happen outside the measured gestures.

### What changed

- `Media.ts` allows original files and older data URLs. `file.utils.ts` keeps new imports as files in IndexedDB and uses one temporary video player for metadata, the thumbnail and the filmstrip. It releases the player and URL even when decoding fails.
- `media-sources.utils.ts` shares a preview URL for each file and releases it on replacement, removal or editor teardown. It reads bytes for export on demand. `media-sources.utils.test.ts` checks sharing, replacement, cleanup and old data URLs.
- `Player.ts` limits registered players to media elements and drops the stale URL field. `PreviewPlayer.svelte` mounts clips intersecting a time window from one second before the current whole second to three seconds after it. Overlapping clips keep their stacking order. Players leaving that window release their media and audio connections. A paused seek now positions the newly mounted video at the requested frame.
- `Timeline.svelte` tracks visible rows and 512 px scroll sections with a buffer. `TimelineRow.svelte` keeps the drop targets and selected clip available during scrolling, while distant clips skip their component, waveform and thumbnail work. `TimelineRowElement.svelte` crops the existing strip and moves the handle during inward audio and video trims. Release commits the new width. Extending a clip still uses normal resizing.
- `Ffmpeg.ts` carries a source ID and the original media into export. `ffmpeg-input.utils.ts` writes one buffer per source, keeps independent FFmpeg input streams for each clip and cleans up on errors. `ffmpeg-text.utils.ts` delegates that file handling to the shared helper. `ffmpeg.utils.ts` indexes media by ID, uses the shared input names and releases scratch files and download URLs.
- `ffmpeg.utils.test.ts` checks shared inputs, transferred buffers, different files with the same name and failed exports. `ffmpeg-text.utils.test.ts` exercises text cleanup through the shared helper.
- `media-performance.spec.ts` adds the repeated-video workload, a seek to the final clip and back, playback across a cut and a real MP4 export. `preview-drag.spec.ts` checks player counts, paused seeks and live trim handles. `timeline-performance.spec.ts` checks the mounted clip count and scrolling to distant tracks. `workbench.spec.ts` reloads an older image project and checks deletion and undo.

## Phase 2 · Timeline and playback

### Results against Phase 1

The baseline was `b40547f`. We ran three fresh Chromium pages per case at 1440 × 900 on the same development checkout before and after the changes. The new benchmark restores text clips from IndexedDB with one clip per row. Values below are medians. Main-thread task time includes browser work during the gesture. It does not measure input-to-screen latency.

| Workload                                                     |         Phase 1 |         Phase 2 |
| ------------------------------------------------------------ | --------------: | --------------: |
| Zoom an hour from 40 to 80 px/s                              |           71 ms |           19 ms |
| Scrub 60 moves at 30 minutes                                 |          156 ms |          103 ms |
| Ruler blocks mounted at that point                           |           3,601 |              28 |
| Move across rows, 10 clips                                   |           84 ms |          104 ms |
| Move across rows, 50 clips                                   |           86 ms |          102 ms |
| Move across rows, 100 clips                                  |           96 ms |          109 ms |
| Playhead transform changes in 1.2 s                          | 24 of 73 frames | 73 of 73 frames |
| Canvas width measurements over 60 resize moves, warm caption |             496 |               0 |

Cross-row timings varied. At ten clips, the ranges were 81–113 ms and 101–110 ms, so the results do not establish a general dragging speedup. Pointer-up was measured separately in Phase 2 and took 4, 5 and 6 ms at 10, 50 and 100 clips. Playhead samples describe UI motion. Video decoding and media synchronization run separately. Different captions or new line breaks can require fresh width measurements.

### Alternating revisions to control timing variation

The separate runs above showed slower cross-row moves, so we replayed the same gestures while alternating revisions. A temporary Playwright comparison loaded either the archived Phase 1 sources or the working editor from the same development server, verified the active drag implementation and repeated the order 1, 2, 2, 1 three times. All 36 cross-row tests passed. These medians come from six runs per revision, with screenshot capture off.

| Caption tracks | Move, Phase 1 → 2 | Release, Phase 1 → 2 |
| -------------- | ----------------: | -------------------: |
| 10             |  105.5 → 103.5 ms |           8.5 → 4 ms |
| 50             |       105 → 95 ms |             9 → 5 ms |
| 100            |     113.5 → 94 ms |          13.5 → 6 ms |

The two comparisons disagree on movement time. Treat the movement result as inconclusive, particularly on small projects. Release was consistently cheaper in the alternating comparison.

We also replayed the ten-clip video and audio gestures in `preview-drag.spec.ts` at 4× CPU slowdown in the same order. Each cell below shows the median and range of six runs per revision. All 12 tests passed their geometry and undo checks.

| Gesture over 60 moves | Phase 1 task time | Phase 2 task time | DOM changes, Phase 1 → 2 |
| --------------------- | ----------------: | ----------------: | -----------------------: |
| Move video            |  388 ms (325–654) |  308 ms (278–320) |                242 → 117 |
| Trim video start      |  489 ms (419–672) |  524 ms (389–593) |                360 → 180 |
| Trim video end        |  493 ms (387–659) |  425 ms (407–646) |                  60 → 60 |
| Trim audio end        |  481 ms (381–656) |  457 ms (388–635) |                  60 → 60 |

Moving video improved most reliably. Trimming still triggered 60 layouts per gesture. Trimming the video start took 7% more median task time despite fewer DOM mutations. The ranges overlap and neither revision showed a sampled frame gap over 25 ms in these runs. Profile layout and paint at the left edge next, especially at high zoom. The mixed-media timeline captures during move and each video trim differed by 327–337 pixels out of 776,000, with a maximum channel difference of 10/255. Handles and thumbnail alignment were intact.

The final run passed all 256 unit tests, 32 browser tests with profiling enabled, the Svelte type check and ESLint on changed files. The expanded benchmark passed another 15 cases in the three-run comparison. The caption and resize screenshots matched Phase 1 exactly. The drop screenshot differed by nine pixels on the inspector edge, away from the clip and marker. Scroll and scrub each differed by one pixel at the viewport edge. Fit to Screen has a new reference because the old calculation produced a zero scale. We also inspected the ten-clip media preview and timeline. These checks cover development Chromium. Production builds, exports and the user's original project on their hardware remain unverified.

### What changed

- `TimelineRowElement.svelte` captures the pointer for moves as it already does for trimming. `TimelineFilmstrip.svelte` keeps the thumbnail strip at its intrinsic width as the clip edges move. The moving clip and the new `TimelineDropIndicator.svelte` handle feedback until release. `TimelineRow.svelte` and `TimelineRowDivider.svelte` still accept media from the library. They no longer watch every clip move or measure every divider on mount.
- `timeline-drop.utils.ts` finds the target directly from the fixed divider and track heights. The same coordinates drive the marker and drop, including snapping at the start. `drop-timeline-element-handler.utils.ts` copies only affected rows and preserves exact clip duration through collisions. The separate `hover-timeline-element-handler.utils.ts` scan was removed. `Timeline.ts`, `consts.ts` and `store.ts` shed obsolete event types, drag state and duplicate position stores. `package.json` and `package-lock.json` remove the unused drag library.
- `Timeline.svelte` calculates project length once per edit. `TimelineRuler.svelte` keeps the full scroll range and renders nearby ticks in buffered sections. `TimelineControls.svelte` allows fractional zoom for long projects and returns to the regular zoom steps afterwards. `persistence.utils.ts` repairs previously saved zero scales on restore.
- `playback.utils.ts` uses elapsed time so a delayed timer can catch up and stop on the exact project end. `TimelineThumb.svelte` updates its transform on animation frames while media and editor updates stay on the 50 ms timer. `PreviewControls.svelte` derives button state without queued timers. `timeline.utils.ts` removes duplicate thumb writes and exposes the split check to reactive controls.
- `TextOverlay.svelte` owns a bounded width cache from `text-overlay.utils.ts`. Resizing can rewrap words without repeatedly measuring them. A new caption, changed font or font readiness refreshes the cache. Export still uses uncached measurements.
- `timeline-drop.utils.test.ts`, `playback-clock.test.ts`, `persistence.utils.test.ts` and `text-overlay.utils.test.ts` cover drop boundaries, clock behavior, scale repair and cache invalidation. `editor-gestures.spec.ts` checks snapping, cancellation, row insertion, undo and playback controls. `timeline-performance.spec.ts` adds saved-project benchmarks and optional screenshot comparisons. `preview-drag.spec.ts` adds an optional mixed-media screenshot. `.gitignore` keeps local visual baselines out of commits.

### Verification for each phase

Use the same existing checkout server, Chromium, fonts, viewport and display scale. Verify which checkout the server serves before running the browser suite. Finish the type check before browser tests because SvelteKit sync can reload a connected page.

```powershell
npm run check
npm test
$env:VOIDCUT_BASE_URL = 'http://127.0.0.1:5191/voidcut/'
$env:VOIDCUT_PERF = '1'
$env:VOIDCUT_CAPTURE = 'node_modules/.cache/voidcut-phase2'
$env:VOIDCUT_VISUAL = '1'
npm run test:browser -- --workers=1
```

On a fresh machine, create the six local reference images on a known-good revision with `npm run test:browser -- timeline-performance --workers=1 --update-snapshots=missing` using the variables above. Inspect them before continuing. Compare captions, handles, drop outlines, labels, playhead and Fit to Screen on each pass. Playwright uses a zero color threshold and allows 25 differing pixels per frame. Inspect mixed-media captures separately because the video decoder and save timestamp can vary. Review diffs before replacing any reference.

For comparable timings, unset `VOIDCUT_VISUAL`, use a fresh capture directory and run `npm run test:browser -- timeline-performance --workers=1 --repeat-each=3`. Run the mixed-media suite below with the same assets. Keep absolute timings diagnostic. Treat placement, undo, playback, bounded ruler elements, cached measurements and visual failures as regressions to investigate.

## Phase 1 · Implementation and verification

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

Compare with the affected device and real project, especially at high display scale. Phase 2 addresses ruler ticks. Long projects still mount offscreen clips. Repeated-source export memory remains a separate profiling task. No production build or export speed measurement was part of this comparison.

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
