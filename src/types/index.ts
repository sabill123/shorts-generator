// Opening/Closing Scene Configuration
export interface OpeningClosingConfig {
  enabled: boolean;
  duration: number; // seconds
  title?: string;
  logoSrc?: string; // URL or path to logo image
}

// Project Template Types
export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  thumbnail?: string;
  category: 'encyclopedia' | 'education' | 'marketing' | 'custom';
  // Default project settings
  aspectRatio: AspectRatio;
  resolution: Resolution;
  fps: number;
  // Opening/Closing presets
  opening: OpeningClosingConfig;
  closing: OpeningClosingConfig;
  // Optional AI generation settings
  aiSettings?: {
    imageStyle?: string;
    narrationStyle?: string;
    bgmStyle?: string;
  };
}

// Built-in templates
export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'doopedia',
    name: '두산백과',
    description: '두피디아 스타일의 백과사전 쇼츠',
    category: 'encyclopedia',
    aspectRatio: '9:16',
    resolution: '1080p',
    fps: 30,
    opening: {
      enabled: true,
      duration: 3,
      title: '',
      logoSrc: '/doopedia_logo.png', // Will be converted to HTTP URL
    },
    closing: {
      enabled: true,
      duration: 2,
      title: '',
      logoSrc: '/doopedia_logo.png',
    },
    aiSettings: {
      imageStyle: 'educational',
      narrationStyle: 'informative',
      bgmStyle: 'calm',
    },
  },
  {
    id: 'blank',
    name: '빈 프로젝트',
    description: '설정 없이 시작하는 빈 프로젝트',
    category: 'custom',
    aspectRatio: '9:16',
    resolution: '1080p',
    fps: 30,
    opening: {
      enabled: false,
      duration: 3,
    },
    closing: {
      enabled: false,
      duration: 2,
    },
  },
];

// Template type for project
export type TemplateType = 'doopedia' | 'blank' | null;

// Project Types
export interface Project {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  aspectRatio: AspectRatio;
  resolution: Resolution;
  fps: number;
  duration: number;
  tracks: Track[];
  // Opening/Closing scene settings
  opening?: OpeningClosingConfig;
  closing?: OpeningClosingConfig;
  // Template used for this project (affects AI shorts generation behavior)
  template?: TemplateType;
}

export interface ProjectSummary {
  id: string;
  name: string;
  created_at: number; // Unix timestamp
  resolution: string;
  duration: number | string;
  thumbnail?: string;
}

export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:5';
export type Resolution = '720p' | '1080p' | '4K';

// Track Types
export interface Track {
  id: string;
  type: TrackType;
  name: string;
  clips: Clip[];
  muted?: boolean;
  locked?: boolean;
  visible?: boolean;
  // 비디오 트랙의 경우 오디오 분리 설정
  audioMuted?: boolean;        // 비디오의 내장 오디오 음소거
  audioExtracted?: boolean;    // 오디오가 별도 트랙으로 분리되었는지
  linkedAudioTrackId?: string; // 분리된 오디오 트랙 ID
  // 오디오 트랙의 경우 볼륨 설정
  volume?: number;             // 트랙 전체 볼륨 (0-1)
  solo?: boolean;              // 솔로 모드 (이 트랙만 재생)
  // 트랙 색상 (UI 구분용)
  color?: string;
}

export type TrackType = 'video' | 'image' | 'audio' | 'subtitle' | 'overlay';

// VFX Effects for AI-generated content
export interface ClipEffects {
  kenBurns?: {
    enabled: boolean;
    direction: 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'pan_up' | 'pan_down';
    intensity: number;
  };
  subtitleAnimation?: SubtitleAnimation;
  sceneTransition?: 'none' | 'fade' | 'cut' | 'wipe' | 'slide' | 'zoom' | 'dissolve';
}

// Clip Types
export interface Clip {
  id: string;
  trackId: string;
  type: ClipType;
  startTime: number; // Position on timeline (seconds)
  duration: number;
  sourceStart?: number; // Start position in source media
  sourceDuration?: number;
  data: ClipData;
  keyframes?: ClipKeyframes;
  transitionIn?: Transition;
  transitionOut?: Transition;
  effects?: ClipEffects; // VFX effects applied to this clip
  isOpening?: boolean; // Special flag for opening clip
  isClosing?: boolean; // Special flag for closing clip
}

