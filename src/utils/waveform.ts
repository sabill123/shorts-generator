import type { WaveformData } from '../types';
import { fetchMediaAsBlob } from '../services/api';

// Audio Context for Web Audio API
let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!audioContext) {
    audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
  }
  return audioContext;
}

// Analyze audio file and generate waveform data
export async function analyzeAudioWaveform(
  audioUrl: string,
  options: {
    samples?: number; // Number of samples to generate
    channel?: number; // Audio channel to analyze (0 = left, 1 = right)
  } = {}
): Promise<WaveformData> {
  const { samples = 200, channel = 0 } = options;

  try {
    // Fetch the audio file
    const response = await fetch(audioUrl);
    const arrayBuffer = await response.arrayBuffer();

    // Decode audio data
    const ctx = getAudioContext();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

    // Get channel data
    const channelData = audioBuffer.getChannelData(
      Math.min(channel, audioBuffer.numberOfChannels - 1)
    );

    // Calculate peaks
    const peaks = calculatePeaks(channelData, samples);

    return {
      peaks,
      sampleRate: audioBuffer.sampleRate,
      duration: audioBuffer.duration,
    };
  } catch (error) {
    console.error('Failed to analyze audio waveform:', error);
    // Return empty waveform data
    return {
      peaks: new Array(samples).fill(0),
      sampleRate: 44100,
      duration: 0,
    };
  }
}

// Calculate peaks from audio data
function calculatePeaks(channelData: Float32Array, samples: number): number[] {
  const peaks: number[] = [];
  const samplesPerPeak = Math.floor(channelData.length / samples);

  for (let i = 0; i < samples; i++) {
    const start = i * samplesPerPeak;
    const end = Math.min(start + samplesPerPeak, channelData.length);

    let max = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(channelData[j]);
      if (abs > max) max = abs;
    }

    peaks.push(max);
  }

  // Normalize peaks to 0-1 range
  const maxPeak = Math.max(...peaks, 0.01);
  return peaks.map(p => p / maxPeak);
}

// Analyze audio from video element
export async function analyzeVideoAudioWaveform(
  videoUrl: string,
  options: { samples?: number } = {}
): Promise<WaveformData> {
  const { samples = 200 } = options;

  try {
    // Create video element to extract audio
    const video = document.createElement('video');
    video.src = videoUrl;
    video.crossOrigin = 'anonymous';
    video.muted = true;

    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = reject;
      setTimeout(() => reject(new Error('Video load timeout')), 10000);
    });

    // Use MediaElementSourceNode approach
    const ctx = getAudioContext();

    // For video files, we need to fetch as array buffer
    const response = await fetch(videoUrl);
    const arrayBuffer = await response.arrayBuffer();

    // Try to decode - this will extract audio from video
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const channelData = audioBuffer.getChannelData(0);
    const peaks = calculatePeaks(channelData, samples);

    return {
      peaks,
      sampleRate: audioBuffer.sampleRate,
      duration: audioBuffer.duration,
    };
  } catch (error) {
    console.error('Failed to analyze video audio:', error);
    return {
      peaks: new Array(samples).fill(0),
      sampleRate: 44100,
      duration: 0,
    };
  }
}

// Real-time audio level analysis
export function createAudioAnalyzer(audioElement: HTMLAudioElement): {
  getLevel: () => number;
  getFrequencyData: () => Uint8Array;
  destroy: () => void;
} {
  const ctx = getAudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;

  const source = ctx.createMediaElementSource(audioElement);
  source.connect(analyser);
  analyser.connect(ctx.destination);

  const dataArray = new Uint8Array(analyser.frequencyBinCount);

  return {
    getLevel: () => {
      analyser.getByteFrequencyData(dataArray);
      const sum = dataArray.reduce((a, b) => a + b, 0);
      return sum / dataArray.length / 255;
    },
    getFrequencyData: () => {
      analyser.getByteFrequencyData(dataArray);
      return dataArray;
    },
    destroy: () => {
      source.disconnect();
      analyser.disconnect();
    },
  };
}

