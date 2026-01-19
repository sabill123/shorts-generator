/**
 * API Service for backend communication
 */

import axios, { AxiosInstance, AxiosError } from 'axios';

// 프록시를 통한 API 호출 (vite.config.js에서 /api -> localhost:9001로 프록시)
const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
const BACKEND_HOST = import.meta.env.VITE_BACKEND_HOST || '';

/**
 * Convert relative media URL to full backend URL
 * Handles URLs like /api/images/..., /api/audio/..., /files/..., etc.
 */
export function getMediaUrl(url: string | undefined): string {
  if (!url) return '';

  // Already a full URL
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }

  // Relative URL starting with /
  if (url.startsWith('/')) {
    return `${BACKEND_HOST}${url}`;
  }

  // Other relative paths
  return `${BACKEND_HOST}/${url}`;
}

// Cache for blob URLs to avoid re-fetching
const blobUrlCache = new Map<string, string>();

/**
 * Fetch media from backend and convert to blob URL for CSP compliance
 * This is needed because VSCode extension CSP blocks external URLs
 */
export async function fetchMediaAsBlob(url: string): Promise<string> {
  if (!url) return '';

  // Already a blob or data URL
  if (url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }

  // Get full URL
  const fullUrl = getMediaUrl(url);

  // Check cache
  if (blobUrlCache.has(fullUrl)) {
    return blobUrlCache.get(fullUrl)!;
  }

  try {
    const response = await fetch(fullUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch media: ${response.status}`);
    }

    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);

    // Cache the blob URL
    blobUrlCache.set(fullUrl, blobUrl);

    return blobUrl;
  } catch (error) {
    console.error('Failed to fetch media as blob:', error);
    return fullUrl; // Fallback to direct URL
  }
}

/**
 * Revoke a blob URL and remove from cache
 */
export function revokeBlobUrl(url: string): void {
  if (url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
    // Remove from cache by value
    for (const [key, value] of blobUrlCache.entries()) {
      if (value === url) {
        blobUrlCache.delete(key);
        break;
      }
    }
  }
}

/**
 * Clear all cached blob URLs
 */
export function clearBlobUrlCache(): void {
  for (const blobUrl of blobUrlCache.values()) {
    URL.revokeObjectURL(blobUrl);
  }
  blobUrlCache.clear();
}

// Create axios instance with default config
const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 300000, // 5 minutes for long operations
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor
apiClient.interceptors.request.use(
  (config) => {
    console.log(`[API] ${config.method?.toUpperCase()} ${config.url}`);
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor
apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    console.error('[API Error]', error.response?.data || error.message);
    return Promise.reject(error);
  }
);

// ============ Types ============

export interface TranscriptionWord {
  text: string;
  start: number;
  end: number;
  confidence?: number;
}

export interface TranscriptionSegment {
  id: number;
  start: number;
  end: number;
  text: string;
  words: TranscriptionWord[];
}

export interface TranscriptionResponse {
  id: string;
  text: string;
  language: string;
  duration: number;
  segments: TranscriptionSegment[];
  words: TranscriptionWord[];
}

export interface TTSResponse {
  audio_url: string;
  duration: number;
}

export interface ImageGenerationResponse {
  image_url: string;
  width: number;
  height: number;
}

export interface VideoGenerationResponse {
  video_url: string;
  duration: number;
  width: number;
  height: number;
}


export interface ScriptResponse {
  title: string;
  hook: string;
  script: string;
  scenes: Array<{
    duration: number;
    narration: string;
    visual_suggestion: string;
  }>;
  hashtags: string[];
  estimated_duration: number;
}

export interface ExportResponse {
  task_id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  progress: number;
  output_url?: string;
  error?: string;
}

// ============ Shorts Types ============

export interface ProductionPlanScene {
  scene_number: number;
  scene_type: 'hook' | 'content' | 'cta' | 'opening' | 'closing';
  duration: number;
  actual_duration?: number; // Actual duration after TTS generation
  timing: { start: number; end: number };
  visual: {
    type: 'image';
    prompt: string;
    style: string;
    camera_movement?: string;
    color_grade?: string;
  };
  narration: {
    text: string;
    emotion?: string;
    pace?: string;
  };
  subtitle: {
    text: string;
    style_preset?: string;
    animation?: string;
    position?: string;
    emphasis_words?: string[];
  };
  // Multiple subtitles per scene (generated by BE)
  subtitles?: Array<{
    type?: string;
    text?: string;
    start_time?: number;
    duration?: number;
    start_offset?: number;
    animation?: string;
    words?: Array<{ text: string; startTime: number; endTime: number }>;
    style?: Record<string, unknown>;
  }>;
  effects: {
    transition_in?: string;
    transition_out?: string;
    overlay?: string | null;
    ken_burns?: {
      enabled: boolean;
      direction: string;
      intensity: number;
    };
  };
  audio: {
    bgm_moment?: string;
    sfx?: string[];
    narration_volume?: number;
    bgm_volume?: number;
  };
}

export interface ProductionPlan {
  metadata: {
    title: string;
    topic: string;
    total_duration: number;
    aspect_ratio: string;
    style: string;
    target_audience?: string;
    key_message?: string;
  };
  hook_strategy: {
    opening_hook: string;
    hook_type: string;
    retention_hooks: string[];
    cta: string;
  };
  story_arc: {
    synopsis: string;
    structure: string;
    emotional_journey: string[];
  };
  scenes: ProductionPlanScene[];
  audio_design: {
    bgm: {
      mood: string;
      tempo: string;
      genre: string;
      key_moments?: Array<{ time: number; intensity: string; description: string }>;
    };
    narration: {
      voice_character: string;
      pacing: string;
      emphasis_moments?: string[];
    };
    sfx_palette: string[];
  };
  subtitle_design: {
    global_style: {
      preset: string;
      font_family: string;
      base_font_size: number;
      color: string;
      outline_color: string;
      outline_width: number;
      shadow?: boolean;
    };
    animation_pattern: string;
    highlight_color: string;
    position_strategy: string;
  };
  visual_consistency: {
    color_palette: string[];
    overall_mood: string;
    lighting_style: string;
    recurring_motifs: string[];
  };
  hashtags: string[];
  reference?: {
    source: string;
    url: string;
    found: boolean;
  };
}

// Legacy type alias for backwards compatibility
export type ShortsPlan = ProductionPlan;
export type ShortsPlanScene = ProductionPlanScene;

export interface ShortsVisualResource {
  type: 'image' | 'video';
  url: string | null;
  duration: number;
  scene_number: number;
  prompt: string;
  error?: string;
}

export interface ShortsNarrationResource {
  path: string | null;
  url?: string;
  duration: number;
  scene_number: number;
  text: string;
  error?: string;
}

export interface ShortsSubtitleResource {
  scene_number: number;
  text: string;
  start_time: number;
  end_time: number;
  duration: number;
}

export interface ShortsTimelineClip {
  type: 'video' | 'image' | 'audio' | 'subtitle';
  track: 'video' | 'audio' | 'subtitle';
  startTime: number;
  duration: number;
  src?: string;
  text?: string;
  name?: string;
  scene?: number; // Scene number for media library naming
  volume?: number; // Audio volume (0-1)
  style?: {
    preset: string;
    animation: string;
    position: string;
  };
}

export interface ShortsGenerationResult {
  success: boolean;
  job_id: string;
  status: string;
  plan: {
    title: string;
    topic: string;
    synopsis: string;
    total_duration: number;
    aspect_ratio: string;
    hashtags: string[];
  };
  resources: {
    visuals: ShortsVisualResource[];
    narrations: ShortsNarrationResource[];
    subtitles: ShortsSubtitleResource[];
  };
  timeline_data: {
    total_duration: number;
    clips: ShortsTimelineClip[];
    tracks: string[];
  };
  errors?: string[];
}

export interface ShortsStreamEvent {
  type: 'planning' | 'plan_complete' | 'start' | 'progress' | 'image_complete' | 'visual_complete' | 'narration_complete' | 'complete' | 'error';
  message?: string;
  plan?: ProductionPlan;
  plan_title?: string;
  plan_summary?: string;
  job_id?: string;
  total_scenes?: number;
  step?: string;
  scene?: number;
  total?: number;
  visual?: ShortsVisualResource;
  narration?: ShortsNarrationResource;
  resources?: {
    visuals: ShortsVisualResource[];
    narrations: ShortsNarrationResource[];
    subtitles: ShortsSubtitleResource[];
  };
  timeline_data?: {
    total_duration: number;
    clips: ShortsTimelineClip[];
    tracks: string[];
    plan?: ProductionPlan;
    metadata?: {
      title: string;
      aspect_ratio: string;
      hashtags: string[];
    };
  };
  error?: string;
}

// ============ API Functions ============

/**
 * Transcription API - Generate subtitles from audio/video
 */
export const transcriptionApi = {
  /**
   * Transcribe audio/video file using Whisper (synchronous)
   * Uses the sync endpoint for immediate results
   */
  async transcribe(
    file: File,
    options: {
      language?: string;
      model?: 'tiny' | 'base' | 'small' | 'medium' | 'large';
      word_timestamps?: boolean;
    } = {}
  ): Promise<TranscriptionResponse> {
    const formData = new FormData();
    formData.append('file', file);
    if (options.language) formData.append('language', options.language);
    if (options.model) formData.append('model', options.model);
    formData.append('word_timestamps', String(options.word_timestamps ?? true));

    // Use sync endpoint for immediate results
    const response = await apiClient.post('/transcription/transcribe/sync', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 300000, // 5 minutes timeout for longer videos
    });
    return response.data;
  },

  /**
   * Transcribe from URL
   */
  async transcribeUrl(
    url: string,
    options: {
      language?: string;
      model?: 'tiny' | 'base' | 'small' | 'medium' | 'large';
    } = {}
  ): Promise<TranscriptionResponse> {
    const response = await apiClient.post('/transcription/transcribe-url', {
      url,
      ...options,
    });
    return response.data;
  },
};

/**
 * TTS API - Text-to-Speech
 * 백엔드: /api/tts/generate (provider로 구분)
 */
export const ttsApi = {
  /**
   * Generate speech from text using OpenAI TTS
   */
  async generateOpenAI(
    text: string,
    options: {
      voice?: 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer';
      model?: 'tts-1' | 'tts-1-hd';
      speed?: number;
    } = {}
  ): Promise<TTSResponse> {
    const response = await apiClient.post('/tts/generate', {
      text,
      voice: options.voice || 'alloy',
      model: options.model || 'tts-1',
      speed: options.speed || 1.0,
      provider: 'openai',
    });
    return { audio_url: response.data.url, duration: response.data.duration };
  },

  /**
   * Generate speech from text using ElevenLabs
   */
  async generateElevenLabs(
    text: string,
    options: {
      voice_id?: string;
      model_id?: string;
      stability?: number;
      similarity_boost?: number;
    } = {}
  ): Promise<TTSResponse> {
    const response = await apiClient.post('/tts/generate', {
      text,
      voice: options.voice_id || 'Rachel',
      provider: 'elevenlabs',
    });
    return { audio_url: response.data.url, duration: response.data.duration };
  },

  /**
   * Get available voices
   */
  async getVoices(): Promise<{
    openai: string[];
    elevenlabs: Array<{ voice_id: string; name: string }>;
  }> {
    const response = await apiClient.get('/tts/voices');
    // 백엔드 응답 형식 변환
    const voices = response.data as Array<{ id: string; name: string; provider: string }>;
    return {
      openai: voices.filter(v => v.provider === 'openai').map(v => v.id),
      elevenlabs: voices.filter(v => v.provider === 'elevenlabs').map(v => ({ voice_id: v.id, name: v.name })),
    };
  },
};

/**
 * Image Generation API
 * 백엔드: /api/image/generate (Gemini 3 Pro Image via Letsur Gateway)
 */
export const imageApi = {
  /**
   * Generate image using Gemini (default) - 기존 Flux 대체
   */
  async generateFlux(
    prompt: string,
    options: {
      negative_prompt?: string;
      width?: number;
      height?: number;
      num_inference_steps?: number;
      guidance_scale?: number;
      seed?: number;
    } = {}
  ): Promise<ImageGenerationResponse> {
    // 백엔드의 /image/generate 엔드포인트 사용 (Gemini)
    const response = await apiClient.post('/image/generate', {
      prompt,
      provider: 'gemini',
      width: options.width || 1080,
      height: options.height || 1920,
      negative_prompt: options.negative_prompt,
      seed: options.seed,
    });
    // 백엔드가 비동기 작업으로 처리하므로 상태 폴링 필요
    const jobId = response.data.id;
    return await this.waitForCompletion(jobId);
  },

  /**
   * Generate image using Gemini (direct call)
   */
  async generateGemini(
    prompt: string,
    options: {
      width?: number;
      height?: number;
      negative_prompt?: string;
    } = {}
  ): Promise<ImageGenerationResponse> {
    const response = await apiClient.post('/image/generate', {
      prompt,
      provider: 'gemini',
      width: options.width || 1080,
      height: options.height || 1920,
      negative_prompt: options.negative_prompt,
    });
    const jobId = response.data.id;
    return await this.waitForCompletion(jobId);
  },

  /**
   * Generate image using Imagen 4 (Google) - legacy
   */
  async generateImagen(
    prompt: string,
    options: {
      aspect_ratio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
      negative_prompt?: string;
    } = {}
  ): Promise<ImageGenerationResponse> {
    const width = options.aspect_ratio === '16:9' ? 1920 : options.aspect_ratio === '1:1' ? 1080 : 1080;
    const height = options.aspect_ratio === '16:9' ? 1080 : options.aspect_ratio === '1:1' ? 1080 : 1920;
    const response = await apiClient.post('/image/generate', {
      prompt,
      provider: 'gemini',
      width,
      height,
      negative_prompt: options.negative_prompt,
    });
    const jobId = response.data.id;
    return await this.waitForCompletion(jobId);
  },

  /**
   * Wait for image generation to complete
   */
  async waitForCompletion(jobId: string, maxWait = 120000): Promise<ImageGenerationResponse> {
    const startTime = Date.now();
    while (Date.now() - startTime < maxWait) {
      const statusResponse = await apiClient.get(`/image/status/${jobId}`);
      const status = statusResponse.data;

      if (status.status === 'completed') {
        return {
          image_url: status.images[0],
          width: 1080,
          height: 1920,
        };
      } else if (status.status === 'failed') {
        throw new Error(status.error || 'Image generation failed');
      }

      // 1초 대기 후 재시도
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    throw new Error('Image generation timeout');
  },

  /**
   * Upscale image
   */
  async upscale(
    imageUrl: string,
    options: {
      prompt?: string;
    } = {}
  ): Promise<ImageGenerationResponse> {
    const response = await apiClient.post('/image/upscale', {
      image_url: imageUrl,
      prompt: options.prompt || '',
    });
    return {
      image_url: response.data.image_url,
      width: 0,
      height: 0,
    };
  },

  /**
   * Get available models
   */
  async getModels(): Promise<any> {
    const response = await apiClient.get('/image/models');
    return response.data;
  },
};

/**
 * Video Generation API
 * 백엔드: /api/video/generate (fal.ai WAN 2.5, Kling, Veo 3 등)
 */
export const videoApi = {
  /**
   * Generate video using WAN 2.5 (fal.ai) - 기본 모델
   */
  async generateWan(
    prompt: string,
    options: {
      image_url?: string;
      duration?: number;
      negative_prompt?: string;
      seed?: number;
      aspect_ratio?: '9:16' | '16:9' | '1:1';
    } = {}
  ): Promise<VideoGenerationResponse> {
    const response = await apiClient.post('/video/generate', {
      prompt,
      provider: 'fal',
      model: 'wan-2.5',  // WAN 2.5가 기본
      duration: options.duration || 5,
      aspect_ratio: options.aspect_ratio || '9:16',
      negative_prompt: options.negative_prompt,
      seed: options.seed,
      image_url: options.image_url,
    });
    const jobId = response.data.id;
    return await this.waitForCompletion(jobId);
  },

  /**
   * Generate video using Veo 3 (fal.ai)
   */
  async generateVeo(
    prompt: string,
    options: {
      duration?: 5 | 10;
      aspect_ratio?: '16:9' | '9:16' | '1:1';
    } = {}
  ): Promise<VideoGenerationResponse> {
    const response = await apiClient.post('/video/generate', {
      prompt,
      provider: 'fal',
      model: 'veo-3',
      duration: options.duration || 5,
      aspect_ratio: options.aspect_ratio || '9:16',
    });
    const jobId = response.data.id;
    return await this.waitForCompletion(jobId);
  },

  /**
   * Generate video using Runway Gen-4
   */
  async generateRunway(
    prompt: string,
    options: {
      image_url?: string;
      duration?: number;
      motion_amount?: number;
    } = {}
  ): Promise<VideoGenerationResponse> {
    const response = await apiClient.post('/video/generate', {
      prompt,
      provider: 'runway',
      model: 'runway-gen4',
      duration: options.duration || 4,
      image_url: options.image_url,
    });
    const jobId = response.data.id;
    return await this.waitForCompletion(jobId);
  },

  /**
   * Generate video using Kling 2.5 (high quality)
   */
  async generateKling(
    prompt: string,
    options: {
      duration?: number;
      aspect_ratio?: '9:16' | '16:9' | '1:1';
      image_url?: string;
    } = {}
  ): Promise<VideoGenerationResponse> {
    const response = await apiClient.post('/video/generate', {
      prompt,
      provider: 'fal',
      model: 'kling-2.5',
      duration: options.duration || 5,
      aspect_ratio: options.aspect_ratio || '9:16',
      image_url: options.image_url,
    });
    const jobId = response.data.id;
    return await this.waitForCompletion(jobId);
  },

  /**
   * Wait for video generation to complete
   */
  async waitForCompletion(jobId: string, maxWait = 300000): Promise<VideoGenerationResponse> {
    const startTime = Date.now();
    while (Date.now() - startTime < maxWait) {
      const statusResponse = await apiClient.get(`/video/status/${jobId}`);
      const status = statusResponse.data;

      if (status.status === 'completed') {
        return {
          video_url: status.video_url,
          duration: 5,
          width: 1080,
          height: 1920,
        };
      } else if (status.status === 'failed') {
        throw new Error(status.error || 'Video generation failed');
      }

      // 2초 대기 후 재시도 (비디오는 더 오래 걸림)
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    throw new Error('Video generation timeout');
  },

  /**
   * Image to video conversion
   */
  async imageToVideo(
    imageUrl: string,
    options: {
      prompt?: string;
      duration?: number;
    } = {}
  ): Promise<VideoGenerationResponse> {
    const response = await apiClient.post('/video/generate', {
      prompt: options.prompt || 'subtle movement and animation',
      provider: 'fal',
      model: 'wan-2.5',
      duration: options.duration || 5,
      image_url: imageUrl,
    });
    const jobId = response.data.id;
    return await this.waitForCompletion(jobId);
  },

  /**
   * Get available models
   */
  async getModels(): Promise<any> {
    const response = await apiClient.get('/video/models');
    return response.data;
  },
};


/**
 * Video Processing API
 */
export const processingApi = {
  /**
   * Cut video segment
   */
  async cut(
    file: File,
    startTime: number,
    endTime: number
  ): Promise<{ output_url: string }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('start_time', String(startTime));
    formData.append('end_time', String(endTime));

    const response = await apiClient.post('/processing/cut', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  /**
   * Concatenate multiple videos
   */
  async concat(files: File[]): Promise<{ output_url: string }> {
    const formData = new FormData();
    files.forEach((file) => {
      formData.append(`files`, file);
    });

    const response = await apiClient.post('/processing/concat', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  /**
   * Resize video
   */
  async resize(
    file: File,
    options: {
      width?: number;
      height?: number;
      aspect_ratio?: '16:9' | '9:16' | '1:1' | '4:5';
    }
  ): Promise<{ output_url: string }> {
    const formData = new FormData();
    formData.append('file', file);
    if (options.width) formData.append('width', String(options.width));
    if (options.height) formData.append('height', String(options.height));
    if (options.aspect_ratio) formData.append('aspect_ratio', options.aspect_ratio);

    const response = await apiClient.post('/processing/resize', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  /**
   * Add audio to video
   */
  async addAudio(
    videoFile: File,
    audioFile: File,
    options: {
      volume?: number;
      mix?: boolean;
    } = {}
  ): Promise<{ output_url: string }> {
    const formData = new FormData();
    formData.append('video', videoFile);
    formData.append('audio', audioFile);
    if (options.volume) formData.append('volume', String(options.volume));
    formData.append('mix', String(options.mix ?? true));

    const response = await apiClient.post('/processing/add-audio', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  /**
   * Burn subtitles into video
   */
  async burnSubtitles(
    videoFile: File,
    subtitles: Array<{
      text: string;
      start: number;
      end: number;
      style?: {
        fontFamily?: string;
        fontSize?: number;
        color?: string;
        position?: 'top' | 'center' | 'bottom';
      };
    }>
  ): Promise<{ output_url: string }> {
    const formData = new FormData();
    formData.append('video', videoFile);
    formData.append('subtitles', JSON.stringify(subtitles));

    const response = await apiClient.post('/processing/burn-subtitles', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },
};

/**
 * LLM API - Script generation, subtitle correction, etc.
 */
export const llmApi = {
  /**
   * Generate video script from topic
   */
  async generateScript(
    topic: string,
    options: {
      duration?: number;
      style?: 'engaging' | 'educational' | 'storytelling' | 'humorous';
      language?: string;
    } = {}
  ): Promise<ScriptResponse> {
    const response = await apiClient.post('/llm/generate-script', {
      topic,
      duration: options.duration || 60,
      style: options.style || 'engaging',
      language: options.language || 'ko',
    });
    return response.data;
  },

  /**
   * Correct and improve subtitles
   */
  async correctSubtitles(
    text: string,
    context?: string
  ): Promise<{ corrected_text: string }> {
    const response = await apiClient.post('/llm/correct-subtitles', {
      text,
      context,
    });
    return response.data;
  },

  /**
   * Generate optimized image prompt
   */
  async generateImagePrompt(
    description: string,
    style?: string
  ): Promise<{ prompt: string }> {
    const response = await apiClient.post('/llm/generate-image-prompt', {
      description,
      style: style || 'cinematic',
    });
    return response.data;
  },

  /**
   * Analyze video content for highlights
   */
  async analyzeContent(transcript: string): Promise<{
    summary: string;
    highlights: Array<{ timestamp: string; reason: string }>;
    topics: Array<{ name: string; start: string; end: string }>;
    suggested_clips: Array<{ start: string; end: string; title: string }>;
  }> {
    const response = await apiClient.post('/llm/analyze-content', {
      transcript,
    });
    return response.data;
  },

  /**
   * Translate text
   */
  async translate(
    text: string,
    targetLanguage: string,
    preserveTiming?: boolean
  ): Promise<{ translated_text: string }> {
    const response = await apiClient.post('/llm/translate', {
      text,
      target_language: targetLanguage,
      preserve_timing: preserveTiming ?? true,
    });
    return response.data;
  },
};

/**
 * Media Upload API - Upload local files to server for export
 */
export interface MediaUploadResponse {
  id: string;
  filename: string;
  url: string;
  type: 'video' | 'audio' | 'image';
  size: number;
}

export const mediaApi = {
  /**
   * Upload a media file to the server
   * Returns a server URL that can be used for export
   */
  async upload(file: File): Promise<MediaUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);

    const response = await apiClient.post('/media/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      timeout: 300000, // 5 minute timeout for large files
    });
    return response.data;
  },

  /**
   * Upload a blob to the server (for blob URLs)
   */
  async uploadBlob(blob: Blob, filename: string): Promise<MediaUploadResponse> {
    const file = new File([blob], filename, { type: blob.type });
    return this.upload(file);
  },

  /**
   * Get media file URL
   */
  getUrl(filename: string): string {
    return `${API_BASE_URL}/media/file/${filename}`;
  },

  /**
   * Delete uploaded media
   */
  async delete(fileId: string): Promise<void> {
    await apiClient.delete(`/media/file/${fileId}`);
  },
};

/**
 * Export API
 */
export const exportApi = {
  /**
   * Start export job
   */
  async startExport(
    projectData: any,
    settings: {
      format?: 'mp4' | 'webm' | 'mov';
      resolution?: '720p' | '1080p' | '4K';
      fps?: number;
      quality?: 'low' | 'medium' | 'high' | 'ultra';
      include_subtitles?: boolean;
      burn_subtitles?: boolean;
    } = {},
    opening?: {
      enabled: boolean;
      duration: number;
      title: string;
      logoSrc?: string;
    },
    closing?: {
      enabled: boolean;
      duration: number;
      title: string;
      logoSrc?: string;
    }
  ): Promise<ExportResponse> {
    // Use opening/closing from projectData if not explicitly provided
    // Default to DISABLED if not configured (user must explicitly enable)
    const projectOpening = projectData.opening;
    const projectClosing = projectData.closing;

    const finalOpening = opening || (projectOpening ? {
      enabled: projectOpening.enabled ?? false,
      duration: projectOpening.duration ?? 3,
      title: projectOpening.title || projectData.name || '',
      logoSrc: projectOpening.logoSrc || '',  // Empty string if no logo set
    } : {
      enabled: false,  // Default to DISABLED
      duration: 3,
      title: projectData.name || '',
      logoSrc: '',
    });

    const finalClosing = closing || (projectClosing ? {
      enabled: projectClosing.enabled ?? false,
      duration: projectClosing.duration ?? 2,
      title: projectClosing.title || projectData.name || '',
      logoSrc: projectClosing.logoSrc || '',  // Empty string if no logo set
    } : {
      enabled: false,  // Default to DISABLED
      duration: 2,
      title: projectData.name || '',
      logoSrc: '',
    });

    const response = await apiClient.post('/export/start', {
      project: projectData,
      settings: {
        format: settings.format || 'mp4',
        resolution: settings.resolution || '1080p',
        fps: settings.fps || 30,
        quality: settings.quality || 'high',
        include_subtitles: settings.include_subtitles ?? true,
        burn_subtitles: settings.burn_subtitles ?? false,
      },
      // Opening/Closing 씬 설정 (Remotion 렌더링용)
      // Uses project settings if available, defaults to DISABLED
      opening: finalOpening,
      closing: finalClosing,
    });
    return response.data;
  },

  /**
   * Get export status
   */
  async getStatus(taskId: string): Promise<ExportResponse> {
    const response = await apiClient.get(`/export/status/${taskId}`);
    return response.data;
  },

  /**
   * Cancel export job
   */
  async cancel(taskId: string): Promise<void> {
    await apiClient.post(`/export/cancel/${taskId}`);
  },
};

/**
 * Shorts Generation API - AI-powered short-form video creation
 */
export const shortsApi = {
  /**
   * Create a shorts production plan from a topic
   */
  async createPlan(
    topic: string,
    options: {
      duration?: number;
      style?: 'educational' | 'engaging' | 'dramatic' | 'humorous';
      aspect_ratio?: '9:16' | '16:9' | '1:1';
      template?: 'doopedia' | 'blank' | null;
      skip_doopedia?: boolean; // Legacy - deprecated, use template instead
    } = {}
  ): Promise<{ success: boolean; plan: ShortsPlan }> {
    const response = await apiClient.post('/shorts/plan', {
      topic,
      duration: options.duration || 60,
      style: options.style || 'educational',
      aspect_ratio: options.aspect_ratio || '9:16',
      template: options.template || null,
      skip_doopedia: options.skip_doopedia, // Legacy support
    });
    return response.data;
  },

  /**
   * Execute a shorts production plan
   */
  async executePlan(
    plan: ShortsPlan,
    options: {
      generate_narration?: boolean;
      voice?: string;
    } = {}
  ): Promise<ShortsGenerationResult> {
    const response = await apiClient.post('/shorts/execute', {
      plan,
      generate_narration: options.generate_narration ?? true,
      voice: options.voice || 'nova',
    }, {
      timeout: 600000, // 10 minutes for full generation
    });
    return response.data;
  },

  /**
   * Generate shorts in one step (plan + execute)
   */
  async generate(
    topic: string,
    options: {
      duration?: number;
      style?: 'educational' | 'engaging' | 'dramatic' | 'humorous';
      aspect_ratio?: '9:16' | '16:9' | '1:1';
      template?: 'doopedia' | 'blank' | null;
      skip_doopedia?: boolean; // Legacy - deprecated, use template instead
      generate_narration?: boolean;
      voice?: string;
    } = {}
  ): Promise<ShortsGenerationResult> {
    const response = await apiClient.post('/shorts/generate', {
      topic,
      duration: options.duration || 60,
      style: options.style || 'educational',
      aspect_ratio: options.aspect_ratio || '9:16',
      template: options.template || null,
      skip_doopedia: options.skip_doopedia, // Legacy support
      generate_narration: options.generate_narration ?? true,
      voice: options.voice || 'nova',
    }, {
      timeout: 600000, // 10 minutes
    });
    return response.data;
  },

  /**
   * Generate shorts with streaming progress updates
   * Returns an async generator that yields progress events
   */
  async *generateStream(
    topic: string,
    options: {
      duration?: number;
      style?: 'educational' | 'engaging' | 'dramatic' | 'humorous';
      aspect_ratio?: '9:16' | '16:9' | '1:1';
      template?: 'doopedia' | 'blank' | null;
      skip_doopedia?: boolean; // Legacy - deprecated, use template instead
      generate_narration?: boolean;
      voice?: string;
    } = {}
  ): AsyncGenerator<ShortsStreamEvent> {
    const requestBody = {
      topic,
      duration: options.duration || 60,
      style: options.style || 'educational',
      aspect_ratio: options.aspect_ratio || '9:16',
      template: options.template || null,
      skip_doopedia: options.skip_doopedia, // Legacy support
      generate_narration: options.generate_narration ?? true,
      voice: options.voice || 'nova',
    };

    console.log('[API] 📡 Shorts Stream Request URL:', `${API_BASE_URL}/shorts/generate/stream`);
    console.log('[API] 📦 Request body:', JSON.stringify(requestBody, null, 2));

    const response = await fetch(`${API_BASE_URL}/shorts/generate/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    });

    console.log('[API] 📥 Response status:', response.status, response.statusText);
    console.log('[API] 📥 Response headers:', Object.fromEntries(response.headers.entries()));

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[API] ❌ HTTP Error response body:', errorText);
      throw new Error(`HTTP error! status: ${response.status}, body: ${errorText}`);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      console.error('[API] ❌ Response body is not readable');
      throw new Error('Response body is not readable');
    }

    console.log('[API] 📖 Starting to read stream...');
    const decoder = new TextDecoder();
    let buffer = '';
    let chunkCount = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        console.log('[API] ✅ Stream complete. Total chunks:', chunkCount);
        break;
      }

      chunkCount++;
      const chunk = decoder.decode(value, { stream: true });
      console.log('[API] 📦 Chunk #' + chunkCount + ' received, length:', chunk.length);

      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.trim()) {
          try {
            console.log('[API] 📄 Raw line:', line.substring(0, 200) + (line.length > 200 ? '...' : ''));
            const event: ShortsStreamEvent = JSON.parse(line);
            console.log('[API] ✅ Parsed event type:', event.type);
            yield event;
          } catch (e) {
            console.warn('[API] ⚠️ Failed to parse stream event:', line.substring(0, 100));
            console.warn('[API] ⚠️ Parse error:', e);
          }
        }
      }
    }
  },

  /**
   * Get job status
   */
  async getJobStatus(jobId: string): Promise<{
    job_id: string;
    status: string;
    progress: number;
    current_step: string;
    errors?: string[];
  }> {
    const response = await apiClient.get(`/shorts/status/${jobId}`);
    return response.data;
  },

  /**
   * Get available styles and options
   */
  async getStyles(): Promise<{
    styles: Array<{ id: string; name: string; description: string }>;
    voices: Array<{ id: string; name: string; description: string }>;
    aspect_ratios: Array<{ id: string; name: string; description: string }>;
  }> {
    const response = await apiClient.get('/shorts/styles');
    return response.data;
  },

  /**
   * List generated projects from output directory
   */
  async listProjects(): Promise<{ projects: import('../types').ProjectSummary[] }> {
    const response = await apiClient.get('/shorts/projects');
    return response.data;
  },

  /**
   * Get full project data
   */
  async getProject(jobId: string): Promise<any> {
    const response = await apiClient.get(`/shorts/project/${jobId}`);
    return response.data;
  },
};

