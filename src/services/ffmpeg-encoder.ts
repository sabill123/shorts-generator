/**
 * Client-side video encoding using Canvas API and MediaRecorder
 * For full FFmpeg support, we'd use @ffmpeg/ffmpeg WebAssembly
 * This implementation uses native browser APIs for broader compatibility
 */

import type { ExportSettings, Project, Clip, VideoClipData, AudioClipData } from '../types';

// Export progress callback
type ProgressCallback = (progress: number, stage: string) => void;

// Export result
interface ExportResult {
  blob: Blob;
  url: string;
  duration: number;
  size: number;
}

// Canvas-based encoder using MediaRecorder
export class CanvasEncoder {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private isRecording = false;
  private onProgressCallback: ProgressCallback;

  constructor(width: number, height: number, onProgress: ProgressCallback) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d')!;
    this.onProgressCallback = onProgress;
  }

  // Report progress
  private reportProgress(progress: number, message: string) {
    this.onProgressCallback(progress, message);
  }

  // Start recording
  async startRecording(settings: ExportSettings): Promise<void> {
    const stream = this.canvas.captureStream(settings.fps);

    // Configure MediaRecorder
    const mimeType = this.getMimeType(settings.format);
    const options: MediaRecorderOptions = {
      mimeType,
      videoBitsPerSecond: this.getBitrate(settings),
    };

    this.mediaRecorder = new MediaRecorder(stream, options);
    this.chunks = [];

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        this.chunks.push(e.data);
      }
    };

    this.mediaRecorder.start(100); // Collect data every 100ms
    this.isRecording = true;
    this.reportProgress(0, 'Recording started');
  }

  // Stop recording and get result
  async stopRecording(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        reject(new Error('No recording in progress'));
        return;
      }

      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: this.chunks[0]?.type || 'video/webm' });
        this.isRecording = false;
        this.reportProgress(100, 'Recording complete');
        resolve(blob);
      };

      this.mediaRecorder.onerror = (e) => {
        reject(e);
      };

      this.mediaRecorder.stop();
    });
  }

  // Get canvas context for rendering
  getContext(): CanvasRenderingContext2D {
    return this.ctx;
  }

  // Get canvas element
  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  // Check if recording
  isActive(): boolean {
    return this.isRecording;
  }

  // Get appropriate MIME type
  private getMimeType(format: string): string {
    const mimeTypes: Record<string, string> = {
      webm: 'video/webm;codecs=vp9',
      mp4: 'video/webm;codecs=h264', // Most browsers support h264 in webm container
      mov: 'video/webm',
    };

    // Check browser support
    const preferred = mimeTypes[format] || 'video/webm';
    if (MediaRecorder.isTypeSupported(preferred)) {
      return preferred;
    }

    // Fallback options
    const fallbacks = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ];

    for (const type of fallbacks) {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    }

    return 'video/webm';
  }

  // Get bitrate based on settings
  private getBitrate(settings: ExportSettings): number {
    const qualityMultipliers: Record<string, number> = {
      low: 0.5,
      medium: 1,
      high: 2,
      ultra: 4,
    };

    const baseBitrate = settings.videoBitrate || 8000000; // 8 Mbps default
    return baseBitrate * (qualityMultipliers[settings.quality] || 1);
  }

  // Cleanup
  destroy(): void {
    if (this.mediaRecorder && this.isRecording) {
      this.mediaRecorder.stop();
    }
    this.canvas.remove();
  }
}

// Main export function
export async function exportVideo(
  project: Project,
  settings: ExportSettings,
  renderFrame: (ctx: CanvasRenderingContext2D, time: number) => Promise<void>,
  onProgress: ProgressCallback
): Promise<ExportResult> {
  const { width, height } = getResolutionDimensions(settings.resolution, project.aspectRatio);
  const encoder = new CanvasEncoder(width, height, onProgress);

  try {
    onProgress(0, 'Initializing...');

    // Calculate total frames
    const duration = getProjectDuration(project);
    const totalFrames = Math.ceil(duration * settings.fps);
    const frameTime = 1 / settings.fps;

    // Start recording
    await encoder.startRecording(settings);
    onProgress(5, 'Recording started...');

    // Render each frame
    for (let frame = 0; frame < totalFrames; frame++) {
      const time = frame * frameTime;
      const ctx = encoder.getContext();

      // Clear canvas
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      // Render frame
      await renderFrame(ctx, time);

      // Update progress
      const progress = 5 + (frame / totalFrames) * 85;
      onProgress(progress, `Rendering frame ${frame + 1}/${totalFrames}`);

      // Small delay to allow MediaRecorder to capture
      await new Promise(resolve => setTimeout(resolve, 1000 / settings.fps));
    }

    onProgress(90, 'Finalizing video...');

    // Stop recording and get blob
    const blob = await encoder.stopRecording();

    onProgress(95, 'Processing audio...');

    // Mix in audio (if any)
    const finalBlob = await mixAudio(blob, project, settings);

    onProgress(100, 'Export complete!');

    const url = URL.createObjectURL(finalBlob);

    return {
      blob: finalBlob,
      url,
      duration,
      size: finalBlob.size,
    };
  } finally {
    encoder.destroy();
  }
}

