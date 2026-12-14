<script lang="ts">
	import {
		currentPlaybackTime,
		currentTimelineScale,
		maxPlaybackTime,
		maxTimelineScale,
		minTimelineScale,
		previewPlaying,
		selectedElement,
		timelineTracks,
		windowWidth
	} from '../../../stores/store';
	import IconButton from '../shared/IconButton.svelte';
	import DeleteIcon from '$lib/assets/timeline/delete.png';
	import IncreaseIcon from '$lib/assets/timeline/increase.png';
	import DecreaseIcon from '$lib/assets/timeline/decrease.png';
	import FitToScaleIcon from '$lib/assets/timeline/fit.png';
	import SplitIcon from '$lib/assets/timeline/split.png';
	import DuplicateIcon from '$lib/assets/timeline/duplicate.png';
	import MoveBackwardIcon from '$lib/assets/timeline/move-backward.svg';
	import MoveForwardIcon from '$lib/assets/timeline/move-forward.svg';
	import { generateId } from '$lib/utils/utils';
	import { CONSTS } from '$lib/utils/consts';
	import {
		getIndexOfSelectedElementInTracks,
		getNextHigherScale,
		getNextLowerScale,
		moveElementToAdjacentRow,
		thumbOverSelectedElement
	} from '$lib/utils/timeline.utils';
	import { msToS, formatPlaybackTime } from '$lib/utils/time.utils';
	import { formatShortcutTooltip } from '$lib/utils/keyboard-shortcuts.utils';
	import {
		deleteSelectedTimelineElement,
		duplicateSelectedTimelineElement,
		splitSelectedTimelineElement
	} from '$lib/utils/timeline-actions.utils';
	import { runTimelineEdit } from '$lib/utils/timeline-history.utils';

	$: disableDelete = $previewPlaying;
	$: disableSplit =
		$previewPlaying ||
		thumbOverSelectedElement($selectedElement.elementId, $timelineTracks, $currentPlaybackTime) ===
			-1;
	$: disableScaleIncrease = $currentTimelineScale >= $maxTimelineScale;
	$: disableScaleDecrease = $currentTimelineScale <= $minTimelineScale;
	$: disableRightButtons = !$timelineTracks.length;
	$: disableLeftButtons = !$selectedElement.elementId || disableRightButtons;

	function increaseTimelineScale() {
		currentTimelineScale.set(getNextHigherScale());
	}

	function decreaseTimelineScale() {
		currentTimelineScale.set(getNextLowerScale());
	}

	function fitScaleToScreen() {
		const maxPlayback = $maxPlaybackTime;
		const scroll = document.getElementById('timeline-scroll-container');
		const width = (scroll?.clientWidth ?? $windowWidth) - CONSTS.timelineRowOffset;

		// convert the max playback time (+ plus a small buffer to have some space on the right edge) from milliseconds into seconds
		const maxPlaybackInS = Math.ceil(msToS(maxPlayback + 500));

		// for long projects even one pixel per second can exceed the viewport
		if (width <= 0) return;
		const fit = width / maxPlaybackInS;
		currentTimelineScale.set(Math.floor(fit) || fit);
		if (scroll) scroll.scrollLeft = 0;
	}

	// move forward means up and move backward means down in the timeline
	function moveSelectedElementToAdjacentRow(direction: 'up' | 'down') {
		const indices = getIndexOfSelectedElementInTracks();

		if (!indices) {
			return;
		}

		runTimelineEdit(() =>
			timelineTracks.update((tracks) =>
				moveElementToAdjacentRow(tracks, indices, direction, generateId())
			)
		);
	}
</script>

<div class="flex flex-row px-2 py-[6px] timeline-controls items-center">
	<div class="flex-1">
		<div class="flex gap-[6px] items-center">
			<IconButton
				onClickCallback={deleteSelectedTimelineElement}
				icon={DeleteIcon}
				alt={'Delete'}
				tooltipText={formatShortcutTooltip('Delete', 'delete')}
				size={CONSTS.timelineControlButtonSize}
				disabled={disableLeftButtons || disableDelete}
			></IconButton>
			<IconButton
				onClickCallback={splitSelectedTimelineElement}
				icon={SplitIcon}
				alt={'Split'}
				tooltipText={formatShortcutTooltip('Split', 'split')}
				size={CONSTS.timelineControlButtonSize}
				disabled={disableLeftButtons || disableSplit}
			></IconButton>
			<IconButton
				onClickCallback={duplicateSelectedTimelineElement}
				icon={DuplicateIcon}
				alt={'Duplicate'}
				tooltipText={formatShortcutTooltip('Duplicate', 'duplicate')}
				size={CONSTS.timelineControlButtonSize}
				disabled={disableLeftButtons}
			></IconButton>
			<IconButton
				onClickCallback={() => moveSelectedElementToAdjacentRow('up')}
				icon={MoveForwardIcon}
				alt={'Move Forward'}
				tooltipText={'Move Forward'}
				size={CONSTS.timelineControlButtonSize}
				disabled={disableLeftButtons}
			></IconButton>
			<IconButton
				onClickCallback={() => moveSelectedElementToAdjacentRow('down')}
				icon={MoveBackwardIcon}
				alt={'Move Backward'}
				tooltipText={'Move Backward'}
				size={CONSTS.timelineControlButtonSize}
				disabled={disableLeftButtons}
			></IconButton>
		</div>
	</div>
	<div class="flex-1 text-center">
		<div class="flex gap-1 justify-center">
			<div class="font-bold text-[15px]">
				{formatPlaybackTime($currentPlaybackTime)} /
				{formatPlaybackTime($maxPlaybackTime)}
			</div>
		</div>
	</div>
	<div class="flex-1 text-right">
		<div class="flex justify-end gap-[6px] mr-3 text-lg items-center">
			<IconButton
				onClickCallback={decreaseTimelineScale}
				icon={DecreaseIcon}
				alt={'Zoom Out'}
				tooltipText={'Zoom Out'}
				size={CONSTS.timelineControlButtonSize}
				disabled={disableRightButtons || disableScaleDecrease}
			></IconButton>
			<IconButton
				onClickCallback={increaseTimelineScale}
				icon={IncreaseIcon}
				alt={'Zoom In'}
				tooltipText={'Zoom In'}
				size={CONSTS.timelineControlButtonSize}
				disabled={disableRightButtons || disableScaleIncrease}
			></IconButton>
			<IconButton
				onClickCallback={fitScaleToScreen}
				icon={FitToScaleIcon}
				alt={'Fit To Screen'}
				tooltipText={'Fit To Screen'}
				size={CONSTS.timelineControlButtonSize}
				disabled={disableRightButtons}
			></IconButton>
		</div>
	</div>
</div>
