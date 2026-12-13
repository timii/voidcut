import { CONSTS } from "./consts";

let audioCtx: AudioContext | undefined = undefined

// generates an svg of the waveform from a given file
export async function generateAudioWaveformTimelineImage(file: File, width?: number): Promise<string> {
    // converts the file into a binary buffer
    const arrayBuffer = await file.arrayBuffer();

    // create new audio context to use the web audio api, if undefined
    if (!audioCtx) {
        audioCtx = new window.AudioContext();
    }

    // turn binary audio into usable waveform samples
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

    // get only the left channel (mono) waveform data points (array of numbers from -1 to +1)
    const samples = audioBuffer.getChannelData(0);

    const imageWidth = Math.max(1, Math.round(width ?? 200))

    // downsample to have less data points
    const waveform = downsample(samples, imageWidth);

    // generate svg string
    const svg = generateSVG(waveform, imageWidth, CONSTS.timelineRowElementHeight);

    return svg
}

// reduce given amount samples to given amount to decrease the amount of data points in the waveform
function downsample(samples: Float32Array, amount: number): number[] {
    // define block size in which the samples should be split into
    const blockSize = Math.floor(samples.length / amount);
    const downsampled = [];

    // split the samples into blockSize chunks
    for (let i = 0; i < amount; i++) {
        let sum = 0;
        for (let j = 0; j < blockSize; j++) {
            const idx = i * blockSize + j;
            sum += Math.abs(samples[idx] || 0);
        }
        // average the absolute values
        downsampled.push(sum / blockSize);
    }

    const max = downsampled.reduce((peak, sample) => Math.max(peak, sample), 0) || 1;
    // normalize everything to range from 0 to 1.
    return downsampled.map(v => v / max);
}

// generate the svg paths from a given array of samples and fit the svg into given dimensions
function generateSVG(samples: number[], width: number, height = CONSTS.timelineRowElementHeight, color = '#ff981a') {
    const halfHeight = height / 2;
    // draw all amplitude bars in one path to keep long clips cheap to move and trim
    const bars = samples.map((value, index) => {
        if (!value) return '';
        const y = (1 - value) * halfHeight;
        return `M${index + 0.5} ${y.toFixed(2)}V${(height - y).toFixed(2)}`;
    }).join('');

    return `
        <svg 
            class="element-waveform" 
            preserveAspectRatio="none" 
            width="${width}" 
            height="${height}" 
            viewBox="0 0 ${width} ${height}" 
            xmlns="http://www.w3.org/2000/svg"
        >
            <path d="${bars}" fill="none" stroke="${color}" />
        </svg>
    `;
}
