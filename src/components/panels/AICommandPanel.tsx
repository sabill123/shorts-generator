/**
 * AI Command Center Panel
 * Unified hub for all AI-powered features with Bento Grid layout
 */

import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Image,
  Video,
  MessageSquare,
  Mic,
  Wand2,
  Loader2,
  ArrowLeft,
  Sparkles,
  ChevronRight,
  Clapperboard,
  Check,
  AlertCircle,
  Scissors,
  Upload,
  Link2,
} from 'lucide-react';
import { useEditorStore } from '../../stores/editor-store';
import { cn } from '../../lib/utils';
import { glass, bento } from '../../styles/glassmorphism';
import { imageApi, videoApi, llmApi, transcriptionApi, ttsApi, shortsApi, ShortsPlan } from '../../services/api';
import { toast } from 'sonner';

// AI Feature definitions
// AI Feature definitions - Vibrant & Bright Colors
// AI Feature definitions - Vibrant & Bright Colors
const AI_FEATURES = [
  {
    id: 'shorts-gen',
    title: 'AI 숏츠',
    description: '키워드로 자동 영상 생성',
    icon: Clapperboard,
    gradient: 'from-amber-400 to-orange-500 shadow-[0_0_20px_rgba(251,191,36,0.4)]',
    borderColor: 'border-amber-500/50',
    category: 'auto',
  },
  {
    id: 'image-gen',
    title: 'AI 이미지',
    description: 'Gemini 3 Pro로 이미지 생성',
    icon: Image,
    gradient: 'from-blue-400 to-cyan-400 shadow-[0_0_20px_rgba(96,165,250,0.4)]',
    borderColor: 'border-blue-500/50',
    category: 'generate',
  },
  {
    id: 'video-gen',
    title: 'AI 비디오',
    description: 'Veo 3.1로 비디오 생성',
    icon: Video,
    gradient: 'from-violet-400 to-fuchsia-400 shadow-[0_0_20px_rgba(167,139,250,0.4)]',
    borderColor: 'border-violet-500/50',
    category: 'generate',
  },
  {
    id: 'auto-subtitle',
    title: '자동 자막',
    description: 'Whisper 음성 인식',
    icon: MessageSquare,
    gradient: 'from-emerald-400 to-teal-400 shadow-[0_0_20px_rgba(52,211,153,0.4)]',
    borderColor: 'border-emerald-500/50',
    category: 'enhance',
  },
  {
    id: 'tts',
    title: 'AI 음성',
    description: 'OpenAI TTS 생성',
    icon: Mic,
    gradient: 'from-rose-400 to-pink-500 shadow-[0_0_20px_rgba(251,113,133,0.4)]',
    borderColor: 'border-rose-500/50',
    category: 'generate',
  },
  {
    id: 'subtitle-correct',
    title: '자막 교정 & 번역',
    description: 'LLM 교정 및 다국어 번역',
    icon: Wand2,
    gradient: 'from-lime-400 to-green-500 shadow-[0_0_20px_rgba(163,230,53,0.4)]',
    borderColor: 'border-lime-500/50',
    category: 'enhance',
  },
  {
    id: 'highlight-extract',
    title: '하이라이트 추출',
    description: '긴 영상에서 핵심 클립 추출',
    icon: Scissors,
    gradient: 'from-cyan-400 to-sky-500 shadow-[0_0_20px_rgba(34,211,238,0.4)]',
    borderColor: 'border-cyan-500/50',
    category: 'extract',
  },
] as const;

type FeatureId = typeof AI_FEATURES[number]['id'];

// Feature Card Component
function AIFeatureCard({
  feature,
  onClick,
  isProcessing,
}: {
  feature: typeof AI_FEATURES[number];
  onClick: () => void;
  isProcessing?: boolean;
}) {
  const Icon = feature.icon;

  return (
    <motion.button
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      disabled={isProcessing}
      className={cn(
        'relative p-4 rounded-xl text-left transition-all duration-200',
        'bg-[#1e1e24] border border-white/10', // Dark but slight tint background
        'hover:bg-[#272730] hover:border-white/20',
        `hover:shadow-lg hover:${feature.borderColor.replace('border-', 'shadow-')}/20`, // Colored shadow on hover
        'disabled:opacity-50 disabled:cursor-not-allowed',
        'group flex flex-col h-full'
      )}
    >
      {/* Icon */}
      <div className={cn(
        'w-12 h-12 rounded-xl flex items-center justify-center mb-4',
        'bg-gradient-to-br', // Explicitly add this
        feature.gradient,
        'group-hover:scale-110 transition-transform duration-200'
      )}>
        {isProcessing ? (
          <Loader2 className="w-6 h-6 text-white animate-spin" />
        ) : (
          <Icon className="w-6 h-6 text-white drop-shadow-md" />
        )}
      </div>

      {/* Content */}
      <h3 className="font-bold text-base text-white mb-1 tracking-tight">
        {feature.title}
      </h3>
      <p className="text-xs text-zinc-400 font-medium group-hover:text-zinc-300 transition-colors">
        {feature.description}
      </p>

      {/* Arrow indicator */}
      <div className={cn(
        "absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity",
        feature.gradient.split(' ')[0].replace('from-', 'text-') // Cheat to get color text
      )}>
        <ChevronRight className="w-5 h-5" />
      </div>
    </motion.button>
  );
}