// Generate waveform SVG path
export function generateWaveformPath(
  peaks: number[],
  width: number,
  height: number,
  options: {
    mirror?: boolean;
    smoothing?: number;
  } = {}
): string {
  const { mirror = true, smoothing: _smoothing = 0 } = options;

  if (peaks.length === 0) return '';

  const pointWidth = width / peaks.length;
  const centerY = height / 2;
  const maxAmplitude = mirror ? centerY : height;

  let path = '';

  // Top line
  path += `M 0 ${centerY}`;
  for (let i = 0; i < peaks.length; i++) {
    const x = i * pointWidth + pointWidth / 2;
    const y = centerY - peaks[i] * maxAmplitude;
    path += ` L ${x} ${y}`;
  }

  if (mirror) {
    // Bottom line (mirrored)
    for (let i = peaks.length - 1; i >= 0; i--) {
      const x = i * pointWidth + pointWidth / 2;
      const y = centerY + peaks[i] * maxAmplitude;
      path += ` L ${x} ${y}`;
    }
    path += ' Z';
  } else {
    path += ` L ${width} ${height} L 0 ${height} Z`;
  }

  return path;
}

// Render waveform to canvas
export function renderWaveformToCanvas(
  ctx: CanvasRenderingContext2D,
  peaks: number[],
  x: number,
  y: number,
  width: number,
  height: number,
  options: {
    color?: string;
    backgroundColor?: string;
    mirror?: boolean;
    barWidth?: number;
    barGap?: number;
    style?: 'bars' | 'line' | 'filled';
  } = {}
): void {
  const {
    color = '#8b5cf6',
    backgroundColor = 'transparent',
    mirror = true,
    barWidth = 2,
    barGap = 1,
    style = 'bars',
  } = options;

  if (peaks.length === 0) return;

  ctx.save();
  ctx.translate(x, y);

  // Background
  if (backgroundColor !== 'transparent') {
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, width, height);
  }

  const centerY = height / 2;
  const maxAmplitude = mirror ? centerY : height;

  ctx.fillStyle = color;

  if (style === 'bars') {
    const totalBarWidth = barWidth + barGap;
    const barsCount = Math.floor(width / totalBarWidth);
    const samplesPerBar = Math.floor(peaks.length / barsCount);

    for (let i = 0; i < barsCount; i++) {
      // Get average peak for this bar
      const startSample = i * samplesPerBar;
      const endSample = Math.min(startSample + samplesPerBar, peaks.length);
      let sum = 0;
      for (let j = startSample; j < endSample; j++) {
        sum += peaks[j];
      }
      const avgPeak = sum / (endSample - startSample);

      const barHeight = avgPeak * maxAmplitude;
      const barX = i * totalBarWidth;

      if (mirror) {
        ctx.fillRect(barX, centerY - barHeight, barWidth, barHeight * 2);
      } else {
        ctx.fillRect(barX, height - barHeight, barWidth, barHeight);
      }
    }
  } else if (style === 'line' || style === 'filled') {
    const pointWidth = width / peaks.length;

    ctx.beginPath();
    ctx.moveTo(0, centerY);

    for (let i = 0; i < peaks.length; i++) {
      const px = i * pointWidth + pointWidth / 2;
      const py = centerY - peaks[i] * maxAmplitude;
      ctx.lineTo(px, py);
    }

    if (style === 'filled') {
      if (mirror) {
        for (let i = peaks.length - 1; i >= 0; i--) {
          const px = i * pointWidth + pointWidth / 2;
          const py = centerY + peaks[i] * maxAmplitude;
          ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();

      if (mirror) {
        ctx.beginPath();
        ctx.moveTo(0, centerY);
        for (let i = 0; i < peaks.length; i++) {
          const px = i * pointWidth + pointWidth / 2;
          const py = centerY + peaks[i] * maxAmplitude;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

// Cache for waveform data
const waveformCache = new Map<string, WaveformData>();

export async function getWaveformData(
  url: string,
  isVideo: boolean = false
): Promise<WaveformData> {
  // Use original URL as cache key
  const cacheKey = url;

  if (waveformCache.has(cacheKey)) {
    return waveformCache.get(cacheKey)!;
  }

  // Fetch as blob URL for CSP compliance
  const blobUrl = await fetchMediaAsBlob(url);

  const data = isVideo
    ? await analyzeVideoAudioWaveform(blobUrl)
    : await analyzeAudioWaveform(blobUrl);

  waveformCache.set(cacheKey, data);
  return data;
}

export function clearWaveformCache(): void {
  waveformCache.clear();
}