export type ClipType = 'video' | 'audio' | 'image' | 'subtitle' | 'text' | 'shape';

export type ClipData =
  | VideoClipData
  | AudioClipData
  | ImageClipData
  | SubtitleClipData
  | TextClipData;

export interface VideoClipData {
  type: 'video';
  src?: string;
  url?: string; // Alias for src (backward compatibility)
  name?: string;
  thumbnail?: string;
  thumbnailUrl?: string; // Alias for thumbnail
  volume: number;
  speed: number;
  filters?: VideoFilter[];
  transform?: Transform;
  crop?: CropArea;
  // 오디오 제어
  audioMuted?: boolean;        // 이 클립의 오디오 음소거
  audioExtracted?: boolean;    // 오디오가 별도 클립으로 분리됨
  linkedAudioClipId?: string;  // 분리된 오디오 클립 ID
  // Opening/Closing scene marker
  visual_style?: 'opening' | 'closing' | string;
  scene_type?: 'opening' | 'closing' | 'scene' | string;
  isOpening?: boolean;
  isClosing?: boolean;
}

export interface AudioClipData {
  type: 'audio';
  src?: string;
  url?: string; // Alias for src (backward compatibility)
  name?: string;
  waveform?: number[];
  volume: number;
  fadeIn?: number;
  fadeOut?: number;
  // 오디오 제어
  muted?: boolean;             // 이 클립 음소거
  solo?: boolean;              // 이 클립만 재생
  isBGM?: boolean;             // BGM 여부 (전체 영상에 걸쳐 재생)
  // 비디오에서 추출된 오디오인 경우
  extractedFromVideoClipId?: string;  // 원본 비디오 클립 ID
  extractedFromVideoTrackId?: string; // 원본 비디오 트랙 ID
}

export interface ImageClipData {
  type: 'image';
  src?: string;
  url?: string; // Alias for src (backward compatibility)
  name?: string;
  transform?: Transform;
  animation?: ImageAnimation;
  filters?: VideoFilter[];
  // Opening/Closing scene marker
  visual_style?: 'opening' | 'closing' | string;
  scene_type?: 'opening' | 'closing' | 'scene' | string;
  opening_config?: {
    title?: string;
    logoSrc?: string;
    overlayOnly?: boolean;
  };
  closing_config?: {
    title?: string;
    logoSrc?: string;
    showHashtags?: boolean;
  };
  isOpening?: boolean;
  isClosing?: boolean;
}

export interface SubtitleClipData {
  type: 'subtitle';
  text: string;
  words: SubtitleWord[];
  style: SubtitleStyle;
  animation?: SubtitleAnimation;
}

export interface TextClipData {
  type: 'text';
  text: string;
  style: TextStyle;
  animation?: TextAnimation;
}

// Subtitle Types
export interface SubtitleWord {
  text: string;
  startTime: number;
  endTime: number;
}

export interface SubtitleStyle {
  preset?: SubtitlePreset;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  fontStyle?: 'normal' | 'italic';
  color: string;
  backgroundColor?: string;
  outlineColor?: string;
  outlineWidth?: number;
  strokeColor?: string; // Alias for outlineColor
  strokeWidth?: number; // Alias for outlineWidth
  shadowColor?: string;
  shadowBlur?: number;
  position?: SubtitlePosition;
  yPercent?: number; // 정확한 Y 위치 (0-100%)
  alignment?: 'left' | 'center' | 'right';
  textAlign?: 'left' | 'center' | 'right'; // Alias for alignment
  highlightColor?: string;
  animation?: SubtitleAnimation;
  maxCharsPerLine?: number; // 줄바꿈용 최대 글자수
  // Point subtitle properties
  glowColor?: string; // Glow effect color for point subtitles
  glowIntensity?: number; // Glow intensity (0-1)
  pointType?: PointSubtitleType; // Type of point subtitle for styling
}

export type SubtitlePreset =
  | 'default'
  | 'bold'
  | 'minimal'
  | 'mrbeast'
  | 'news'
  | 'karaoke'
  | 'typewriter'
  | 'bounce'
  | 'glow';

export type SubtitlePosition = 'top' | 'center' | 'bottom';

export type PointSubtitleType =
  | 'keyword'
  | 'emphasis'
  | 'question'
  | 'number'
  | 'fact'
  | 'comparison'
  | 'default';