// Main Panel Component
export function AICommandPanel() {
  const [activeFeature, setActiveFeature] = useState<FeatureId | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingFeature, setProcessingFeature] = useState<FeatureId | null>(null);

  // Feature-specific states
  const [imagePrompt, setImagePrompt] = useState('');
  const [imageStyle, setImageStyle] = useState('cinematic');
  const [videoPrompt, setVideoPrompt] = useState('');
  const [ttsText, setTtsText] = useState('');
  const [ttsVoice, setTtsVoice] = useState('alloy');
  const [ttsProvider, setTtsProvider] = useState<'openai' | 'elevenlabs'>('openai');
  const [ttsModel, setTtsModel] = useState('tts-1-hd');

  // Image generation states
  const [imageModel, setImageModel] = useState<'gemini' | 'dalle' | 'flux'>('gemini');

  // Video generation states
  const [videoModel, setVideoModel] = useState<'veo' | 'runway'>('veo');

  // Auto subtitle states
  const [autoSubtitleUseLLM, setAutoSubtitleUseLLM] = useState(true);

  // Subtitle correction & translation states
  const [subtitleMode, setSubtitleMode] = useState<'correct' | 'translate'>('correct');
  const [translateLanguage, setTranslateLanguage] = useState<'en' | 'ja' | 'zh' | 'es'>('en');
  const [selectedSubtitleIds, setSelectedSubtitleIds] = useState<string[]>([]); // 선택된 자막 IDs ('all' 포함 가능)

  // Shorts generation states
  const [shortsTopic, setShortsTopic] = useState('');
  const [shortsStyle, setShortsStyle] = useState<'educational' | 'engaging' | 'dramatic' | 'humorous'>('educational');
  const [shortsDuration, setShortsDuration] = useState(60);
  const [shortsVoice, setShortsVoice] = useState('nova');
  const [shortsGenerateNarration, setShortsGenerateNarration] = useState(true);
  const [shortsProgress, setShortsProgress] = useState<{
    step: string;
    message: string;
    scene?: number;
    totalScenes?: number;
    plan?: ShortsPlan;
  } | null>(null);

  // Highlight extraction states
  const [highlightInputMode, setHighlightInputMode] = useState<'upload' | 'url'>('upload');
  const [highlightVideoFile, setHighlightVideoFile] = useState<File | null>(null);
  const [highlightVideoUrl, setHighlightVideoUrl] = useState('');
  const [highlightNumShorts, setHighlightNumShorts] = useState(3);
  const [highlightMaxDuration] = useState(120);  // Fixed max duration
  const [highlightMinDuration] = useState(30);   // Fixed min duration
  const [highlightTargetDuration, setHighlightTargetDuration] = useState(60);
  const [highlightStyle, setHighlightStyle] = useState<'engaging' | 'dramatic' | 'humorous' | 'educational'>('engaging');
  const [highlightProgress, setHighlightProgress] = useState<{
    step: string;
    message: string;
  } | null>(null);
  const [highlightResults, setHighlightResults] = useState<Array<{
    start: number;
    end: number;
    description: string;
    duration: number;
  }> | null>(null);

  const project = useEditorStore((s) => s.project);
  const addClip = useEditorStore((s) => s.addClip);
  const addMediaItem = useEditorStore((s) => s.addMediaItem);

  // Handle feature selection
  const handleFeatureClick = (featureId: FeatureId) => {
    setActiveFeature(featureId);
  };

  // Back to feature grid
  const handleBack = () => {
    setActiveFeature(null);
  };

  // Generate AI Image
  const handleGenerateImage = useCallback(async () => {
    if (!imagePrompt.trim()) {
      toast.error('프롬프트를 입력해주세요');
      return;
    }

    setIsProcessing(true);
    setProcessingFeature('image-gen');

    try {
      // Optimize prompt
      let optimizedPrompt = imagePrompt;
      try {
        const result = await llmApi.generateImagePrompt(imagePrompt, imageStyle);
        optimizedPrompt = result.prompt;
      } catch (e) {
        console.warn('Prompt optimization failed');
      }

      // Generate image using selected model (all use Gemini backend)
      const imageWidth = project?.aspectRatio === '9:16' ? 1080 : 1920;
      const imageHeight = project?.aspectRatio === '9:16' ? 1920 : 1080;

      const result = await imageApi.generateGemini(optimizedPrompt, {
        width: imageWidth,
        height: imageHeight,
      });

      // Add to media library
      if (result?.image_url) {
        const mediaId = `ai_image_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        addMediaItem({
          id: mediaId,
          name: `AI Image - ${imagePrompt.slice(0, 30)}${imagePrompt.length > 30 ? '...' : ''}`,
          type: 'image',
          path: result.image_url,
          thumbnailUrl: result.image_url,
        });
      }

      toast.success('이미지 생성 완료!', {
        description: '미디어 탭에 추가되었습니다',
      });
      setImagePrompt('');
      setActiveFeature(null);
    } catch (error) {
      toast.error('이미지 생성 실패', {
        description: error instanceof Error ? error.message : '알 수 없는 오류',
      });
    } finally {
      setIsProcessing(false);
      setProcessingFeature(null);
    }
  }, [imagePrompt, imageStyle, project]);

  // Generate AI Video
  const handleGenerateVideo = useCallback(async () => {
    if (!videoPrompt.trim()) {
      toast.error('프롬프트를 입력해주세요');
      return;
    }

    setIsProcessing(true);
    setProcessingFeature('video-gen');

    try {
      // Only support 9:16, 16:9, 1:1 aspect ratios
      const aspectRatio = project?.aspectRatio === '9:16' || project?.aspectRatio === '16:9' || project?.aspectRatio === '1:1'
        ? project.aspectRatio
        : '9:16';

      // Generate video using selected model
      let result;
      if (videoModel === 'veo') {
        result = await videoApi.generateVeo(videoPrompt, {
          duration: 5,
          aspect_ratio: aspectRatio,
        });
      } else {
        result = await videoApi.generateRunway(videoPrompt, {
          duration: 5,
        });
      }

      // Add to media library
      if (result?.video_url) {
        const mediaId = `ai_video_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        addMediaItem({
          id: mediaId,
          name: `AI Video - ${videoPrompt.slice(0, 30)}${videoPrompt.length > 30 ? '...' : ''}`,
          type: 'video',
          path: result.video_url,
          duration: result.duration || 5,
        });

        toast.success('비디오 생성 완료!', {
          description: '미디어 탭에 추가되었습니다',
        });
      } else {
        toast.success('비디오 생성 시작!', {
          description: '처리에 수 분이 걸릴 수 있습니다',
        });
      }
      setVideoPrompt('');
    } catch (error) {
      toast.error('비디오 생성 실패');
    } finally {
      setIsProcessing(false);
      setProcessingFeature(null);
    }
  }, [videoPrompt, project]);

  // Generate TTS
  const handleGenerateTTS = useCallback(async () => {
    if (!ttsText.trim()) {
      toast.error('텍스트를 입력해주세요');
      return;
    }

    setIsProcessing(true);
    setProcessingFeature('tts');

    try {
      let result;

      if (ttsProvider === 'openai') {
        result = await ttsApi.generateOpenAI(ttsText, {
          voice: ttsVoice as 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer',
          model: ttsModel as 'tts-1' | 'tts-1-hd',
        });
      } else {
        result = await ttsApi.generateElevenLabs(ttsText, {
          voice_id: ttsVoice,
        });
      }

      // Add to media library
      const mediaId = `ai_tts_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      addMediaItem({
        id: mediaId,
        name: `AI TTS - ${ttsText.slice(0, 30)}${ttsText.length > 30 ? '...' : ''}`,
        type: 'audio',
        path: result.audio_url,
        duration: result.duration || 5,
      });

      // Add audio to timeline
      const audioTrack = project?.tracks.find(t => t.type === 'audio');
      if (audioTrack) {
        addClip(audioTrack.id, {
          type: 'audio',
          startTime: 0,
          duration: result.duration || 5,
          sourceStart: 0,
          sourceDuration: result.duration || 5,
          data: {
            type: 'audio',
            src: result.audio_url,
            volume: 1,
            fadeIn: 0,
            fadeOut: 0,
          },
        });
      }

      toast.success('음성 생성 완료!', {
        description: '미디어 탭에 추가되었습니다',
      });
      setTtsText('');
      setActiveFeature(null);
    } catch (error) {
      toast.error('음성 생성 실패', {
        description: error instanceof Error ? error.message : '알 수 없는 오류'
      });
    } finally {
      setIsProcessing(false);
      setProcessingFeature(null);
    }
  }, [ttsText, ttsVoice, ttsProvider, ttsModel, project, addClip]);

  // Generate Auto Subtitles
  const handleGenerateSubtitles = useCallback(async () => {
    setIsProcessing(true);
    setProcessingFeature('auto-subtitle');

    try {
      const videoTrack = project?.tracks.find(t => t.type === 'video');
      const videoClip = videoTrack?.clips[0];
      const videoData = videoClip?.data;

      // Check for both src and url (backward compatibility)
      const videoSrc = videoData?.type === 'video' ? (videoData.src || videoData.url) : null;

      if (!videoData || videoData.type !== 'video' || !videoSrc) {
        toast.error('자막을 생성할 비디오가 없습니다');
        setIsProcessing(false);
        setProcessingFeature(null);
        return;
      }

      toast.info('음성 인식 중...', {
        description: '비디오 길이에 따라 수 분이 걸릴 수 있습니다',
      });

      const response = await fetch(videoSrc);
      const blob = await response.blob();
      const file = new File([blob], 'video.mp4', { type: 'video/mp4' });

      const transcription = await transcriptionApi.transcribe(file, {
        language: 'auto',
        model: 'large',
        word_timestamps: true,
      });

      // Find or create subtitle track
      let subtitleTrack = project?.tracks.find(t => t.type === 'subtitle');
      if (!subtitleTrack) {
        // Create subtitle track if doesn't exist
        const newTrackId = useEditorStore.getState().addTrack('subtitle', 'Subtitles');
        subtitleTrack = useEditorStore.getState().getTrackById(newTrackId);
      }

      if (!subtitleTrack) {
        toast.error('자막 트랙을 생성할 수 없습니다');
        setIsProcessing(false);
        setProcessingFeature(null);
        return;
      }

      // Default subtitle style - modern Korean font with black background
      const defaultStyle = {
        fontFamily: 'Noto Sans KR',
        fontSize: 52,
        fontWeight: 700,
        color: '#FFFFFF',
        backgroundColor: 'rgba(0, 0, 0, 0.85)',
        outlineColor: '#000000',
        outlineWidth: 3,
        shadowColor: 'rgba(0, 0, 0, 0.5)',
        shadowBlur: 4,
        position: 'bottom' as const,
        alignment: 'center' as const,
        highlightColor: '#FFD700',
        animation: 'word-highlight' as const,
      };

      // Smart subtitle segmentation for better readability
      // Settings for optimal subtitle display
      const MAX_WORDS_PER_SUBTITLE = 8;  // Max words per subtitle
      const MAX_CHARS_PER_SUBTITLE = 40; // Max characters per line
      const MIN_DURATION = 0.8;          // Minimum subtitle duration (seconds)
      const MAX_DURATION = 4.0;          // Maximum subtitle duration (seconds)

      let subtitlesAdded = 0;

      // Helper function to split segment into readable chunks
      const splitIntoChunks = (
        segmentWords: typeof transcription.words
      ): Array<{
        text: string;
        words: Array<{ text: string; startTime: number; endTime: number }>;
        startTime: number;
        duration: number;
      }> => {
        const chunks: Array<{
          text: string;
          words: Array<{ text: string; startTime: number; endTime: number }>;
          startTime: number;
          duration: number;
        }> = [];

        let currentChunk: typeof segmentWords = [];
        let currentCharCount = 0;

        for (let i = 0; i < segmentWords.length; i++) {
          const word = segmentWords[i];
          const wordText = word.text.trim();

          // Check if we should start a new chunk
          const shouldSplit =
            currentChunk.length >= MAX_WORDS_PER_SUBTITLE ||
            currentCharCount + wordText.length > MAX_CHARS_PER_SUBTITLE ||
            // Split on sentence-ending punctuation
            (currentChunk.length > 0 && /[.!?]$/.test(currentChunk[currentChunk.length - 1].text.trim())) ||
            // Split on comma if chunk is getting long
            (currentChunk.length >= 4 && /[,;:]$/.test(currentChunk[currentChunk.length - 1].text.trim()));

          if (shouldSplit && currentChunk.length > 0) {
            // Save current chunk
            const chunkStart = currentChunk[0].start;
            const chunkEnd = currentChunk[currentChunk.length - 1].end;
            const duration = Math.max(MIN_DURATION, Math.min(MAX_DURATION, chunkEnd - chunkStart));

            chunks.push({
              text: currentChunk.map(w => w.text.trim()).join(' '),
              words: currentChunk.map(w => ({
                text: w.text.trim(),
                startTime: w.start - chunkStart,
                endTime: w.end - chunkStart,
              })),
              startTime: chunkStart,
              duration,
            });

            currentChunk = [];
            currentCharCount = 0;
          }

          currentChunk.push(word);
          currentCharCount += wordText.length + 1; // +1 for space
        }

        // Don't forget the last chunk
        if (currentChunk.length > 0) {
          const chunkStart = currentChunk[0].start;
          const chunkEnd = currentChunk[currentChunk.length - 1].end;
          const duration = Math.max(MIN_DURATION, Math.min(MAX_DURATION, chunkEnd - chunkStart));

          chunks.push({
            text: currentChunk.map(w => w.text.trim()).join(' '),
            words: currentChunk.map(w => ({
              text: w.text.trim(),
              startTime: w.start - chunkStart,
              endTime: w.end - chunkStart,
            })),
            startTime: chunkStart,
            duration,
          });
        }

        return chunks;
      };

      // Process each segment
      for (const segment of transcription.segments) {
        // Get words that belong to this segment
        const segmentWords = transcription.words.filter(
          w => w.start >= segment.start - 0.1 && w.end <= segment.end + 0.1
        );

        // If no words found, use segment as-is
        if (segmentWords.length === 0) {
          addClip(subtitleTrack.id, {
            type: 'subtitle',
            startTime: segment.start,
            duration: Math.min(MAX_DURATION, segment.end - segment.start),
            sourceStart: 0,
            sourceDuration: segment.end - segment.start,
            data: {
              type: 'subtitle',
              text: segment.text.trim(),
              words: [{
                text: segment.text.trim(),
                startTime: 0,
                endTime: segment.end - segment.start,
              }],
              style: defaultStyle,
              animation: 'word-highlight',
            },
          });
          subtitlesAdded++;
          continue;
        }

        // Split segment into readable chunks
        const chunks = splitIntoChunks(segmentWords);

        // Create subtitle clips for each chunk
        for (const chunk of chunks) {
          addClip(subtitleTrack.id, {
            type: 'subtitle',
            startTime: chunk.startTime,
            duration: chunk.duration,
            sourceStart: 0,
            sourceDuration: chunk.duration,
            data: {
              type: 'subtitle',
              text: chunk.text,
              words: chunk.words,
              style: defaultStyle,
              animation: 'word-highlight',
            },
          });
          subtitlesAdded++;
        }
      }

      toast.success('자막 생성 완료!', {
        description: `${subtitlesAdded}개의 자막이 타임라인에 추가되었습니다`,
      });
      setActiveFeature(null);
    } catch (error) {
      console.error('Subtitle generation failed:', error);
      toast.error('자막 생성 실패', {
        description: error instanceof Error ? error.message : '알 수 없는 오류',
      });
    } finally {
      setIsProcessing(false);
      setProcessingFeature(null);
    }
  }, [project, addClip]);

  // Extract Highlights from long video
  const handleExtractHighlights = useCallback(async () => {
    if (!highlightVideoFile && !highlightVideoUrl.trim()) {
      toast.error('영상을 선택하거나 URL을 입력해주세요');
      return;
    }

    setIsProcessing(true);
    setProcessingFeature('highlight-extract');
    setHighlightProgress({ step: '준비 중', message: '영상 분석을 시작합니다...' });
    setHighlightResults(null);

    try {
      const formData = new FormData();

      if (highlightVideoFile) {
        formData.append('file', highlightVideoFile);
        setHighlightProgress({ step: '업로드 중', message: '영상을 업로드하고 있습니다...' });
      }

      const endpoint = highlightVideoFile
        ? '/api/video-analysis/analyze/upload'
        : '/api/video-analysis/analyze/url';

      // Add form data parameters for upload mode
      if (highlightVideoFile) {
        formData.append('num_shorts', String(highlightNumShorts));
        formData.append('max_duration', String(highlightMaxDuration));
        formData.append('min_duration', String(highlightMinDuration));
        formData.append('target_duration', String(highlightTargetDuration));
        formData.append('style', highlightStyle);
        formData.append('aspect_ratio', project?.aspectRatio || '9:16');
        formData.append('generate_production_plan', 'true');
      }

      const body = highlightVideoFile
        ? formData
        : JSON.stringify({
            video_url: highlightVideoUrl,
            num_shorts: highlightNumShorts,
            max_duration: highlightMaxDuration,
            min_duration: highlightMinDuration,
            target_duration: highlightTargetDuration,
            style: highlightStyle,
            aspect_ratio: project?.aspectRatio || '9:16',
            generate_production_plan: true,
          });

      const headers: Record<string, string> = {};
      if (!highlightVideoFile) {
        headers['Content-Type'] = 'application/json';
      }

      setHighlightProgress({ step: '분석 중', message: 'AI가 영상을 분석하고 있습니다...' });

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: highlightVideoFile ? formData : body,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || '분석 실패');
      }

      const result = await response.json();

      // Check if we have a production plan from Highlight Director
      if (result.production_plan && result.production_plan.scenes && result.production_plan.scenes.length > 0) {
        setHighlightProgress({ step: '타임라인 구성 중', message: '자막과 효과를 추가하고 있습니다...' });

        const plan = result.production_plan;
        const videoSrc = result.video_url || highlightVideoUrl || (highlightVideoFile ? URL.createObjectURL(highlightVideoFile) : '');

        if (!videoSrc) {
          throw new Error('No video source available');
        }

        // Get tracks
        const videoTrack = project?.tracks.find(t => t.type === 'video');
        const subtitleTrack = project?.tracks.find(t => t.type === 'subtitle');

        // Add media item for the full production
        const mediaId = `highlight_shorts_${Date.now()}`;
        addMediaItem({
          id: mediaId,
          name: plan.metadata?.title || '하이라이트 숏츠',
          type: 'video',
          path: videoSrc,
          duration: plan.metadata?.total_duration || 60,
        });

        // Process each scene from production plan
        let timelineTime = 0;
        for (const scene of plan.scenes) {
          const source = scene.source || {};
          const clipDuration = scene.duration || (source.end - source.start) || 30;
          const sourceStart = source.start || 0;

          // Add video clip to timeline
          if (videoTrack) {
            addClip(videoTrack.id, {
              type: 'video',
              startTime: timelineTime,
              duration: clipDuration,
              sourceStart: sourceStart,
              sourceDuration: clipDuration,
              data: {
                type: 'video',
                src: videoSrc,
                volume: scene.audio?.source_audio_volume || 0.7,
                speed: 1,
              },
              effects: scene.effects,
            });
          }

          // Add subtitles from the scene
          if (subtitleTrack && scene.subtitles) {
            for (const sub of scene.subtitles) {
              const subStartOffset = sub.start_offset || 0;
              const subDuration = sub.duration || clipDuration;
              const subText = sub.text || '';
              const isPoint = sub.type === 'point';

              addClip(subtitleTrack.id, {
                type: 'subtitle',
                startTime: timelineTime + subStartOffset,
                duration: Math.min(subDuration, clipDuration - subStartOffset),
                data: {
                  type: 'subtitle',
                  text: subText,
                  words: [{ text: subText, startTime: 0, endTime: subDuration }],
                  style: {
                    fontFamily: 'Noto Sans KR',
                    fontSize: isPoint ? 72 : 48,
                    fontWeight: isPoint ? 800 : 600,
                    color: '#FFFFFF',
                    backgroundColor: isPoint ? 'transparent' : 'rgba(0,0,0,0.7)',
                    outlineColor: '#000000',
                    outlineWidth: isPoint ? 4 : 2,
                    position: sub.position || (isPoint ? 'center' : 'bottom'),
                    pointType: sub.point_type,
                  },
                  animation: sub.animation || 'word-highlight',
                },
              });
            }
          }

          timelineTime += clipDuration;
        }

        // Store production plan for later use (e.g., BGM, effects rendering)
        setHighlightResults(plan.scenes.map((s: { highlight_info?: { description?: string }; source?: { start?: number; end?: number } }) => ({
          start: s.source?.start || 0,
          end: s.source?.end || 0,
          description: s.highlight_info?.description || '',
        })));

        const sceneCount = plan.scenes.length;
        const totalDuration = Math.round(plan.metadata?.total_duration || 0);
        toast.success(`숏츠 제작 플랜이 타임라인에 적용됨!`, {
          description: `${sceneCount}개 장면, 총 ${totalDuration}초, 자막 포함`,
        });

        console.log('[HighlightExtract] Production plan applied:', {
          scenes: sceneCount,
          totalDuration,
          title: plan.metadata?.title,
          style: plan.metadata?.style,
        });

      } else if (result.highlights && result.highlights.length > 0) {
        // Fallback: use raw highlights without production plan
        setHighlightResults(result.highlights);

        const videoTrack = project?.tracks.find(t => t.type === 'video');
        let currentTime = 0;

        for (let i = 0; i < result.highlights.length; i++) {
          const highlight = result.highlights[i];
          const mediaId = `highlight_${Date.now()}_${i}`;
          const videoSrc = result.video_url || highlightVideoUrl || (highlightVideoFile ? URL.createObjectURL(highlightVideoFile) : '');
          const clipDuration = highlight.end - highlight.start;

          if (!videoSrc) {
            console.error('No video source available for highlight');
            continue;
          }

          addMediaItem({
            id: mediaId,
            name: `하이라이트 ${i + 1} (${Math.floor(highlight.start)}s-${Math.floor(highlight.end)}s)`,
            type: 'video',
            path: videoSrc,
            duration: clipDuration,
          });

          if (videoTrack) {
            addClip(videoTrack.id, {
              type: 'video',
              startTime: currentTime,
              duration: clipDuration,
              sourceStart: highlight.start,
              sourceDuration: clipDuration,
              data: {
                type: 'video',
                src: videoSrc,
                volume: 1,
                speed: 1,
              },
            });
            currentTime += clipDuration;
          }
        }

        toast.success(`${result.highlights.length}개의 하이라이트가 타임라인에 추가됨!`, {
          description: '(제작 플랜 없이 원본 하이라이트만 적용)',
        });
      } else {
        toast.info('추출된 하이라이트가 없습니다', {
          description: '다른 영상으로 시도해보세요',
        });
      }
    } catch (error) {
      console.error('Highlight extraction failed:', error);
      toast.error('하이라이트 추출 실패', {
        description: error instanceof Error ? error.message : '알 수 없는 오류',
      });
    } finally {
      setIsProcessing(false);
      setProcessingFeature(null);
      setHighlightProgress(null);
    }
  }, [highlightVideoFile, highlightVideoUrl, highlightNumShorts, highlightMaxDuration, highlightMinDuration, highlightTargetDuration, highlightStyle, addMediaItem, addClip, project]);

  // Generate AI Shorts
  const handleGenerateShorts = useCallback(async () => {
    if (!shortsTopic.trim()) {
      toast.error('주제를 입력해주세요');
      return;
    }

    console.log('[Shorts] ========================================');
    console.log('[Shorts] 🚀 Starting shorts generation');
    console.log('[Shorts] 📝 Topic:', shortsTopic);
    console.log('[Shorts] ⏰ Timestamp:', new Date().toISOString());
    setIsProcessing(true);
    setProcessingFeature('shorts-gen');
    setShortsProgress({ step: 'init', message: '시작 중...' });

    try {
      const aspectRatio = project?.aspectRatio === '9:16' || project?.aspectRatio === '16:9' || project?.aspectRatio === '1:1'
        ? project.aspectRatio
        : '9:16';

      // Get template from project (affects information source)
      const template = project?.template || null;

      console.log('[Shorts] 📐 Aspect ratio:', aspectRatio);
      console.log('[Shorts] ⚙️ Duration:', shortsDuration, 'seconds');
      console.log('[Shorts] 🎨 Style:', shortsStyle);
      console.log('[Shorts] 📋 Template:', template);
      console.log('[Shorts] 🎙️ Generate narration:', shortsGenerateNarration);
      console.log('[Shorts] 🗣️ Voice:', shortsVoice);
      console.log('[Shorts] 📡 Calling shortsApi.generateStream()...');

      // Use streaming API for real-time progress
      let eventCount = 0;
      for await (const event of shortsApi.generateStream(shortsTopic, {
        duration: shortsDuration,
        style: shortsStyle,
        aspect_ratio: aspectRatio,
        template: template,  // Pass template for conditional info source
        generate_narration: shortsGenerateNarration,
        voice: shortsVoice,
      })) {
        eventCount++;
        console.log('[Shorts] 📨 Event #' + eventCount + ':', event.type);
        console.log('[Shorts] 📦 Event data:', JSON.stringify(event, null, 2));

        switch (event.type) {
          case 'planning':
            console.log('[Shorts] 📋 Planning phase:', event.message);
            setShortsProgress({
              step: 'planning',
              message: event.message || '정보 수집 중...',
            });
            break;

            // Plan complete
            setShortsProgress({
              step: 'plan_complete',
              message: event.message || `기획안 완성: ${(event as any).plan?.metadata?.title || (event as any).plan_title || shortsTopic}`,
              plan: (event as any).plan,
            });
            break;

          case 'start':
            console.log('[Shorts] 🎬 Generation started, total scenes:', (event as any).total_scenes);
            setShortsProgress({
              step: 'generating',
              message: '리소스 생성 시작',
              totalScenes: (event as any).total_scenes,
            });
            break;

          case 'progress':
            console.log('[Shorts] 📊 Progress:', event.step, (event as any).scene, '/', (event as any).total);
            setShortsProgress(prev => ({
              ...prev!,
              step: event.step || 'generating',
              message: event.message || '생성 중...',
              scene: (event as any).scene,
              totalScenes: (event as any).total || prev?.totalScenes,
            }));
            // ...
            if (event.step === 'rendering') {
              toast.info('최종 비디오 렌더링 중...', { duration: 5000 });
            }
            break;

          case 'image_complete':
          case 'visual_complete':
            console.log('[Shorts] 🖼️ Image complete for scene:', event.scene, 'visual:', event.visual);
            toast.info(`씬 ${event.scene} 이미지 생성 완료`, { duration: 2000 });
            break;

          case 'narration_complete':
            console.log('[Shorts] 🎙️ Narration complete for scene:', event.scene, 'narration:', event.narration);
            toast.info(`씬 ${event.scene} 나레이션 완료`, { duration: 2000 });
            break;

          case 'complete':
            console.log('[Shorts] 🎉 Generation complete! Timeline data:', event.timeline_data);
            // Apply to timeline
            if (event.timeline_data) {
              // Update project name with the generated title
              const generatedTitle = event.timeline_data?.plan?.metadata?.title || event.plan_title || shortsTopic;
              if (generatedTitle) {
                useEditorStore.getState().renameProject(generatedTitle);
                console.log('[Shorts] Project renamed to:', generatedTitle);
              }

              const videoTrack = project?.tracks.find(t => t.type === 'video');
              const audioTrack = project?.tracks.find(t => t.type === 'audio');

              // 자막 트랙 분리: Narration 트랙과 Point 트랙
              let subtitleNarrationTrack = project?.tracks.find(t => t.type === 'subtitle' && t.name.includes('Narration'));
              let subtitlePointTrack = project?.tracks.find(t => t.type === 'subtitle' && t.name.includes('Point'));

              // Create subtitle tracks if needed
              if (!subtitleNarrationTrack) {
                const newTrackId = useEditorStore.getState().addTrack('subtitle', 'Subtitles - Narration');
                subtitleNarrationTrack = useEditorStore.getState().getTrackById(newTrackId);
              }
              if (!subtitlePointTrack) {
                const newTrackId = useEditorStore.getState().addTrack('subtitle', 'Subtitles - Point');
                subtitlePointTrack = useEditorStore.getState().getTrackById(newTrackId);
              }

              // ========== 갭 방지: 비디오 클립 사전 처리 ==========
              const allClips = event.timeline_data.clips;
              const videoClips = allClips.filter((c: { track: string }) => c.track === 'video');

              if (videoClips.length > 0) {
                // 시작 시간으로 정렬
                videoClips.sort((a: { startTime: number }, b: { startTime: number }) => a.startTime - b.startTime);

                // 갭 검사 및 수정
                for (let i = 0; i < videoClips.length; i++) {
                  const clip = videoClips[i];
                  if (i === 0) {
                    // 첫 클립이 0초에서 시작하지 않으면 조정
                    if (clip.startTime > 0) {
                      console.warn(`[Shorts] First video clip starts at ${clip.startTime}, adjusting to 0`);
                      clip.startTime = 0;
                    }
                  } else {
                    const prevClip = videoClips[i - 1];
                    const prevEnd = prevClip.startTime + prevClip.duration;

                    if (clip.startTime > prevEnd + 0.01) {
                      // 갭 발견: 이전 클립 duration 연장
                      const gapSize = clip.startTime - prevEnd;
                      console.warn(`[Shorts] Gap detected: ${gapSize.toFixed(2)}s at ${prevEnd.toFixed(2)}s, extending previous clip`);
                      prevClip.duration += gapSize;
                    }

                    // 현재 클립 시작 시간을 이전 클립 끝과 맞추기
                    const newPrevEnd = prevClip.startTime + prevClip.duration;
                    if (Math.abs(clip.startTime - newPrevEnd) > 0.01) {
                      clip.startTime = newPrevEnd;
                    }
                  }
                }

                // 마지막 클립이 total_duration까지 채우는지 확인
                const totalDuration = event.timeline_data.total_duration || 60;
                const lastClip = videoClips[videoClips.length - 1];
                const lastEnd = lastClip.startTime + lastClip.duration;
                if (lastEnd < totalDuration - 0.01) {
                  const gapSize = totalDuration - lastEnd;
                  console.warn(`[Shorts] Gap at end: ${gapSize.toFixed(2)}s, extending last clip`);
                  lastClip.duration += gapSize;
                }
              }

              // Add clips to timeline and media library
              for (const clip of allClips) {
                // clip.track은 백엔드에서 다양한 값으로 올 수 있음
                const clipTrack = clip.track as string;

                // Extract VFX effects from clip for timeline display
                const clipEffectsData = (clip as { effects?: { ken_burns?: { enabled: boolean; direction: string; intensity: number }; transition_in?: string; transition_out?: string } }).effects;
                console.log('[AICommandPanel] Clip effects from backend:', clip.scene, clipEffectsData);

                // 기본 Ken Burns 효과 - clipEffectsData가 없어도 기본값 적용
                const clipEffects = {
                  kenBurns: clipEffectsData?.ken_burns ? {
                    enabled: clipEffectsData.ken_burns.enabled,
                    direction: clipEffectsData.ken_burns.direction as 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'pan_up' | 'pan_down',
                    intensity: clipEffectsData.ken_burns.intensity,
                  } : { enabled: true, direction: 'zoom_in' as const, intensity: 1.2 }, // 35% 증가된 줌 효과
                  sceneTransition: (clipEffectsData?.transition_in || 'fade') as 'none' | 'fade' | 'cut' | 'wipe' | 'slide' | 'zoom' | 'dissolve',
                };

                if (clipTrack === 'video' && videoTrack && clip.src) {
                  // 오프닝/클로징 클립인지 확인 (플래그 또는 scene_type/visual_style 확인)
                  const clipData = clip as { isOpening?: boolean; isClosing?: boolean; scene_type?: string; visual_style?: string };
                  const isOpening = clipData.isOpening || clipData.scene_type === 'opening' || clipData.visual_style === 'opening' || clip.scene === 0;
                  const isClosing = clipData.isClosing || clipData.scene_type === 'closing' || clipData.visual_style === 'closing';
                  const mediaId = `shorts_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                  const mediaName = isOpening
                    ? 'Opening'
                    : isClosing
                      ? 'Closing'
                      : (clip.type === 'video' ? `Scene ${clip.scene || '?'} Video` : `Scene ${clip.scene || '?'} Image`);

                  // Add to media library
                  addMediaItem({
                    id: mediaId,
                    name: mediaName,
                    type: clip.type as 'video' | 'image',
                    path: clip.src,
                    duration: clip.duration,
                    thumbnailUrl: clip.type === 'image' ? clip.src : undefined,
                  });

                  // IMPORTANT: Save isOpening/isClosing/scene_type/visual_style in clip.data
                  // These flags are used by Preview.tsx and ShortformComposition.tsx to detect
                  // opening/closing clips and avoid rendering duplicate scenes
                  addClip(videoTrack.id, {
                    type: clip.type as 'video' | 'image',
                    startTime: clip.startTime,
                    duration: clip.duration,
                    sourceStart: 0,
                    sourceDuration: clip.duration,
                    data: clip.type === 'video'
                      ? {
                          type: 'video',
                          src: clip.src,
                          url: clip.src,
                          name: mediaName,
                          volume: 1,
                          speed: 1,
                          isOpening,
                          isClosing,
                          scene_type: clipData.scene_type,
                          visual_style: clipData.visual_style,
                        }
                      : {
                          type: 'image',
                          src: clip.src,
                          name: mediaName,
                          isOpening,
                          isClosing,
                          scene_type: clipData.scene_type,
                          visual_style: clipData.visual_style,
                        },
                    effects: clipEffects, // VFX effects for timeline display
                  });
                } else if (clipTrack === 'audio' && audioTrack && clip.src) {
                  // Add to media library
                  const mediaId = `shorts_audio_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                  addMediaItem({
                    id: mediaId,
                    name: `Scene ${clip.scene || '?'} Narration`,
                    type: 'audio',
                    path: clip.src,
                    duration: clip.duration,
                  });

                  addClip(audioTrack.id, {
                    type: 'audio',
                    startTime: clip.startTime,
                    duration: clip.duration,
                    sourceStart: 0,
                    sourceDuration: clip.duration,
                    data: {
                      type: 'audio',
                      src: clip.src,
                      volume: 1,
                      fadeIn: 0,
                      fadeOut: 0,
                    },
                  });
                } else if (clipTrack === 'bgm' && clip.src) {
                  // BGM 클립 - Audio 2 (BGM) 트랙에 추가
                  let bgmTrack = project?.tracks.find(t => t.type === 'audio' && t.name.toLowerCase().includes('bgm'));
                  if (!bgmTrack) {
                    // BGM 트랙이 없으면 새로 생성
                    const newTrackId = useEditorStore.getState().addTrack('audio', 'Audio 2 - BGM');
                    bgmTrack = useEditorStore.getState().getTrackById(newTrackId);
                  }

                  if (bgmTrack) {
                    const bgmInfo = (clip as { bgmInfo?: { title?: string; duration?: number } }).bgmInfo;
                    const bgmVolume = clip.volume || 0.08;  // BGM 볼륨 기본값 8%

                    // Add to media library
                    const mediaId = `shorts_bgm_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                    addMediaItem({
                      id: mediaId,
                      name: bgmInfo?.title || 'BGM',
                      type: 'audio',
                      path: clip.src,
                      duration: bgmInfo?.duration || clip.duration,
                    });

                    addClip(bgmTrack.id, {
                      type: 'audio',
                      startTime: clip.startTime,
                      duration: clip.duration,
                      sourceStart: 0,
                      sourceDuration: clip.duration,
                      data: {
                        type: 'audio',
                        src: clip.src,
                        volume: bgmVolume,
                        fadeIn: 0.5,   // BGM 페이드인 0.5초
                        fadeOut: 2.0,  // BGM 페이드아웃 2초
                      },
                    });

                    console.log('[Shorts] 🎵 BGM added to timeline:', clip.src, 'volume:', bgmVolume);
                  }
                } else if ((clipTrack === 'subtitle' || clipTrack === 'subtitle-narration' || clipTrack === 'subtitle-point') && clip.text) {
                  // 자막 유형에 따른 스타일 분기
                  const clipSubtype = (clip as { subtype?: string }).subtype || 'narration';
                  const isPointSubtitle = clipTrack === 'subtitle-point' || clipSubtype !== 'narration';

                  // 트랙 선택: Point 자막은 Point 트랙으로, Narration 자막은 Narration 트랙으로
                  const targetSubtitleTrack = isPointSubtitle ? subtitlePointTrack : subtitleNarrationTrack;
                  if (!targetSubtitleTrack) {
                    console.warn('[Shorts] Subtitle track not found for:', clipTrack, clipSubtype);
                    continue;
                  }

                  // Smart animation selection based on content and subtype
                  const selectAnimation = (text: string, subtype: string): string => {
                    // Point 자막: 다양한 글로우/네온 효과
                    if (subtype === 'keyword' || subtype === 'title') {
                      return 'pop';  // 팝 + 노란 글로우
                    }
                    if (subtype === 'emphasis') {
                      return 'neon'; // 네온 효과
                    }
                    if (subtype === 'reaction') {
                      return 'shake'; // 흔들림 + 빨간 글로우
                    }
                    // Question: glow 효과
                    if (subtype === 'question' || text.includes('?')) {
                      return 'glow'; // 시안 글로우 펄스
                    }
                    // Narration 자막: word-highlight
                    return 'word-highlight';
                  };

                  // 포인트 자막용 글로우 색상 선택
                  const selectGlowColor = (subtype: string): string => {
                    switch (subtype) {
                      case 'keyword':
                      case 'title':
                        return '#FFD700'; // 골드
                      case 'emphasis':
                        return '#FF00FF'; // 마젠타
                      case 'reaction':
                        return '#FF4444'; // 빨강
                      case 'question':
                        return '#00FFFF'; // 시안
                      default:
                        return '#FFD700'; // 기본 골드
                    }
                  };

                  const clipStyle = clip.style as { animation?: string; position?: string; fontSize?: number; backgroundColor?: string } | undefined;
                  const animation = clipStyle?.animation || selectAnimation(clip.text, clipSubtype);
                  const clipWords = (clip as { words?: { text: string; startTime: number; endTime: number }[] }).words;

                  // Subtitle animation effect for VFX display
                  const subtitleEffects = {
                    subtitleAnimation: animation as 'none' | 'fade' | 'pop' | 'typewriter' | 'karaoke' | 'word-highlight' | 'shake' | 'glow' | 'neon' | 'slide-up',
                  };

                  // Point 자막과 Narration 자막의 스타일 분리
                  // 포인트 자막: 크기 증가 (56 -> 72), 배경 제거 (투명)
                  const fontSize = isPointSubtitle ? (clipStyle?.fontSize || 72) : (clipStyle?.fontSize || 32);
                  // 나레이션 자막: 88% 위치 (화면 최하단 근처), 포인트 자막: 50% (중앙)
                  const yPercent = isPointSubtitle ? 50 : 88;
                  // 포인트 자막: 배경 없음 (글로우 효과로 대체)
                  const backgroundColor = isPointSubtitle
                    ? 'transparent'  // 배경 제거 - 글로우 효과 사용
                    : (clipStyle?.backgroundColor || 'rgba(0, 0, 0, 0.85)');     // 나레이션은 검정 배경 유지

                  // 포인트 자막용 글로우/하이라이트 색상
                  const highlightColor = isPointSubtitle ? selectGlowColor(clipSubtype) : '#FFD700';

                  addClip(targetSubtitleTrack.id, {
                    type: 'subtitle',
                    startTime: clip.startTime,
                    duration: clip.duration,
                    sourceStart: 0,
                    sourceDuration: clip.duration,
                    data: {
                      type: 'subtitle',
                      text: clip.text,
                      words: clipWords || [{ text: clip.text, startTime: 0, endTime: clip.duration }],
                      style: {
                        fontFamily: 'Noto Sans KR',
                        fontSize: fontSize,
                        fontWeight: isPointSubtitle ? 800 : 500,  // 포인트 자막 더 굵게
                        color: '#FFFFFF',
                        backgroundColor: backgroundColor,
                        outlineColor: '#000000',
                        outlineWidth: isPointSubtitle ? 0 : 3,
                        highlightColor: highlightColor,  // 포인트 자막용 글로우 색상
                        yPercent: yPercent,  // 정확한 Y 위치 (%)
                        maxCharsPerLine: isPointSubtitle ? 20 : 15,  // 줄바꿈용 최대 글자수
                        alignment: 'center' as const,
                        animation: animation as 'none' | 'fade' | 'typewriter' | 'word-by-word' | 'bounce' | 'word-highlight' | 'word-scale' | 'glow' | 'neon' | 'slide-up',
                      },
                    },
                    effects: subtitleEffects, // Subtitle animation for VFX display
                  });
                }
              }

              // 렌더링된 비디오가 있으면 다운로드 링크 제공
              const renderResult = (event as { render_result?: { success: boolean } }).render_result;
              const renderedVideo = (event.timeline_data as { rendered_video?: { url: string } }).rendered_video;
              if (renderResult?.success && renderedVideo?.url) {
                const videoUrl = renderedVideo.url;
                toast.success('숏츠 생성 완료!', {
                  description: `비디오가 렌더링되었습니다`,
                  action: {
                    label: '다운로드',
                    onClick: () => window.open(videoUrl, '_blank'),
                  },
                  duration: 10000,
                });
                console.log('[Shorts] 📥 Rendered video URL:', videoUrl);
              } else {
                toast.success('숏츠 생성 완료!', {
                  description: `${event.timeline_data.clips.length}개의 클립이 타임라인에 추가되었습니다`,
                });
              }
            }

            setShortsProgress(null);
            setShortsTopic('');
            setActiveFeature(null);
            break;

          case 'error':
            console.error('[Shorts] ❌ Error event received:', event.error);
            throw new Error(event.error || '알 수 없는 오류');

          default:
            console.warn('[Shorts] ⚠️ Unknown event type:', event.type);
        }
      }
      console.log('[Shorts] 📊 Total events received:', eventCount);
    } catch (error) {
      console.error('[Shorts] ❌ ========================================');
      console.error('[Shorts] ❌ Shorts generation FAILED');
      console.error('[Shorts] ❌ Error:', error);
      console.error('[Shorts] ❌ Error message:', error instanceof Error ? error.message : 'Unknown');
      console.error('[Shorts] ❌ Error stack:', error instanceof Error ? error.stack : 'N/A');
      toast.error('숏츠 생성 실패', {
        description: error instanceof Error ? error.message : '알 수 없는 오류',
      });
      setShortsProgress(null);
    } finally {
      console.log('[Shorts] 🏁 Generation process ended');
      console.log('[Shorts] ========================================');
      setIsProcessing(false);
      setProcessingFeature(null);
    }
  }, [shortsTopic, shortsStyle, shortsDuration, shortsVoice, shortsGenerateNarration, project, addClip, addMediaItem]);

  // Render feature detail view
  const renderFeatureDetail = () => {
    switch (activeFeature) {
      case 'shorts-gen':
        return (
          <div className="space-y-4">
            {/* Topic input */}
            <div>
              <label className="text-xs text-zinc-400 mb-2 block">주제 키워드</label>
              <input
                type="text"
                value={shortsTopic}
                onChange={(e) => setShortsTopic(e.target.value)}
                placeholder="예: 블랙홀, DNA, 피라미드..."
                className={cn(
                  'w-full px-3 py-2.5 rounded-xl text-sm',
                  glass.input,
                  'focus:outline-none focus:ring-1 focus:ring-amber-500/50'
                )}
              />
              <p className="text-xs text-zinc-500 mt-1">
                {project?.template === 'encyclopedia'
                  ? '웹에서 정보를 수집하여 영상을 기획합니다'
                  : '웹에서 정보를 수집하여 영상을 기획합니다'}
              </p>
            </div>

            {/* Style selector */}
            <div>
              <label className="text-xs text-zinc-400 mb-2 block">영상 스타일</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'educational', name: '교육적', desc: '정보 전달' },
                  { id: 'engaging', name: '몰입형', desc: '역동적' },
                  { id: 'dramatic', name: '드라마틱', desc: '극적 연출' },
                  { id: 'humorous', name: '유머러스', desc: '재미있게' },
                ].map((style) => (
                  <button
                    key={style.id}
                    onClick={() => setShortsStyle(style.id as typeof shortsStyle)}
                    className={cn(
                      'px-3 py-2 rounded-lg text-left transition-all',
                      shortsStyle === style.id
                        ? 'bg-amber-600/30 border border-amber-500/50'
                        : 'bg-white/5 border border-white/10 hover:border-white/20'
                    )}
                  >
                    <span className={cn(
                      'text-xs font-medium',
                      shortsStyle === style.id ? 'text-amber-300' : 'text-white'
                    )}>
                      {style.name}
                    </span>
                    <p className="text-xs text-zinc-500">{style.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Duration */}
            <div>
              <label className="text-xs text-zinc-400 mb-2 block">영상 길이: {shortsDuration}초</label>
              <input
                type="range"
                min="30"
                max="90"
                step="15"
                value={shortsDuration}
                onChange={(e) => setShortsDuration(Number(e.target.value))}
                className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer"
              />
              <div className="flex justify-between text-xs text-zinc-500 mt-1">
                <span>30초</span>
                <span>60초</span>
                <span>90초</span>
              </div>
            </div>

            {/* Narration options */}
            <div className={cn('p-3 rounded-xl', glass.card)}>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shortsGenerateNarration}
                  onChange={(e) => setShortsGenerateNarration(e.target.checked)}
                  className="w-4 h-4 rounded border-white/20 bg-white/10 text-amber-500 focus:ring-amber-500/50"
                />
                <span className="text-sm text-white">AI 나레이션 생성</span>
              </label>
              {shortsGenerateNarration && (
                <div className="mt-3 space-y-2">
                  {/* ElevenLabs 음성 (한국어 최적화) */}
                  <p className="text-xs text-zinc-400 mb-1">ElevenLabs 음성 (한국어)</p>
                  <div className="space-y-1">
                    {[
                      { id: 'teen_female_bright', name: '하늘', desc: '밝고 명랑한 10대 여성' },
                      { id: 'adult_female_announcer', name: '서연', desc: '또렷한 아나운서 스타일' },
                      { id: 'elder_male_serious', name: '민호', desc: '차분하고 신뢰감 있는 남성' },
                    ].map((voice) => (
                      <button
                        key={voice.id}
                        onClick={() => setShortsVoice(voice.id)}
                        className={cn(
                          'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-all',
                          shortsVoice === voice.id
                            ? 'bg-amber-600/30 border border-amber-500/50'
                            : 'bg-white/5 border border-transparent hover:border-white/10'
                        )}
                      >
                        <div className="flex-1 min-w-0">
                          <p className={cn(
                            'text-sm font-medium',
                            shortsVoice === voice.id ? 'text-amber-300' : 'text-white'
                          )}>
                            {voice.name}
                          </p>
                          <p className="text-[10px] text-zinc-500">{voice.desc}</p>
                        </div>
                        {shortsVoice === voice.id && (
                          <div className="w-1.5 h-1.5 bg-amber-400 rounded-full" />
                        )}
                      </button>
                    ))}
                  </div>

                  {/* OpenAI 음성 (영어 최적화) */}
                  <div className="pt-2 border-t border-white/5">
                    <p className="text-xs text-zinc-500 mb-1">OpenAI 음성 (영어)</p>
                    <div className="grid grid-cols-3 gap-1">
                      {['nova', 'alloy', 'echo', 'onyx', 'fable', 'shimmer'].map((voice) => (
                        <button
                          key={voice}
                          onClick={() => setShortsVoice(voice)}
                          className={cn(
                            'px-2 py-1 rounded text-[10px] capitalize transition-all',
                            shortsVoice === voice
                              ? 'bg-violet-600/30 text-violet-300'
                              : 'bg-white/5 text-zinc-500 hover:text-zinc-300'
                          )}
                        >
                          {voice}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Progress display */}
            {shortsProgress && (
              <div className={cn('p-4 rounded-xl', glass.card, 'border-amber-500/30')}>
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 flex items-center justify-center">
                    <Loader2 className="w-4 h-4 text-amber-400 animate-spin" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white font-medium truncate">
                      {shortsProgress.message}
                    </p>
                    {shortsProgress.scene && shortsProgress.totalScenes && (
                      <p className="text-xs text-zinc-400">
                        씬 {shortsProgress.scene} / {shortsProgress.totalScenes}
                      </p>
                    )}
                  </div>
                </div>

                {/* Progress steps */}
                <div className="space-y-2">
                  {[
                    { key: 'planning', label: '기획안 생성' },
                    { key: 'generating', label: '이미지/비디오 생성' },
                    { key: 'narration', label: '나레이션 생성' },
                  ].map((step) => {
                    const isComplete =
                      (step.key === 'planning' && ['plan_complete', 'generating', 'narration'].includes(shortsProgress.step)) ||
                      (step.key === 'generating' && shortsProgress.step === 'narration');
                    const isCurrent = shortsProgress.step === step.key ||
                      (step.key === 'generating' && shortsProgress.step === 'visual') ||
                      (step.key === 'narration' && shortsProgress.step === 'narration');

                    return (
                      <div key={step.key} className="flex items-center gap-2">
                        <div className={cn(
                          'w-5 h-5 rounded-full flex items-center justify-center',
                          isComplete ? 'bg-green-500/20' : isCurrent ? 'bg-amber-500/20' : 'bg-white/5'
                        )}>
                          {isComplete ? (
                            <Check className="w-3 h-3 text-green-400" />
                          ) : isCurrent ? (
                            <div className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                          ) : (
                            <div className="w-2 h-2 rounded-full bg-zinc-600" />
                          )}
                        </div>
                        <span className={cn(
                          'text-xs',
                          isComplete ? 'text-green-400' : isCurrent ? 'text-amber-300' : 'text-zinc-500'
                        )}>
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Generate button */}
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={handleGenerateShorts}
              disabled={isProcessing || !shortsTopic.trim()}
              className={cn(
                'w-full py-3 rounded-xl font-medium text-sm',
                'bg-gradient-to-r from-amber-500 to-orange-600',
                'disabled:opacity-50 disabled:cursor-not-allowed',
                'shadow-lg shadow-amber-500/25'
              )}
            >
              {isProcessing ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  생성 중...
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  <Clapperboard className="w-4 h-4" />
                  AI 숏츠 생성
                </span>
              )}
            </motion.button>

            {/* Info box */}
            <div className={cn('p-3 rounded-xl', glass.card, 'border-amber-500/10')}>
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs text-zinc-300 font-medium mb-1">생성 과정</p>
                  <p className="text-xs text-zinc-500">
                    {project?.template === 'encyclopedia'
                      ? '1. 웹에서 정보 수집 → 2. AI 기획안 작성 → 3. 이미지/비디오 생성 → 4. 나레이션 생성 → 5. 타임라인 자동 배치'
                      : '1. 웹에서 정보 수집 → 2. AI 기획안 작성 → 3. 이미지/비디오 생성 → 4. 나레이션 생성 → 5. 타임라인 자동 배치'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        );

      case 'image-gen':
        return (
          <div className="space-y-4">
            <textarea
              value={imagePrompt}
              onChange={(e) => setImagePrompt(e.target.value)}
              placeholder="생성할 이미지를 설명해주세요..."
              className={cn(
                'w-full h-24 px-3 py-2 rounded-xl text-sm resize-none',
                glass.input,
                'focus:outline-none focus:ring-1 focus:ring-violet-500/50'
              )}
            />

            {/* Model selector */}
            <div>
              <label className="text-xs text-zinc-400 mb-2 block">AI 모델</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'gemini', name: 'Gemini 3', desc: '고품질' },
                  { id: 'dalle', name: 'DALL-E 3', desc: '창의적' },
                  { id: 'flux', name: 'Flux Pro', desc: '빠른' },
                ].map((model) => (
                  <button
                    key={model.id}
                    onClick={() => setImageModel(model.id as 'gemini' | 'dalle' | 'flux')}
                    className={cn(
                      'px-3 py-2 rounded-lg text-left transition-all',
                      imageModel === model.id
                        ? 'bg-blue-600/30 border border-blue-500/50'
                        : 'bg-white/5 border border-white/10 hover:border-white/20'
                    )}
                  >
                    <span className={cn(
                      'text-xs font-medium block',
                      imageModel === model.id ? 'text-blue-300' : 'text-zinc-300'
                    )}>{model.name}</span>
                    <span className="text-xs text-zinc-500">{model.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Style selector */}
            <div>
              <label className="text-xs text-zinc-400 mb-2 block">스타일</label>
              <div className="grid grid-cols-3 gap-2">
                {['cinematic', 'anime', 'realistic', 'artistic', 'minimal', '3d'].map((style) => (
                  <button
                    key={style}
                    onClick={() => setImageStyle(style)}
                    className={cn(
                      'px-3 py-2 rounded-lg text-xs capitalize transition-all',
                      imageStyle === style
                        ? 'bg-violet-600/30 border border-violet-500/50 text-violet-300'
                        : 'bg-white/5 border border-white/10 text-zinc-400 hover:text-white hover:border-white/20'
                    )}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={handleGenerateImage}
              disabled={isProcessing || !imagePrompt.trim()}
              className={cn(
                'w-full py-3 rounded-xl font-medium text-sm',
                'bg-gradient-to-r from-blue-500 to-cyan-500',
                'disabled:opacity-50 disabled:cursor-not-allowed',
                'shadow-lg shadow-blue-500/25'
              )}
            >
              {isProcessing ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  생성 중...
                </span>
              ) : (
                `${imageModel === 'gemini' ? 'Gemini 3' : imageModel === 'dalle' ? 'DALL-E 3' : 'Flux'}로 이미지 생성`
              )}
            </motion.button>
          </div>
        );

      case 'video-gen':
        return (
          <div className="space-y-4">
            <textarea
              value={videoPrompt}
              onChange={(e) => setVideoPrompt(e.target.value)}
              placeholder="생성할 비디오를 설명해주세요..."
              className={cn(
                'w-full h-24 px-3 py-2 rounded-xl text-sm resize-none',
                glass.input,
                'focus:outline-none focus:ring-1 focus:ring-violet-500/50'
              )}
            />

            {/* Model selector */}
            <div>
              <label className="text-xs text-zinc-400 mb-2 block">AI 모델</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'veo', name: 'Veo 3.1', desc: 'Google 최신 모델', badge: '추천' },
                  { id: 'runway', name: 'Runway Gen-3', desc: '고품질 영상', badge: null },
                ].map((model) => (
                  <button
                    key={model.id}
                    onClick={() => setVideoModel(model.id as 'veo' | 'runway')}
                    className={cn(
                      'px-3 py-3 rounded-lg text-left transition-all relative',
                      videoModel === model.id
                        ? 'bg-violet-600/30 border border-violet-500/50'
                        : 'bg-white/5 border border-white/10 hover:border-white/20'
                    )}
                  >
                    {model.badge && (
                      <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded text-[10px] bg-violet-600 text-white">
                        {model.badge}
                      </span>
                    )}
                    <span className={cn(
                      'text-sm font-medium block',
                      videoModel === model.id ? 'text-violet-300' : 'text-zinc-300'
                    )}>{model.name}</span>
                    <span className="text-xs text-zinc-500">{model.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={handleGenerateVideo}
              disabled={isProcessing || !videoPrompt.trim()}
              className={cn(
                'w-full py-3 rounded-xl font-medium text-sm',
                'bg-gradient-to-r from-violet-500 to-fuchsia-500',
                'disabled:opacity-50 disabled:cursor-not-allowed',
                'shadow-lg shadow-violet-500/25'
              )}
            >
              {isProcessing ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  생성 중...
                </span>
              ) : (
                `${videoModel === 'veo' ? 'Veo 3.1' : 'Runway Gen-3'}로 비디오 생성`
              )}
            </motion.button>
          </div>
        );

      case 'tts':
        return (
          <div className="space-y-4">
            <textarea
              value={ttsText}
              onChange={(e) => setTtsText(e.target.value)}
              placeholder="음성으로 변환할 텍스트를 입력하세요..."
              className={cn(
                'w-full h-24 px-3 py-2 rounded-xl text-sm resize-none',
                glass.input,
                'focus:outline-none focus:ring-1 focus:ring-violet-500/50'
              )}
            />

            {/* Provider selector */}
            <div>
              <label className="text-xs text-zinc-400 mb-2 block">TTS Provider</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'openai', name: 'OpenAI', desc: 'TTS-1-HD' },
                  { id: 'elevenlabs', name: 'ElevenLabs', desc: '자연스러운 한국어' },
                ].map((provider) => (
                  <button
                    key={provider.id}
                    onClick={() => {
                      setTtsProvider(provider.id as 'openai' | 'elevenlabs');
                      // Reset voice when provider changes
                      if (provider.id === 'openai') {
                        setTtsVoice('nova');
                      } else {
                        setTtsVoice('uyVNoMrnUku1dZyVEXwD'); // 20대 여성 아나운서
                      }
                    }}
                    className={cn(
                      'px-3 py-2.5 rounded-lg text-left transition-all',
                      ttsProvider === provider.id
                        ? 'bg-rose-600/30 border border-rose-500/50'
                        : 'bg-white/5 border border-white/10 hover:border-white/20'
                    )}
                  >
                    <span className={cn(
                      'text-sm font-medium',
                      ttsProvider === provider.id ? 'text-rose-300' : 'text-zinc-300'
                    )}>{provider.name}</span>
                    <span className="block text-xs text-zinc-500">{provider.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Model selector (OpenAI only) */}
            {ttsProvider === 'openai' && (
              <div>
                <label className="text-xs text-zinc-400 mb-2 block">모델</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'tts-1', name: 'TTS-1', desc: '빠른 생성' },
                    { id: 'tts-1-hd', name: 'TTS-1-HD', desc: '고품질' },
                  ].map((model) => (
                    <button
                      key={model.id}
                      onClick={() => setTtsModel(model.id)}
                      className={cn(
                        'px-3 py-2 rounded-lg text-left transition-all',
                        ttsModel === model.id
                          ? 'bg-violet-600/30 border border-violet-500/50'
                          : 'bg-white/5 border border-white/10 hover:border-white/20'
                      )}
                    >
                      <span className={cn(
                        'text-xs font-medium',
                        ttsModel === model.id ? 'text-violet-300' : 'text-zinc-300'
                      )}>{model.name}</span>
                      <span className="block text-xs text-zinc-500">{model.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Voice selector */}
            <div>
              <label className="text-xs text-zinc-400 mb-2 block">음성</label>
              <div className={cn(
                'grid gap-2',
                ttsProvider === 'openai' ? 'grid-cols-3' : 'grid-cols-1'
              )}>
                {(ttsProvider === 'openai'
                  ? [
                    { id: 'alloy', name: 'Alloy', desc: '중성적' },
                    { id: 'echo', name: 'Echo', desc: '남성적' },
                    { id: 'fable', name: 'Fable', desc: '내레이션' },
                    { id: 'onyx', name: 'Onyx', desc: '권위있는' },
                    { id: 'nova', name: 'Nova', desc: '밝고 친근' },
                    { id: 'shimmer', name: 'Shimmer', desc: '부드러운' },
                  ]
                  : [
                    { id: 'B8gJV1IhpuegLxdpXFOE', name: '10대 여성', desc: '밝고 명랑' },
                    { id: 'NOpBlnGInO9m6vDvFkFC', name: '노인 남성', desc: '낮고 진지' },
                    { id: 'uyVNoMrnUku1dZyVEXwD', name: '20대 여성', desc: '아나운서 스타일' },
                  ]
                ).map((voice) => (
                  <button
                    key={voice.id}
                    onClick={() => setTtsVoice(voice.id)}
                    className={cn(
                      'px-3 py-2 rounded-lg text-left transition-all',
                      ttsVoice === voice.id
                        ? 'bg-violet-600/30 border border-violet-500/50'
                        : 'bg-white/5 border border-white/10 hover:border-white/20'
                    )}
                  >
                    <span className={cn(
                      'text-sm font-medium',
                      ttsVoice === voice.id ? 'text-violet-300' : 'text-zinc-300'
                    )}>{voice.name}</span>
                    <span className="block text-xs text-zinc-500">{voice.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={handleGenerateTTS}
              disabled={isProcessing || !ttsText.trim()}
              className={cn(
                'w-full py-3 rounded-xl font-medium text-sm',
                'bg-gradient-to-r from-rose-500 to-pink-600',
                'disabled:opacity-50 disabled:cursor-not-allowed',
                'shadow-lg shadow-rose-500/25'
              )}
            >
              {isProcessing ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  생성 중...
                </span>
              ) : (
                `${ttsProvider === 'openai' ? 'OpenAI' : 'ElevenLabs'}로 음성 생성`
              )}
            </motion.button>
          </div>
        );

      case 'auto-subtitle':
        return (
          <div className="space-y-4">
            <div className={cn(
              'p-4 rounded-xl',
              glass.card
            )}>
              <div className="flex items-center gap-3 mb-3">
                <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center', 'bg-gradient-to-br from-emerald-500 to-teal-600')}>
                  <MessageSquare className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h4 className="font-medium text-sm">Whisper 자동 자막</h4>
                  <p className="text-xs text-zinc-400">비디오의 음성을 텍스트로 변환</p>
                </div>
              </div>
              <ul className="text-xs text-zinc-400 space-y-1 ml-13">
                <li>• 다국어 자동 인식</li>
                <li>• 단어별 타임스탬프</li>
                <li>• 높은 정확도</li>
              </ul>
            </div>

            {/* LLM 맞춤법 교정 옵션 */}
            <div className={cn('p-3 rounded-xl', glass.card)}>
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-medium text-zinc-200">LLM 맞춤법 교정</h4>
                  <p className="text-xs text-zinc-500">GPT-5.2로 자동 교정</p>
                </div>
                <button
                  onClick={() => setAutoSubtitleUseLLM(!autoSubtitleUseLLM)}
                  className={cn(
                    'w-12 h-6 rounded-full transition-all relative',
                    autoSubtitleUseLLM
                      ? 'bg-emerald-600'
                      : 'bg-zinc-700'
                  )}
                >
                  <div
                    className={cn(
                      'w-5 h-5 rounded-full bg-white absolute top-0.5 transition-all',
                      autoSubtitleUseLLM ? 'left-6' : 'left-0.5'
                    )}
                  />
                </button>
              </div>
            </div>

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={handleGenerateSubtitles}
              disabled={isProcessing}
              className={cn(
                'w-full py-3 rounded-xl font-medium text-sm',
                'bg-gradient-to-r from-emerald-500 to-teal-600',
                'disabled:opacity-50 disabled:cursor-not-allowed',
                'shadow-lg shadow-emerald-500/25'
              )}
            >
              {isProcessing ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  분석 중...
                </span>
              ) : (
                '자막 생성 시작'
              )}
            </motion.button>
          </div>
        );

      case 'subtitle-correct':
        return (
          <div className="space-y-4">
            {/* 모드 선택 탭 */}
            <div className="flex bg-zinc-800/50 rounded-xl p-1">
              <button
                onClick={() => setSubtitleMode('correct')}
                className={cn(
                  'flex-1 py-2 rounded-lg text-sm font-medium transition-all',
                  subtitleMode === 'correct'
                    ? 'bg-lime-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                )}
              >
                맞춤법 교정
              </button>
              <button
                onClick={() => setSubtitleMode('translate')}
                className={cn(
                  'flex-1 py-2 rounded-lg text-sm font-medium transition-all',
                  subtitleMode === 'translate'
                    ? 'bg-blue-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                )}
              >
                번역
              </button>
            </div>

            {subtitleMode === 'correct' ? (
              /* 교정 모드 */
              <div className={cn('p-4 rounded-xl', glass.card)}>
                <div className="flex items-center gap-3 mb-3">
                  <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center', 'bg-gradient-to-br from-lime-500 to-green-600')}>
                    <Wand2 className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h4 className="font-medium text-sm">AI 자막 교정</h4>
                    <p className="text-xs text-zinc-400">GPT-5.2로 맞춤법/문법 교정</p>
                  </div>
                </div>
                <ul className="text-xs text-zinc-400 space-y-1">
                  <li>• 맞춤법 오류 자동 수정</li>
                  <li>• 문법 오류 교정</li>
                  <li>• 자연스러운 문장으로 개선</li>
                </ul>
              </div>
            ) : (
              /* 번역 모드 */
              <div className="space-y-3">
                <div className={cn('p-4 rounded-xl', glass.card)}>
                  <h4 className="font-medium text-sm mb-2">번역 대상 언어</h4>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'en', name: '영어', flag: '🇺🇸' },
                      { id: 'ja', name: '일본어', flag: '🇯🇵' },
                      { id: 'zh', name: '중국어', flag: '🇨🇳' },
                      { id: 'es', name: '스페인어', flag: '🇪🇸' },
                    ].map((lang) => (
                      <button
                        key={lang.id}
                        onClick={() => setTranslateLanguage(lang.id as 'en' | 'ja' | 'zh' | 'es')}
                        className={cn(
                          'px-3 py-2.5 rounded-lg text-left transition-all flex items-center gap-2',
                          translateLanguage === lang.id
                            ? 'bg-blue-600/30 border border-blue-500/50'
                            : 'bg-white/5 border border-white/10 hover:border-white/20'
                        )}
                      >
                        <span className="text-lg">{lang.flag}</span>
                        <span className={cn(
                          'text-sm',
                          translateLanguage === lang.id ? 'text-blue-300' : 'text-zinc-300'
                        )}>{lang.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 자막 선택 UI */}
            {(() => {
              const subtitleTrack = project?.tracks.find(t => t.type === 'subtitle');
              const subtitleClips = subtitleTrack?.clips || [];

              if (subtitleClips.length === 0) {
                return (
                  <div className={cn('p-4 rounded-xl text-center', glass.card)}>
                    <p className="text-sm text-zinc-400">자막이 없습니다</p>
                    <p className="text-xs text-zinc-500 mt-1">먼저 자막을 생성해주세요</p>
                  </div>
                );
              }

              const isAllSelected = selectedSubtitleIds.includes('all') || selectedSubtitleIds.length === subtitleClips.length;

              return (
                <div className={cn('p-4 rounded-xl', glass.card)}>
                  <h4 className="font-medium text-sm mb-3">
                    {subtitleMode === 'correct' ? '교정할 자막 선택' : '번역할 자막 선택'}
                  </h4>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {/* 전체 선택 */}
                    <button
                      onClick={() => {
                        if (isAllSelected) {
                          setSelectedSubtitleIds([]);
                        } else {
                          setSelectedSubtitleIds(['all']);
                        }
                      }}
                      className={cn(
                        'w-full px-3 py-2 rounded-lg text-left transition-all flex items-center gap-2',
                        isAllSelected
                          ? subtitleMode === 'correct'
                            ? 'bg-lime-600/30 border border-lime-500/50'
                            : 'bg-blue-600/30 border border-blue-500/50'
                          : 'bg-white/5 border border-white/10 hover:border-white/20'
                      )}
                    >
                      <div className={cn(
                        'w-4 h-4 rounded border flex items-center justify-center',
                        isAllSelected
                          ? subtitleMode === 'correct' ? 'bg-lime-500 border-lime-500' : 'bg-blue-500 border-blue-500'
                          : 'border-zinc-500'
                      )}>
                        {isAllSelected && <Check className="w-3 h-3 text-white" />}
                      </div>
                      <span className={cn(
                        'text-sm font-medium',
                        isAllSelected
                          ? subtitleMode === 'correct' ? 'text-lime-300' : 'text-blue-300'
                          : 'text-zinc-300'
                      )}>전체 선택 ({subtitleClips.length}개)</span>
                    </button>

                    {/* 개별 자막 목록 */}
                    {subtitleClips.map((clip, index) => {
                      const subtitleData = clip.data as { text?: string };
                      const isSelected = isAllSelected || selectedSubtitleIds.includes(clip.id);
                      const displayText = subtitleData.text || `자막 ${index + 1}`;
                      const truncatedText = displayText.length > 30 ? displayText.slice(0, 30) + '...' : displayText;

                      return (
                        <button
                          key={clip.id}
                          onClick={() => {
                            if (selectedSubtitleIds.includes('all')) {
                              // 전체 선택 상태에서 개별 클릭 -> 해당 것만 제외
                              const allIds = subtitleClips.map(c => c.id).filter(id => id !== clip.id);
                              setSelectedSubtitleIds(allIds);
                            } else if (isSelected) {
                              setSelectedSubtitleIds(prev => prev.filter(id => id !== clip.id));
                            } else {
                              setSelectedSubtitleIds(prev => [...prev, clip.id]);
                            }
                          }}
                          className={cn(
                            'w-full px-3 py-2 rounded-lg text-left transition-all flex items-center gap-2',
                            isSelected
                              ? subtitleMode === 'correct'
                                ? 'bg-lime-600/20 border border-lime-500/30'
                                : 'bg-blue-600/20 border border-blue-500/30'
                              : 'bg-white/5 border border-white/10 hover:border-white/20'
                          )}
                        >
                          <div className={cn(
                            'w-4 h-4 rounded border flex items-center justify-center flex-shrink-0',
                            isSelected
                              ? subtitleMode === 'correct' ? 'bg-lime-500 border-lime-500' : 'bg-blue-500 border-blue-500'
                              : 'border-zinc-500'
                          )}>
                            {isSelected && <Check className="w-3 h-3 text-white" />}
                          </div>
                          <span className={cn(
                            'text-xs truncate',
                            isSelected
                              ? subtitleMode === 'correct' ? 'text-lime-200' : 'text-blue-200'
                              : 'text-zinc-400'
                          )}>{truncatedText}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={async () => {
                const subtitleTrack = project?.tracks.find(t => t.type === 'subtitle');
                if (!subtitleTrack || subtitleTrack.clips.length === 0) {
                  toast.error('자막이 없습니다', { description: '먼저 자막을 생성해주세요' });
                  return;
                }

                // 선택된 자막 확인
                const isAllSelected = selectedSubtitleIds.includes('all');
                const targetClips = isAllSelected
                  ? subtitleTrack.clips
                  : subtitleTrack.clips.filter(clip => selectedSubtitleIds.includes(clip.id));

                if (targetClips.length === 0) {
                  toast.error('자막을 선택해주세요', { description: '처리할 자막을 선택해주세요' });
                  return;
                }

                setIsProcessing(true);
                setProcessingFeature('subtitle-correct');

                try {
                  let processedCount = 0;
                  const updateClip = useEditorStore.getState().updateClip;
                  const getClipById = useEditorStore.getState().getClipById;

                  for (const clip of targetClips) {
                    const subtitleData = clip.data as { text?: string; type: string };
                    if (!subtitleData.text) continue;

                    let newText = subtitleData.text;
                    if (subtitleMode === 'correct') {
                      const result = await llmApi.correctSubtitles(subtitleData.text);
                      newText = result.corrected_text;
                    } else {
                      const langMap = { en: 'English', ja: 'Japanese', zh: 'Chinese', es: 'Spanish' };
                      const result = await llmApi.translate(subtitleData.text, langMap[translateLanguage]);
                      newText = result.translated_text;
                    }

                    // Get fresh clip data right before update to avoid stale reference issues
                    const latestClip = getClipById(clip.id);
                    if (!latestClip) continue;

                    // updateClip을 사용하여 스토어 업데이트 (자막 클립만 처리하므로 타입 단언 사용)
                    updateClip(clip.id, {
                      data: {
                        ...latestClip.data,
                        text: newText,
                      } as typeof latestClip.data
                    });
                    processedCount++;
                  }

                  toast.success(
                    subtitleMode === 'correct' ? '자막 교정 완료!' : '자막 번역 완료!',
                    { description: `${processedCount}개 자막 처리됨` }
                  );
                  setSelectedSubtitleIds([]); // 선택 초기화
                  setActiveFeature(null);
                } catch (error) {
                  toast.error('처리 실패', {
                    description: error instanceof Error ? error.message : '알 수 없는 오류'
                  });
                } finally {
                  setIsProcessing(false);
                  setProcessingFeature(null);
                }
              }}
              disabled={isProcessing || (selectedSubtitleIds.length === 0)}
              className={cn(
                'w-full py-3 rounded-xl font-medium text-sm',
                subtitleMode === 'correct'
                  ? 'bg-gradient-to-r from-lime-500 to-green-600'
                  : 'bg-gradient-to-r from-blue-500 to-indigo-600',
                'disabled:opacity-50 disabled:cursor-not-allowed',
                'shadow-lg',
                subtitleMode === 'correct' ? 'shadow-lime-500/25' : 'shadow-blue-500/25'
              )}
            >
              {isProcessing ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {subtitleMode === 'correct' ? '교정 중...' : '번역 중...'}
                </span>
              ) : (
                (() => {
                  const count = selectedSubtitleIds.includes('all')
                    ? project?.tracks.find(t => t.type === 'subtitle')?.clips.length || 0
                    : selectedSubtitleIds.length;
                  const langName = translateLanguage === 'en' ? '영어' : translateLanguage === 'ja' ? '일본어' : translateLanguage === 'zh' ? '중국어' : '스페인어';
                  return subtitleMode === 'correct'
                    ? `선택한 자막 교정 (${count}개)`
                    : `선택한 자막 ${langName}로 번역 (${count}개)`;
                })()
              )}
            </motion.button>
          </div>
        );

      case 'highlight-extract':
        return (
          <div className="space-y-4">
            {/* 입력 방식 선택 */}
            <div className="flex bg-zinc-800/50 rounded-xl p-1">
              <button
                onClick={() => setHighlightInputMode('upload')}
                className={cn(
                  'flex-1 py-2 rounded-lg text-sm font-medium transition-all flex items-center justify-center gap-2',
                  highlightInputMode === 'upload'
                    ? 'bg-cyan-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                )}
              >
                <Upload className="w-4 h-4" />
                파일 업로드
              </button>
              <button
                onClick={() => setHighlightInputMode('url')}
                className={cn(
                  'flex-1 py-2 rounded-lg text-sm font-medium transition-all flex items-center justify-center gap-2',
                  highlightInputMode === 'url'
                    ? 'bg-cyan-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                )}
              >
                <Link2 className="w-4 h-4" />
                URL 입력
              </button>
            </div>

            {highlightInputMode === 'upload' ? (
              <div
                onClick={() => document.getElementById('highlight-video-upload')?.click()}
                className={cn(
                  'border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all',
                  highlightVideoFile
                    ? 'border-cyan-500/50 bg-cyan-500/10'
                    : 'border-zinc-600 hover:border-cyan-500/30 hover:bg-white/5'
                )}
              >
                <input
                  id="highlight-video-upload"
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setHighlightVideoFile(file);
                      setHighlightVideoUrl('');
                    }
                  }}
                />
                {highlightVideoFile ? (
                  <div className="space-y-2">
                    <div className="w-12 h-12 rounded-full bg-cyan-500/20 flex items-center justify-center mx-auto">
                      <Check className="w-6 h-6 text-cyan-400" />
                    </div>
                    <p className="text-sm text-cyan-300 font-medium">{highlightVideoFile.name}</p>
                    <p className="text-xs text-zinc-500">
                      {(highlightVideoFile.size / (1024 * 1024)).toFixed(1)} MB
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Upload className="w-8 h-8 text-zinc-500 mx-auto" />
                    <p className="text-sm text-zinc-400">클릭하여 영상 파일 업로드</p>
                    <p className="text-xs text-zinc-600">MP4, MOV, WebM 지원</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <input
                  type="url"
                  value={highlightVideoUrl}
                  onChange={(e) => {
                    setHighlightVideoUrl(e.target.value);
                    setHighlightVideoFile(null);
                  }}
                  placeholder="영상 URL을 입력하세요 (YouTube, Vimeo 등)"
                  className={cn(
                    'w-full px-4 py-3 rounded-xl text-sm',
                    'bg-zinc-800/50 border border-white/10',
                    'focus:outline-none focus:border-cyan-500/50',
                    'placeholder:text-zinc-600'
                  )}
                />
                <p className="text-xs text-zinc-500 px-1">
                  YouTube, Vimeo, 직접 영상 URL 지원
                </p>
              </div>
            )}

            {/* 설정 */}
            <div className={cn('p-4 rounded-xl space-y-4', glass.card)}>
              <h4 className="font-medium text-sm text-zinc-300">추출 설정</h4>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-400">추출할 클립 수</span>
                  <select
                    value={highlightNumShorts}
                    onChange={(e) => setHighlightNumShorts(Number(e.target.value))}
                    className="bg-zinc-700 border border-white/10 rounded-lg px-3 py-1.5 text-sm"
                  >
                    {[1, 2, 3, 5].map(n => (
                      <option key={n} value={n}>{n}개</option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-400">목표 길이</span>
                  <select
                    value={highlightTargetDuration}
                    onChange={(e) => setHighlightTargetDuration(Number(e.target.value))}
                    className="bg-zinc-700 border border-white/10 rounded-lg px-3 py-1.5 text-sm"
                  >
                    <option value={30}>30초</option>
                    <option value={60}>60초 (권장)</option>
                    <option value={90}>90초</option>
                    <option value={120}>2분</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-400">콘텐츠 스타일</span>
                  <select
                    value={highlightStyle}
                    onChange={(e) => setHighlightStyle(e.target.value as 'engaging' | 'dramatic' | 'humorous' | 'educational')}
                    className="bg-zinc-700 border border-white/10 rounded-lg px-3 py-1.5 text-sm"
                  >
                    <option value="engaging">몰입형 (기본)</option>
                    <option value="dramatic">드라마틱</option>
                    <option value="humorous">유머러스</option>
                    <option value="educational">교육적</option>
                  </select>
                </div>
              </div>

              <p className="text-xs text-zinc-500 border-t border-white/5 pt-3">
                AI가 후킹 요소, 스토리 구조, 자막을 자동 생성합니다
              </p>
            </div>

            {/* 진행 상태 */}
            {highlightProgress && (
              <div className={cn('p-4 rounded-xl', glass.card)}>
                <div className="flex items-center gap-3">
                  <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" />
                  <div>
                    <p className="text-sm font-medium text-white">{highlightProgress.step}</p>
                    <p className="text-xs text-zinc-400">{highlightProgress.message}</p>
                  </div>
                </div>
              </div>
            )}

            {/* 결과 표시 */}
            {highlightResults && highlightResults.length > 0 && (
              <div className={cn('p-4 rounded-xl space-y-3', glass.card)}>
                <h4 className="font-medium text-sm text-cyan-300">
                  추출된 하이라이트 ({highlightResults.length}개)
                </h4>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {highlightResults.map((highlight, index) => (
                    <div
                      key={index}
                      className="p-3 bg-white/5 rounded-lg border border-white/10"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs text-cyan-400 font-medium">클립 {index + 1}</span>
                        <span className="text-xs text-zinc-500">
                          {Math.floor(highlight.start)}초 - {Math.floor(highlight.end)}초
                          ({Math.floor(highlight.end - highlight.start)}초)
                        </span>
                      </div>
                      <p className="text-xs text-zinc-300 line-clamp-2">
                        {highlight.description || '하이라이트 구간'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={handleExtractHighlights}
              disabled={isProcessing || (!highlightVideoFile && !highlightVideoUrl.trim())}
              className={cn(
                'w-full py-3 rounded-xl font-medium text-sm',
                'bg-gradient-to-r from-cyan-500 to-sky-600',
                'disabled:opacity-50 disabled:cursor-not-allowed',
                'shadow-lg shadow-cyan-500/25'
              )}
            >
              {isProcessing ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  분석 중...
                </span>
              ) : (
                '하이라이트 추출 시작'
              )}
            </motion.button>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-white/5">
        <AnimatePresence mode="wait">
          {activeFeature ? (
            <motion.div
              key="detail-header"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              className="flex items-center gap-3"
            >
              <button
                onClick={handleBack}
                className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h2 className="font-semibold text-sm">
                  {AI_FEATURES.find(f => f.id === activeFeature)?.title}
                </h2>
                <p className="text-xs text-zinc-400">
                  {AI_FEATURES.find(f => f.id === activeFeature)?.description}
                </p>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="main-header"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              className="flex items-center gap-3"
            >
              <div className={cn(
                'w-9 h-9 rounded-xl flex items-center justify-center',
                'bg-gradient-to-br from-violet-500 to-purple-600',
                'shadow-lg shadow-violet-500/20' // Replaced glow.violet
              )}>
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <div>
                <h2 className="font-semibold text-sm">AI Command Center</h2>
                <p className="text-xs text-zinc-400">모든 AI 기능을 한 곳에서</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        <AnimatePresence mode="wait">
          {activeFeature ? (
            <motion.div
              key="feature-detail"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              {renderFeatureDetail()}
            </motion.div>
          ) : (
            <motion.div
              key="feature-grid"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              {/* Auto generation section - AI Shorts */}
              <div>
                <h3 className="text-xs text-zinc-500 uppercase tracking-wider mb-2 px-1">
                  자동 생성
                </h3>
                <div className="mb-4">
                  {AI_FEATURES.filter(f => f.category === 'auto').map((feature) => (
                    <motion.button
                      key={feature.id}
                      whileHover={{ scale: 1.01, y: -1 }}
                      whileTap={{ scale: 0.99 }}
                      onClick={() => handleFeatureClick(feature.id)}
                      disabled={processingFeature === feature.id}
                      className={cn(
                        'relative w-full p-4 rounded-xl text-left transition-all duration-200',
                        'bg-gradient-to-br from-amber-500/20 to-orange-600/10',
                        'border border-amber-500/30 hover:border-amber-500/50',
                        'hover:shadow-lg hover:shadow-amber-500/10',
                        'disabled:opacity-50 disabled:cursor-not-allowed',
                        'group'
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <div className={cn(
                          'w-12 h-12 rounded-xl flex items-center justify-center',
                          feature.gradient,
                          'shadow-lg',
                          'group-hover:scale-105 transition-transform duration-200'
                        )}>
                          {processingFeature === feature.id ? (
                            <Loader2 className="w-6 h-6 text-white animate-spin" />
                          ) : (
                            <feature.icon className="w-6 h-6 text-white" />
                          )}
                        </div>
                        <div className="flex-1">
                          <h3 className="font-semibold text-sm text-white mb-0.5">
                            {feature.title}
                          </h3>
                          <p className="text-xs text-zinc-400">
                            {feature.description}
                          </p>
                        </div>
                        <ChevronRight className="w-5 h-5 text-amber-400/50 group-hover:text-amber-400 transition-colors" />
                      </div>
                    </motion.button>
                  ))}
                </div>
              </div>

              {/* Generate section */}
              <div>
                <h3 className="text-xs text-zinc-500 uppercase tracking-wider mb-2 px-1">
                  생성
                </h3>
                <div className={bento.grid2}>
                  {AI_FEATURES.filter(f => f.category === 'generate').map((feature) => (
                    <AIFeatureCard
                      key={feature.id}
                      feature={feature}
                      onClick={() => handleFeatureClick(feature.id)}
                      isProcessing={processingFeature === feature.id}
                    />
                  ))}
                </div>
              </div>

              {/* Enhance section */}
              <div>
                <h3 className="text-xs text-zinc-500 uppercase tracking-wider mb-2 px-1">
                  향상
                </h3>
                <div className={bento.grid2}>
                  {AI_FEATURES.filter(f => f.category === 'enhance').map((feature) => (
                    <AIFeatureCard
                      key={feature.id}
                      feature={feature}
                      onClick={() => handleFeatureClick(feature.id)}
                      isProcessing={processingFeature === feature.id}
                    />
                  ))}
                </div>
              </div>

              {/* Extract section */}
              <div>
                <h3 className="text-xs text-zinc-500 uppercase tracking-wider mb-2 px-1">
                  추출
                </h3>
                <div className={bento.grid2}>
                  {AI_FEATURES.filter(f => f.category === 'extract').map((feature) => (
                    <AIFeatureCard
                      key={feature.id}
                      feature={feature}
                      onClick={() => handleFeatureClick(feature.id)}
                      isProcessing={processingFeature === feature.id}
                    />
                  ))}
                </div>
              </div>

              {/* Quick tips */}
              <div className={cn(
                'p-3 rounded-xl',
                glass.card,
                'border-violet-500/20'
              )}>
                <div className="flex items-start gap-2">
                  <Sparkles className="w-4 h-4 text-violet-400 mt-0.5" />
                  <div>
                    <p className="text-xs text-zinc-300 font-medium mb-1">Pro Tip</p>
                    <p className="text-xs text-zinc-500">
                      AI 이미지나 비디오 생성 시 상세한 프롬프트를 입력하면 더 좋은 결과를 얻을 수 있습니다.
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