// ============ Workspace Types ============

export interface ProjectSummary {
  job_id: string;
  title: string;
  topic: string;
  topic_category: string;
  created_at: string;
  duration: number;
  aspect_ratio: string;
  scene_count: number;
  has_audio: boolean;
  has_video: boolean;
  has_images: boolean;
  thumbnail_url?: string;
}

export interface ProjectListResponse {
  projects: ProjectSummary[];
  total: number;
}

export interface ProjectAsset {
  name: string;
  url: string;
  type: 'image' | 'audio' | 'video';
}

/**
 * Timeline clip from BE (Remotion-ready format)
 */
export interface TimelineClip {
  id: string;
  type: 'video' | 'image' | 'audio' | 'subtitle';
  trackId: string;
  startTime: number;
  duration: number;
  data: Record<string, unknown>;
  effects?: Record<string, unknown>;
}

/**
 * Timeline data from BE (Remotion-ready format)
 */
export interface TimelineData {
  total_duration: number;
  clips: TimelineClip[];
  tracks: string[];
  opening?: {
    enabled: boolean;
    duration: number;
    title: string;
  };
  closing?: {
    enabled: boolean;
    duration: number;
    title: string;
  };
  metadata?: {
    title: string;
    aspect_ratio: string;
    fps: number;
  };
}

