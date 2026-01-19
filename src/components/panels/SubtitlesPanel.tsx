import { useState, useCallback, useRef } from 'react';
import {
  Type,
  Wand2,
  Upload,
  Plus,
  Trash2,
  Play,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Loader2,
  CheckCircle,
  XCircle,
  X,
  Check,
  Edit3,
} from 'lucide-react';
import { useEditorStore } from '../../stores/editor-store';
import { cn } from '../../lib/utils';
import { transcriptionApi, llmApi } from '../../services/api';
import { toast } from 'sonner';
import type { SubtitleAnimation, SubtitleStyle } from '../../types';

const ANIMATION_PRESETS: { id: SubtitleAnimation; name: string; description: string; recommended?: string }[] = [
  { id: 'word-highlight', name: '하이라이트', description: '현재 말하는 단어를 강조 표시', recommended: '추천' },
  { id: 'word-scale', name: '팝업', description: '단어가 확대되며 강조', recommended: '짧은 자막' },
  { id: 'bounce', name: '바운스', description: '통통 튀는 애니메이션', recommended: '강조/질문' },
  { id: 'word-by-word', name: '순차 표시', description: '단어가 하나씩 나타남' },
  { id: 'typewriter', name: '타자기', description: '글자가 타이핑되듯 나타남' },
  { id: 'fade', name: '페이드', description: '부드럽게 나타났다 사라짐' },
  { id: 'none', name: '없음', description: '애니메이션 효과 없음' },
];

const FONT_PRESETS = [
  { name: '기본 (Noto Sans)', fontFamily: 'Noto Sans KR', description: '깔끔하고 가독성 좋은 기본 폰트' },
  { name: '유튜브 스타일', fontFamily: 'Black Han Sans', description: '임팩트 있는 유튜브 자막 스타일' },
  { name: '캐주얼', fontFamily: 'Jua', description: '친근하고 부드러운 느낌' },
  { name: '레트로', fontFamily: 'Do Hyeon', description: '복고풍 감성' },
  { name: '미래적', fontFamily: 'Gugi', description: '독특하고 미래적인 느낌' },
  { name: '강렬한', fontFamily: 'Gasoek One', description: '굵고 강렬한 임팩트' },
  { name: 'Inter', fontFamily: 'Inter', description: '모던한 산세리프' },
];

const COLOR_PRESETS = [
  '#FFFFFF',
  '#000000',
  '#FFFF00',
  '#FF0000',
  '#00FF00',
  '#0000FF',
  '#FF00FF',
  '#00FFFF',
];