export type SubtitleAnimation =
  | 'none'
  | 'fade'
  | 'word-by-word'
  | 'word-highlight'
  | 'word-scale'
  | 'typewriter'
  | 'bounce'
  | 'pop'
  | 'shake'
  | 'karaoke'
  | 'glow'
  | 'neon'
  | 'slide-up'
  | 'scale_up'
  | 'fade_pop'
  | 'clean'
  | 'minimal';

// Transform Types
export interface Transform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}

export interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Filter Types
export interface VideoFilter {
  type: FilterType;
  intensity: number;
  params?: Record<string, any>;
}

export type FilterType =
  | 'brightness'
  | 'contrast'
  | 'saturation'
  | 'blur'
  | 'sharpen'
  | 'grayscale'
  | 'sepia'
  | 'vignette';

// Animation Types
export interface ImageAnimation {
  type: 'none' | 'ken-burns' | 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right';
  duration?: number;
}

export interface TextAnimation {
  enter: 'none' | 'fade' | 'slide-up' | 'slide-down' | 'scale' | 'typewriter';
  exit: 'none' | 'fade' | 'slide-up' | 'slide-down' | 'scale';
  duration: number;
}

export interface TextStyle {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  backgroundColor?: string;
  padding?: number;
  borderRadius?: number;
}

// Transcription Types
export interface Transcription {
  text: string;
  language: string;
  segments: TranscriptionSegment[];
  words: TranscriptionWord[];
}

export interface TranscriptionSegment {
  id: number;
  start: number;
  end: number;
  text: string;
}

export interface TranscriptionWord {
  word: string;
  start: number;
  end: number;
  confidence?: number;
}

// Generation Types
export interface GenerationJob {
  id: string;
  type: 'long2short' | 'plan2short' | 'image' | 'video' | 'upscale';
  status: JobStatus;
  progress: number;
  createdAt: Date;
  completedAt?: Date;
  result?: GenerationResult;
  error?: string;
}

export type JobStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface GenerationResult {
  url: string;
  thumbnailUrl?: string;
  duration?: number;
  width?: number;
  height?: number;
}

// Export Types
export interface ExportSettings {
  format: 'mp4' | 'webm' | 'mov';
  resolution: Resolution;
  fps: number;
  quality: 'low' | 'medium' | 'high' | 'ultra';
  codec: 'h264' | 'h265' | 'vp9';
  audioBitrate: number;
  videoBitrate?: number;
}

// History Types
export interface HistoryEntry {
  id: string;
  action: HistoryAction;
  timestamp: Date;
  data: any;
  description: string;
}

export type HistoryAction =
  | 'clip-add'
  | 'clip-remove'
  | 'clip-move'
  | 'clip-trim'
  | 'clip-split'
  | 'track-add'
  | 'track-remove'
  | 'property-change'
  | 'batch'
  | 'nudge';

// Keyframe Types
export interface Keyframe {
  id: string;
  time: number; // Relative to clip start
  property: KeyframeProperty;
  value: number;
  easing: EasingType;
}

export type KeyframeProperty =
  | 'opacity'
  | 'scale'
  | 'scaleX'
  | 'scaleY'
  | 'rotation'
  | 'positionX'
  | 'positionY'
  | 'volume'
  | 'blur'
  | 'brightness'
  | 'contrast'
  | 'saturation';

export type EasingType =
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'ease-in-cubic'
  | 'ease-out-cubic'
  | 'ease-in-out-cubic'
  | 'bounce'
  | 'elastic';

// Transition Types
export interface Transition {
  id: string;
  type: TransitionType;
  duration: number;
  easing: EasingType;
  direction?: TransitionDirection;
  params?: TransitionParams;
}

export type TransitionType =
  | 'none'
  | 'fade'
  | 'dissolve'
  | 'wipe-left'
  | 'wipe-right'
  | 'wipe-up'
  | 'wipe-down'
  | 'slide-left'
  | 'slide-right'
  | 'slide-up'
  | 'slide-down'
  | 'zoom-in'
  | 'zoom-out'
  | 'spin'
  | 'blur'
  | 'pixelate'
  | 'flash';

export type TransitionDirection = 'in' | 'out';

export interface TransitionParams {
  color?: string;
  intensity?: number;
  angle?: number;
}

// Extended Clip with keyframes and transitions
export interface ClipKeyframes {
  [property: string]: Keyframe[];
}

// Waveform data
export interface WaveformData {
  peaks: number[];
  sampleRate: number;
  duration: number;
}