// Real-time export using requestAnimationFrame
export async function exportVideoRealtime(
  project: Project,
  settings: ExportSettings,
  renderFrame: (ctx: CanvasRenderingContext2D, time: number) => Promise<void>,
  onProgress: ProgressCallback
): Promise<ExportResult> {
  const { width, height } = getResolutionDimensions(settings.resolution, project.aspectRatio);
  const encoder = new CanvasEncoder(width, height, onProgress);

  return new Promise(async (resolve, reject) => {
    try {
      onProgress(0, 'Initializing...');

      const duration = getProjectDuration(project);
      const ctx = encoder.getContext();

      await encoder.startRecording(settings);
      onProgress(5, 'Recording...');

      let startTime: number | null = null;
      let currentTime = 0;

      const animate = async (timestamp: number) => {
        if (startTime === null) startTime = timestamp;

        const elapsed = (timestamp - startTime) / 1000;
        currentTime = elapsed;

        if (currentTime >= duration) {
          // Done
          onProgress(90, 'Finalizing...');
          const blob = await encoder.stopRecording();
          const finalBlob = await mixAudio(blob, project, settings);

          onProgress(100, 'Complete!');

          resolve({
            blob: finalBlob,
            url: URL.createObjectURL(finalBlob),
            duration,
            size: finalBlob.size,
          });

          encoder.destroy();
          return;
        }

        // Clear and render
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);
        await renderFrame(ctx, currentTime);

        // Update progress
        const progress = 5 + (currentTime / duration) * 85;
        onProgress(progress, `Exporting... ${Math.round(currentTime)}s / ${Math.round(duration)}s`);

        requestAnimationFrame(animate);
      };

      requestAnimationFrame(animate);
    } catch (error) {
      encoder.destroy();
      reject(error);
    }
  });
}

// Mix audio from project into video blob
async function mixAudio(
  videoBlob: Blob,
  project: Project,
  _settings: ExportSettings
): Promise<Blob> {
  // Get all audio clips
  const audioClips: { clip: Clip; data: AudioClipData }[] = [];

  project.tracks.forEach(track => {
    track.clips.forEach(clip => {
      if (clip.type === 'audio' && clip.data.type === 'audio') {
        audioClips.push({ clip, data: clip.data as AudioClipData });
      }
      // Also get audio from video clips
      if (clip.type === 'video' && clip.data.type === 'video') {
        const videoData = clip.data as VideoClipData;
        if (videoData.volume > 0) {
          // Video has audio - would need to extract
        }
      }
    });
  });

  // If no audio, return original blob
  if (audioClips.length === 0) {
    return videoBlob;
  }

  // For proper audio mixing, we'd need to:
  // 1. Decode all audio sources
  // 2. Mix them together with proper timing/volume
  // 3. Encode mixed audio
  // 4. Mux with video

  // This is complex without FFmpeg. For now, return video blob
  // In production, this would be handled server-side or with FFmpeg.wasm
  console.warn('Audio mixing not implemented in browser. Audio tracks will be silent.');
  return videoBlob;
}

// Get resolution dimensions
function getResolutionDimensions(
  resolution: string,
  aspectRatio: string
): { width: number; height: number } {
  const resolutionMap: Record<string, { base: number }> = {
    '720p': { base: 720 },
    '1080p': { base: 1080 },
    '4K': { base: 2160 },
  };

  const aspectMap: Record<string, { w: number; h: number }> = {
    '16:9': { w: 16, h: 9 },
    '9:16': { w: 9, h: 16 },
    '1:1': { w: 1, h: 1 },
    '4:5': { w: 4, h: 5 },
  };

  const res = resolutionMap[resolution] || resolutionMap['1080p'];
  const aspect = aspectMap[aspectRatio] || aspectMap['9:16'];

  // Calculate dimensions based on the larger dimension
  if (aspect.w > aspect.h) {
    const width = Math.round(res.base * (aspect.w / aspect.h));
    return { width, height: res.base };
  } else {
    const height = Math.round(res.base * (aspect.h / aspect.w));
    return { width: res.base, height };
  }
}

// Calculate project duration
function getProjectDuration(project: Project): number {
  let maxTime = 0;
  project.tracks.forEach(track => {
    track.clips.forEach(clip => {
      const endTime = clip.startTime + clip.duration;
      if (endTime > maxTime) maxTime = endTime;
    });
  });
  return maxTime || 1;
}

// Download exported video
export function downloadVideo(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Check browser encoding support
export function getEncodingCapabilities(): {
  supported: boolean;
  codecs: string[];
  maxResolution: string;
} {
  const codecs: string[] = [];

  const testTypes = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm;codecs=h264',
    'video/mp4',
  ];

  testTypes.forEach(type => {
    if (MediaRecorder.isTypeSupported(type)) {
      codecs.push(type);
    }
  });

  return {
    supported: codecs.length > 0,
    codecs,
    maxResolution: '4K', // Browser dependent, but most support 4K
  };
}