export interface ProjectDetailResponse {
  job_id: string;
  plan: ProductionPlan;
  scenario?: any;
  assets: {
    images: ProjectAsset[];
    audio: ProjectAsset[];
    video: ProjectAsset[];
  };
  timeline_data?: TimelineData;
}

/**
 * Workspace API - Load and manage saved projects
 */
export const workspaceApi = {
  /**
   * List all saved projects
   */
  async listProjects(): Promise<ProjectListResponse> {
    const response = await apiClient.get('/workspace/projects');
    return response.data;
  },

  /**
   * Get full project data for loading into editor
   */
  async getProject(jobId: string): Promise<ProjectDetailResponse> {
    const response = await apiClient.get(`/workspace/projects/${jobId}`);
    return response.data;
  },

  /**
   * Delete a project
   */
  async deleteProject(jobId: string): Promise<void> {
    await apiClient.delete(`/workspace/projects/${jobId}`);
  },

  /**
   * Save/Update project data to S3/storage
   */
  async saveProject(jobId: string, project: any, timelineData?: any): Promise<{ status: string; job_id: string; storage: string }> {
    const response = await apiClient.put(`/workspace/projects/${jobId}`, {
      project,
      timeline_data: timelineData,
    });
    return response.data;
  },
};

// Default export
export default {
  transcription: transcriptionApi,
  tts: ttsApi,
  image: imageApi,
  video: videoApi,
  processing: processingApi,
  llm: llmApi,
  export: exportApi,
  shorts: shortsApi,
  workspace: workspaceApi,
};