export function SubtitlesPanel() {
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStatus, setGenerationStatus] = useState<'idle' | 'uploading' | 'transcribing' | 'processing' | 'done' | 'error'>('idle');
  const [selectedAnimation, setSelectedAnimation] = useState<SubtitleAnimation>('word-by-word');
  const [style, setStyle] = useState<SubtitleStyle>({
    fontFamily: 'Noto Sans KR',
    fontSize: 52,
    fontWeight: 700,
    color: '#FFFFFF',
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    strokeColor: '#000000',
    strokeWidth: 3,
    position: 'bottom',
    animation: 'word-highlight',
    highlightColor: '#FFD700',
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 수동 자막 입력 상태
  const [showManualInput, setShowManualInput] = useState(false);
  const [manualText, setManualText] = useState('');
  const [manualDuration, setManualDuration] = useState(3);

  // 자막 편집 상태
  const [editingClipId, setEditingClipId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const project = useEditorStore((s) => s.project);
  const addClip = useEditorStore((s) => s.addClip);
  const removeClip = useEditorStore((s) => s.removeClip);
  const currentTime = useEditorStore((s) => s.currentTime);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);

  // Get subtitle track and video track
  const subtitleTrack = project?.tracks.find((t) => t.type === 'subtitle');
  const videoTrack = project?.tracks.find((t) => t.type === 'video');
  const subtitleClips = subtitleTrack?.clips || [];

  // Generate subtitles from audio/video using Whisper API
  const handleGenerateSubtitles = useCallback(async () => {
    // Check if there's a video clip to transcribe
    const videoClips = videoTrack?.clips || [];
    if (videoClips.length === 0) {
      toast.error('No video to transcribe', {
        description: 'Please add a video clip first to generate subtitles.',
      });
      return;
    }

    setIsGenerating(true);
    setGenerationStatus('uploading');

    try {
      // Get the first video clip's source file
      const firstVideoClip = videoClips[0];
      const videoData = firstVideoClip.data as any;
      const videoSrc = videoData?.src || videoData?.url;

      if (!videoSrc) {
        throw new Error('Video source not found');
      }

      setGenerationStatus('transcribing');
      toast.info('Transcribing audio...', {
        description: 'This may take a few minutes depending on the video length.',
      });

      // Fetch the video file and create a File object
      const response = await fetch(videoSrc);
      const blob = await response.blob();
      const file = new File([blob], 'video.mp4', { type: 'video/mp4' });

      // Call Whisper API
      const transcription = await transcriptionApi.transcribe(file, {
        language: 'auto',
        model: 'large',
        word_timestamps: true,
      });

      setGenerationStatus('processing');

      // Correct subtitles using LLM (optional)
      try {
        await llmApi.correctSubtitles(transcription.text);
        // correctedText could be used in future for enhanced subtitles
      } catch (e) {
        console.warn('Subtitle correction failed, using original text');
      }

      // Group words into segments and create subtitle clips
      if (subtitleTrack && transcription.words.length > 0) {
        // Group words into ~3-5 second segments
        const segments: Array<{
          text: string;
          words: typeof transcription.words;
          start: number;
          end: number;
        }> = [];

        let currentSegment: typeof segments[0] | null = null;
        const MAX_SEGMENT_DURATION = 4; // seconds
        const MAX_WORDS_PER_SEGMENT = 10;

        for (const word of transcription.words) {
          if (!currentSegment) {
            currentSegment = {
              text: word.text,
              words: [word],
              start: word.start,
              end: word.end,
            };
          } else {
            const wouldExceedDuration = word.end - currentSegment.start > MAX_SEGMENT_DURATION;
            const wouldExceedWords = currentSegment.words.length >= MAX_WORDS_PER_SEGMENT;
            const endsWithPunctuation = /[.!?]$/.test(currentSegment.text);

            if (wouldExceedDuration || wouldExceedWords || endsWithPunctuation) {
              segments.push(currentSegment);
              currentSegment = {
                text: word.text,
                words: [word],
                start: word.start,
                end: word.end,
              };
            } else {
              currentSegment.text += ' ' + word.text;
              currentSegment.words.push(word);
              currentSegment.end = word.end;
            }
          }
        }
        if (currentSegment) {
          segments.push(currentSegment);
        }

        // Add subtitle clips for each segment
        for (const segment of segments) {
          addClip(subtitleTrack.id, {
            type: 'subtitle',
            startTime: segment.start,
            duration: segment.end - segment.start,
            data: {
              type: 'subtitle',
              text: segment.text,
              words: segment.words.map(w => ({
                text: w.text,
                startTime: w.start - segment.start, // Relative to segment start
                endTime: w.end - segment.start,
              })),
              style,
              animation: selectedAnimation,
            },
          });
        }

        setGenerationStatus('done');
        toast.success('Subtitles generated!', {
          description: `Created ${segments.length} subtitle segments.`,
        });
      }
    } catch (error) {
      console.error('Failed to generate subtitles:', error);
      setGenerationStatus('error');
      toast.error('Failed to generate subtitles', {
        description: error instanceof Error ? error.message : 'Unknown error occurred',
      });
    } finally {
      setIsGenerating(false);
      setTimeout(() => setGenerationStatus('idle'), 3000);
    }
  }, [subtitleTrack, videoTrack, addClip, style, selectedAnimation]);

  // Generate subtitles from uploaded audio file
  const handleUploadAndGenerate = useCallback(async (file: File) => {
    if (!subtitleTrack) return;

    setIsGenerating(true);
    setGenerationStatus('transcribing');

    try {
      toast.info('Transcribing audio file...', {
        description: file.name,
      });

      const transcription = await transcriptionApi.transcribe(file, {
        language: 'auto',
        model: 'large',
        word_timestamps: true,
      });

      setGenerationStatus('processing');

      // Create subtitle segments from words
      if (transcription.words.length > 0) {
        const segments: Array<{
          text: string;
          words: typeof transcription.words;
          start: number;
          end: number;
        }> = [];

        let currentSegment: typeof segments[0] | null = null;
        const MAX_SEGMENT_DURATION = 4;
        const MAX_WORDS_PER_SEGMENT = 10;

        for (const word of transcription.words) {
          if (!currentSegment) {
            currentSegment = {
              text: word.text,
              words: [word],
              start: word.start,
              end: word.end,
            };
          } else {
            const wouldExceedDuration = word.end - currentSegment.start > MAX_SEGMENT_DURATION;
            const wouldExceedWords = currentSegment.words.length >= MAX_WORDS_PER_SEGMENT;
            const endsWithPunctuation = /[.!?]$/.test(currentSegment.text);

            if (wouldExceedDuration || wouldExceedWords || endsWithPunctuation) {
              segments.push(currentSegment);
              currentSegment = {
                text: word.text,
                words: [word],
                start: word.start,
                end: word.end,
              };
            } else {
              currentSegment.text += ' ' + word.text;
              currentSegment.words.push(word);
              currentSegment.end = word.end;
            }
          }
        }
        if (currentSegment) {
          segments.push(currentSegment);
        }

        for (const segment of segments) {
          addClip(subtitleTrack.id, {
            type: 'subtitle',
            startTime: segment.start,
            duration: segment.end - segment.start,
            data: {
              type: 'subtitle',
              text: segment.text,
              words: segment.words.map(w => ({
                text: w.text,
                startTime: w.start - segment.start,
                endTime: w.end - segment.start,
              })),
              style,
              animation: selectedAnimation,
            },
          });
        }

        setGenerationStatus('done');
        toast.success('Subtitles generated!', {
          description: `Created ${segments.length} subtitle segments.`,
        });
      }
    } catch (error) {
      console.error('Failed to generate subtitles:', error);
      setGenerationStatus('error');
      toast.error('Failed to transcribe audio', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setIsGenerating(false);
      setTimeout(() => setGenerationStatus('idle'), 3000);
    }
  }, [subtitleTrack, addClip, style, selectedAnimation]);

  // Add manual subtitle
  const handleAddSubtitle = useCallback(() => {
    if (!subtitleTrack) return;

    if (!manualText.trim()) {
      toast.error('자막 텍스트를 입력해주세요');
      return;
    }

    addClip(subtitleTrack.id, {
      type: 'subtitle',
      startTime: currentTime,
      duration: manualDuration,
      data: {
        type: 'subtitle',
        text: manualText.trim(),
        words: [{ text: manualText.trim(), startTime: 0, endTime: manualDuration }],
        style,
        animation: selectedAnimation,
      },
    });

    toast.success('자막이 추가되었습니다');
    setManualText('');
    setShowManualInput(false);
  }, [subtitleTrack, addClip, currentTime, style, manualText, manualDuration, selectedAnimation]);

  // Update subtitle text
  const handleUpdateSubtitle = useCallback((clipId: string, newText: string) => {
    const updateClip = useEditorStore.getState().updateClip;
    if (!newText.trim()) {
      toast.error('자막 텍스트를 입력해주세요');
      return;
    }

    const clip = subtitleClips.find(c => c.id === clipId);
    if (clip && clip.data.type === 'subtitle') {
      updateClip(clipId, {
        data: {
          ...clip.data,
          text: newText.trim(),
          words: [{ text: newText.trim(), startTime: 0, endTime: clip.duration }],
        },
      });
      toast.success('자막이 수정되었습니다');
    }
    setEditingClipId(null);
    setEditingText('');
  }, [subtitleClips]);

  // Delete subtitle
  const handleDeleteSubtitle = useCallback((clipId: string) => {
    removeClip(clipId);
    toast.success('Subtitle deleted');
  }, [removeClip]);

  // Get status icon
  const getStatusIcon = () => {
    switch (generationStatus) {
      case 'uploading':
      case 'transcribing':
      case 'processing':
        return <Loader2 className="w-4 h-4 animate-spin" />;
      case 'done':
        return <CheckCircle className="w-4 h-4 text-green-400" />;
      case 'error':
        return <XCircle className="w-4 h-4 text-red-400" />;
      default:
        return <Wand2 className="w-4 h-4" />;
    }
  };

  const getStatusText = () => {
    switch (generationStatus) {
      case 'uploading':
        return 'Uploading...';
      case 'transcribing':
        return 'Transcribing...';
      case 'processing':
        return 'Processing...';
      case 'done':
        return 'Complete!';
      case 'error':
        return 'Failed';
      default:
        return 'Auto-Generate Subtitles';
    }
  };

  return (
    <div className="h-full flex flex-col">
      {/* Hidden file input for audio upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,video/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            handleUploadAndGenerate(file);
          }
          e.target.value = '';
        }}
      />

      {/* Actions */}
      <div className="p-3 border-b border-zinc-800 space-y-2">
        <button
          onClick={handleGenerateSubtitles}
          disabled={isGenerating}
          className={cn(
            'w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg transition-colors',
            isGenerating
              ? 'bg-zinc-700 text-zinc-400 cursor-not-allowed'
              : generationStatus === 'done'
              ? 'bg-green-600 text-white'
              : generationStatus === 'error'
              ? 'bg-red-600 text-white'
              : 'bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white'
          )}
        >
          {getStatusIcon()}
          {getStatusText()}
        </button>

        <button
          onClick={() => setShowManualInput(!showManualInput)}
          className={cn(
            "w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-sm transition-colors",
            showManualInput
              ? "bg-violet-600/30 text-violet-300 border border-violet-500/50"
              : "bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
          )}
        >
          <Plus className="w-3.5 h-3.5" />
          수동 추가
        </button>

        {/* Manual subtitle input */}
        {showManualInput && (
          <div className="p-3 bg-zinc-800/50 rounded-lg border border-zinc-700 space-y-3">
            <div>
              <label className="text-xs text-zinc-400 mb-1 block">자막 텍스트</label>
              <textarea
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder="자막 내용을 입력하세요..."
                className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-lg text-sm text-white placeholder:text-zinc-500 resize-none focus:outline-none focus:border-violet-500"
                rows={2}
                autoFocus
              />
            </div>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <label className="text-xs text-zinc-400 mb-1 block">지속 시간</label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min="1"
                    max="10"
                    step="0.5"
                    value={manualDuration}
                    onChange={(e) => setManualDuration(Number(e.target.value))}
                    className="flex-1"
                  />
                  <span className="text-xs text-zinc-400 w-10">{manualDuration}초</span>
                </div>
              </div>
            </div>
            {/* 배경 스타일 선택 */}
            <div>
              <label className="text-xs text-zinc-400 mb-1.5 block">배경 스타일</label>
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  onClick={() => setStyle((s) => ({ ...s, backgroundColor: 'transparent' }))}
                  className={cn(
                    'px-2 py-1.5 rounded text-xs transition-colors border',
                    style.backgroundColor === 'transparent'
                      ? 'bg-violet-600/30 border-violet-500/50 text-violet-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-zinc-600'
                  )}
                >
                  없음
                </button>
                <button
                  onClick={() => setStyle((s) => ({ ...s, backgroundColor: 'rgba(0, 0, 0, 0.85)' }))}
                  className={cn(
                    'px-2 py-1.5 rounded text-xs transition-colors border',
                    style.backgroundColor?.includes('0, 0, 0')
                      ? 'bg-violet-600/30 border-violet-500/50 text-violet-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-zinc-600'
                  )}
                >
                  검정
                </button>
                <button
                  onClick={() => setStyle((s) => ({ ...s, backgroundColor: 'rgba(255, 255, 255, 0.9)' }))}
                  className={cn(
                    'px-2 py-1.5 rounded text-xs transition-colors border',
                    style.backgroundColor?.includes('255, 255, 255')
                      ? 'bg-violet-600/30 border-violet-500/50 text-violet-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-zinc-600'
                  )}
                >
                  흰색
                </button>
                <button
                  onClick={() => setStyle((s) => ({ ...s, backgroundColor: 'rgba(139, 92, 246, 0.85)' }))}
                  className={cn(
                    'px-2 py-1.5 rounded text-xs transition-colors border',
                    style.backgroundColor?.includes('139, 92, 246')
                      ? 'bg-violet-600/30 border-violet-500/50 text-violet-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-zinc-600'
                  )}
                >
                  보라
                </button>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setShowManualInput(false);
                  setManualText('');
                }}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-zinc-700 hover:bg-zinc-600 text-zinc-300 rounded-lg text-sm transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                취소
              </button>
              <button
                onClick={handleAddSubtitle}
                disabled={!manualText.trim()}
                className={cn(
                  "flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm transition-colors",
                  manualText.trim()
                    ? "bg-violet-600 hover:bg-violet-500 text-white"
                    : "bg-zinc-700 text-zinc-500 cursor-not-allowed"
                )}
              >
                <Check className="w-3.5 h-3.5" />
                추가 ({formatTime(currentTime)}~)
              </button>
            </div>
          </div>
        )}

        {/* Upload audio for transcription */}
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={isGenerating}
          className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 bg-zinc-800/50 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-300 rounded text-xs transition-colors"
        >
          <Upload className="w-3 h-3" />
          Upload audio/video file for transcription
        </button>
      </div>

      {/* Style Options - 전체 스크롤 영역 */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Animation Style */}
        <div>
          <p className="text-xs text-zinc-500 mb-2">애니메이션 효과</p>
          <div className="space-y-1">
            {ANIMATION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                onClick={() => {
                  setSelectedAnimation(preset.id);
                  setStyle((s) => ({ ...s, animation: preset.id }));
                }}
                className={cn(
                  'w-full flex items-center gap-2 p-2 rounded text-left transition-colors',
                  selectedAnimation === preset.id
                    ? 'bg-violet-600/20 border border-violet-500/50'
                    : 'bg-zinc-800/50 hover:bg-zinc-800 border border-transparent'
                )}
              >
                <Type className="w-4 h-4 shrink-0 text-zinc-400" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className={cn(
                      'text-sm font-medium',
                      selectedAnimation === preset.id ? 'text-violet-300' : 'text-white'
                    )}>
                      {preset.name}
                    </p>
                    {preset.recommended && (
                      <span className="px-1.5 py-0.5 text-[10px] font-medium bg-amber-500/20 text-amber-400 rounded">
                        {preset.recommended}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-500">{preset.description}</p>
                </div>
                {selectedAnimation === preset.id && (
                  <div className="w-2 h-2 bg-violet-500 rounded-full" />
                )}
              </button>
            ))}
          </div>
        </div>
        {/* Font */}
        <div>
          <p className="text-xs text-zinc-500 mb-2">폰트</p>
          <div className="space-y-1">
            {FONT_PRESETS.map((font) => (
              <button
                key={font.fontFamily}
                onClick={() => setStyle((s) => ({ ...s, fontFamily: font.fontFamily }))}
                className={cn(
                  'w-full flex items-center gap-2 p-2 rounded text-left transition-colors',
                  style.fontFamily === font.fontFamily
                    ? 'bg-violet-600/20 border border-violet-500/50'
                    : 'bg-zinc-800/50 hover:bg-zinc-800 border border-transparent'
                )}
              >
                <span
                  className="text-lg font-bold text-white"
                  style={{ fontFamily: font.fontFamily }}
                >
                  가나다
                </span>
                <div className="flex-1 min-w-0">
                  <p className={cn(
                    'text-sm',
                    style.fontFamily === font.fontFamily ? 'text-violet-300' : 'text-zinc-300'
                  )}>
                    {font.name}
                  </p>
                  <p className="text-xs text-zinc-500 truncate">{font.description}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Size */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs text-zinc-500">Size</p>
            <span className="text-xs text-zinc-400">{style.fontSize}px</span>
          </div>
          <input
            type="range"
            min="24"
            max="96"
            value={style.fontSize}
            onChange={(e) => setStyle((s) => ({ ...s, fontSize: Number(e.target.value) }))}
            className="w-full"
          />
        </div>

        {/* Text Style */}
        <div>
          <p className="text-xs text-zinc-500 mb-2">Text Style</p>
          <div className="flex gap-1">
            <button
              onClick={() =>
                setStyle((s) => ({
                  ...s,
                  fontWeight: s.fontWeight === 700 ? 400 : 700,
                }))
              }
              className={cn(
                'p-2 rounded transition-colors',
                style.fontWeight === 700 ? 'bg-zinc-700 text-white' : 'bg-zinc-800 text-zinc-400'
              )}
            >
              <Bold className="w-4 h-4" />
            </button>
            <button
              onClick={() =>
                setStyle((s) => ({
                  ...s,
                  fontStyle: s.fontStyle === 'italic' ? 'normal' : 'italic',
                }))
              }
              className={cn(
                'p-2 rounded transition-colors',
                style.fontStyle === 'italic' ? 'bg-zinc-700 text-white' : 'bg-zinc-800 text-zinc-400'
              )}
            >
              <Italic className="w-4 h-4" />
            </button>
            <div className="flex-1" />
            <button
              onClick={() => setStyle((s) => ({ ...s, textAlign: 'left' }))}
              className={cn(
                'p-2 rounded transition-colors',
                style.textAlign === 'left' ? 'bg-zinc-700 text-white' : 'bg-zinc-800 text-zinc-400'
              )}
            >
              <AlignLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setStyle((s) => ({ ...s, textAlign: 'center' }))}
              className={cn(
                'p-2 rounded transition-colors',
                (style.textAlign === 'center' || !style.textAlign)
                  ? 'bg-zinc-700 text-white'
                  : 'bg-zinc-800 text-zinc-400'
              )}
            >
              <AlignCenter className="w-4 h-4" />
            </button>
            <button
              onClick={() => setStyle((s) => ({ ...s, textAlign: 'right' }))}
              className={cn(
                'p-2 rounded transition-colors',
                style.textAlign === 'right' ? 'bg-zinc-700 text-white' : 'bg-zinc-800 text-zinc-400'
              )}
            >
              <AlignRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Colors */}
        <div>
          <p className="text-xs text-zinc-500 mb-2">Text Color</p>
          <div className="flex gap-1 flex-wrap">
            {COLOR_PRESETS.map((color) => (
              <button
                key={color}
                onClick={() => setStyle((s) => ({ ...s, color }))}
                className={cn(
                  'w-6 h-6 rounded border-2 transition-all',
                  style.color === color ? 'border-white scale-110' : 'border-transparent'
                )}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>

        {/* Highlight Color (for word-highlight animation) */}
        {selectedAnimation === 'word-highlight' && (
          <div>
            <p className="text-xs text-zinc-500 mb-2">Highlight Color</p>
            <div className="flex gap-1 flex-wrap">
              {COLOR_PRESETS.map((color) => (
                <button
                  key={color}
                  onClick={() => setStyle((s) => ({ ...s, highlightColor: color }))}
                  className={cn(
                    'w-6 h-6 rounded border-2 transition-all',
                    style.highlightColor === color ? 'border-white scale-110' : 'border-transparent'
                  )}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Background */}
        <div>
          <p className="text-xs text-zinc-500 mb-2">Background</p>
          <div className="flex gap-2">
            <button
              onClick={() => setStyle((s) => ({ ...s, backgroundColor: 'transparent' }))}
              className={cn(
                'flex-1 px-2 py-1.5 rounded text-sm transition-colors',
                style.backgroundColor === 'transparent'
                  ? 'bg-zinc-700 text-white'
                  : 'bg-zinc-800 text-zinc-400'
              )}
            >
              None
            </button>
            <button
              onClick={() => setStyle((s) => ({ ...s, backgroundColor: 'rgba(0, 0, 0, 0.8)' }))}
              className={cn(
                'flex-1 px-2 py-1.5 rounded text-sm transition-colors',
                style.backgroundColor?.includes('0, 0, 0') || style.backgroundColor === 'rgba(0,0,0,0.5)' || style.backgroundColor === 'rgba(0,0,0,0.8)'
                  ? 'bg-zinc-700 text-white'
                  : 'bg-zinc-800 text-zinc-400'
              )}
            >
              Dark
            </button>
            <button
              onClick={() => setStyle((s) => ({ ...s, backgroundColor: 'rgba(255, 255, 255, 0.8)' }))}
              className={cn(
                'flex-1 px-2 py-1.5 rounded text-sm transition-colors',
                style.backgroundColor?.includes('255, 255, 255') || style.backgroundColor === 'rgba(255,255,255,0.8)'
                  ? 'bg-zinc-700 text-white'
                  : 'bg-zinc-800 text-zinc-400'
              )}
            >
              Light
            </button>
          </div>
        </div>

        {/* Position */}
        <div>
          <p className="text-xs text-zinc-500 mb-2">Position</p>
          <div className="flex gap-2">
            {(['top', 'center', 'bottom'] as const).map((pos) => (
              <button
                key={pos}
                onClick={() => setStyle((s) => ({ ...s, position: pos }))}
                className={cn(
                  'flex-1 px-2 py-1.5 rounded text-sm capitalize transition-colors',
                  style.position === pos
                    ? 'bg-zinc-700 text-white'
                    : 'bg-zinc-800 text-zinc-400'
                )}
              >
                {pos}
              </button>
            ))}
          </div>
        </div>

        {/* Stroke */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs text-zinc-500">Stroke Width</p>
            <span className="text-xs text-zinc-400">{style.strokeWidth}px</span>
          </div>
          <input
            type="range"
            min="0"
            max="8"
            value={style.strokeWidth}
            onChange={(e) => setStyle((s) => ({ ...s, strokeWidth: Number(e.target.value) }))}
            className="w-full"
          />
        </div>
      </div>

      {/* Subtitle List */}
      <div className="border-t border-zinc-800">
        <div className="p-2 border-b border-zinc-800 flex items-center justify-between">
          <p className="text-xs text-zinc-500">
            자막 목록 ({subtitleClips.length})
          </p>
          {subtitleClips.length > 0 && (
            <button
              onClick={() => {
                if (confirm('모든 자막을 삭제하시겠습니까?')) {
                  subtitleClips.forEach(clip => removeClip(clip.id));
                  toast.success('모든 자막이 삭제되었습니다');
                }
              }}
              className="text-xs text-zinc-500 hover:text-red-400 transition-colors"
            >
              전체 삭제
            </button>
          )}
        </div>
        <div className="max-h-48 overflow-y-auto">
          {subtitleClips.length === 0 ? (
            <div className="p-4 text-center text-zinc-500 text-xs">
              자막이 없습니다. 자동 생성하거나 수동으로 추가하세요.
            </div>
          ) : (
            subtitleClips.map((clip) => (
              <div
                key={clip.id}
                className={cn(
                  "p-2 border-b border-zinc-800/50 transition-colors",
                  editingClipId === clip.id ? "bg-violet-600/10" : "hover:bg-zinc-800/50"
                )}
              >
                {editingClipId === clip.id ? (
                  // 편집 모드
                  <div className="space-y-2">
                    <textarea
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      className="w-full px-2 py-1.5 bg-zinc-900 border border-violet-500 rounded text-sm text-white resize-none focus:outline-none"
                      rows={2}
                      autoFocus
                    />
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => {
                          setEditingClipId(null);
                          setEditingText('');
                        }}
                        className="flex-1 flex items-center justify-center gap-1 px-2 py-1 bg-zinc-700 hover:bg-zinc-600 text-zinc-300 rounded text-xs transition-colors"
                      >
                        <X className="w-3 h-3" />
                        취소
                      </button>
                      <button
                        onClick={() => handleUpdateSubtitle(clip.id, editingText)}
                        className="flex-1 flex items-center justify-center gap-1 px-2 py-1 bg-violet-600 hover:bg-violet-500 text-white rounded text-xs transition-colors"
                      >
                        <Check className="w-3 h-3" />
                        저장
                      </button>
                    </div>
                  </div>
                ) : (
                  // 일반 모드
                  <div
                    onClick={() => setCurrentTime(clip.startTime)}
                    className="flex items-center gap-2 cursor-pointer group"
                  >
                    <Play className="w-3 h-3 text-zinc-500 shrink-0 group-hover:text-violet-400 transition-colors" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-white truncate">
                        {clip.data.type === 'subtitle' ? clip.data.text : 'Subtitle'}
                      </p>
                      <p className="text-xs text-zinc-500">
                        {formatTime(clip.startTime)} - {formatTime(clip.startTime + clip.duration)}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingClipId(clip.id);
                          setEditingText(clip.data.type === 'subtitle' ? clip.data.text : '');
                        }}
                        className="p-1 text-zinc-500 hover:text-violet-400"
                        title="편집"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSubtitle(clip.id);
                        }}
                        className="p-1 text-zinc-500 hover:text-red-400"
                        title="삭제"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
