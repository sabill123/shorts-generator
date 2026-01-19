import { useState, useRef, useCallback, useEffect } from 'react';
import { Volume2, Type, Image, Film, ZoomIn, Shuffle, MessageSquareText, Check, X, Lock } from 'lucide-react';
import { useEditorStore } from '../../stores/editor-store';
import { cn } from '../../lib/utils';
import type { Clip, Track, AudioClipData, SubtitleClipData } from '../../types';
import { getWaveformData, generateWaveformPath } from '../../utils/waveform';

interface TimelineClipProps {
  clip: Clip;
  track: Track;
  pixelsPerSecond: number;
  trackHeight?: number;
  onSnapLineShow?: (time: number | null) => void;
}

export function TimelineClip({ clip, track, pixelsPerSecond, trackHeight: _trackHeight, onSnapLineShow }: TimelineClipProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef({
    isDragging: false,
    dragType: null as 'move' | 'trim-start' | 'trim-end' | null,
    dragStartX: 0,
    originalStartTime: 0,
    originalDuration: 0,
  });

  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);
  const activeTool = useEditorStore((s) => s.activeTool);
  const selectClip = useEditorStore((s) => s.selectClip);
  const moveClip = useEditorStore((s) => s.moveClip);
  const trimClip = useEditorStore((s) => s.trimClip);
  const splitClip = useEditorStore((s) => s.splitClip);
  const updateClip = useEditorStore((s) => s.updateClip);
  const currentTime = useEditorStore((s) => s.currentTime);
  const pushSnapshot = useEditorStore((s) => s.pushSnapshot);

  // Suppress unused warnings - these will be used when drag functionality is implemented
  void moveClip;
  void trimClip;
  void pushSnapshot;

  const [isDragging, setIsDragging] = useState(false);
  const [dragType, setDragType] = useState<'move' | 'trim-start' | 'trim-end' | null>(null);
  void dragType; // Will be used for drag type indicator

  // 자막 편집 상태
  const [isEditingText, setIsEditingText] = useState(false);
  const [editText, setEditText] = useState('');
  const editInputRef = useRef<HTMLTextAreaElement>(null);

  const isSelected = selectedClipIds.includes(clip.id);
  const left = clip.startTime * pixelsPerSecond;
  const width = clip.duration * pixelsPerSecond;

  // Pro colors (Final Cut / Premiere style)
  const clipStyles: Record<Clip['type'], { bg: string; border: string; header: string }> = {
    video: { bg: 'bg-blue-900/40', border: 'border-blue-500/50', header: 'bg-blue-600' },
    audio: { bg: 'bg-teal-900/40', border: 'border-teal-500/50', header: 'bg-teal-600' },
    subtitle: { bg: 'bg-indigo-900/40', border: 'border-indigo-500/50', header: 'bg-indigo-600' },
    image: { bg: 'bg-purple-900/40', border: 'border-purple-500/50', header: 'bg-purple-600' },
    text: { bg: 'bg-amber-900/40', border: 'border-amber-500/50', header: 'bg-amber-600' },
    shape: { bg: 'bg-rose-900/40', border: 'border-rose-500/50', header: 'bg-rose-600' },
  };

  const clipIcons: Record<Clip['type'], React.ReactNode> = {
    video: <Film className="w-3 h-3" />,
    audio: <Volume2 className="w-3 h-3" />,
    subtitle: <Type className="w-3 h-3" />,
    image: <Image className="w-3 h-3" />,
    text: <Type className="w-3 h-3" />,
    shape: <span className="text-xs">⬡</span>,
  };

  // Special Opening/Closing styles
  const isSpecial = clip.isOpening || clip.isClosing;
  const specialStyle = {
    bg: 'bg-slate-800',
    border: 'border-slate-500',
    header: 'bg-slate-600',
    text: 'text-slate-200'
  };

  const style = isSpecial ? specialStyle : clipStyles[clip.type];

  // Disable interactions for special clips
  const isLocked = track.locked || isSpecial;

  // Handle click
  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();

    if (isEditingText) return;

    if (activeTool === 'cut') {
      // Split clip at current time if playhead is within clip
      if (currentTime > clip.startTime && currentTime < clip.startTime + clip.duration) {
        splitClip(clip.id, currentTime);
      }
      return;
    }

    selectClip(clip.id, e.shiftKey || e.metaKey);
  };

  // Handle double click - 자막 텍스트 편집
  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();

    // 자막 클립만 편집 가능
    if (clip.type !== 'subtitle' || clip.data.type !== 'subtitle') return;
    if (isLocked) return;

    const subtitleData = clip.data as SubtitleClipData;
    setEditText(subtitleData.text || '');
    setIsEditingText(true);

    // 포커스 설정
    setTimeout(() => {
      editInputRef.current?.focus();
      editInputRef.current?.select();
    }, 50);
  };

  // 자막 텍스트 저장
  const handleSaveText = () => {
    if (clip.type !== 'subtitle' || clip.data.type !== 'subtitle') return;

    const newData: SubtitleClipData = {
      ...clip.data as SubtitleClipData,
      text: editText.trim(),
    };

    updateClip(clip.id, { data: newData });
    setIsEditingText(false);
  };

  // 자막 편집 취소
  const handleCancelEdit = () => {
    setIsEditingText(false);
    setEditText('');
  };

  // 키보드 이벤트 처리
  const handleEditKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSaveText();
    } else if (e.key === 'Escape') {
      handleCancelEdit();
    }
  };

  // Handle drag start
  const handleMouseDown = (e: React.MouseEvent, type: 'move' | 'trim-start' | 'trim-end') => {
    if (isLocked) return;
    e.stopPropagation();
    e.preventDefault();

    dragStateRef.current = {
      isDragging: true,
      dragType: type,
      dragStartX: e.clientX,
      originalStartTime: clip.startTime,
      originalDuration: clip.duration,
    };

    setIsDragging(true);
    setDragType(type);

    // Add global listeners
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Handle drag with snap support
  const handleMouseMove = useCallback((e: MouseEvent) => {
    const state = dragStateRef.current;
    if (!state.isDragging || !state.dragType) return;

    const deltaX = e.clientX - state.dragStartX;
    const deltaTime = deltaX / pixelsPerSecond;
    const store = useEditorStore.getState();

    // Check for ripple mode (Alt key held)
    const isRippleMode = e.altKey;

    if (state.dragType === 'move') {
      let newStartTime = Math.max(0, state.originalStartTime + deltaTime);

      // Apply snap if enabled
      const snappedTime = store.getSnapPoint(newStartTime, clip.id);
      if (snappedTime !== newStartTime) {
        newStartTime = snappedTime;
        // Show snap line feedback
        if (onSnapLineShow) onSnapLineShow(snappedTime);
      } else {
        if (onSnapLineShow) onSnapLineShow(null);
      }

      store.moveClip(clip.id, track.id, newStartTime);
    } else if (state.dragType === 'trim-start') {
      let newStartTime = Math.max(0, state.originalStartTime + deltaTime);
      const maxStartTime = state.originalStartTime + state.originalDuration - 0.1;
      newStartTime = Math.min(newStartTime, maxStartTime);

      // Apply snap to trim point
      const snappedTime = store.getSnapPoint(newStartTime, clip.id);
      if (snappedTime !== newStartTime && snappedTime <= maxStartTime) {
        newStartTime = snappedTime;
        if (onSnapLineShow) onSnapLineShow(snappedTime);
      } else {
        if (onSnapLineShow) onSnapLineShow(null);
      }

      // Ripple trim: shift all subsequent clips
      if (isRippleMode) {
        // TODO: Implement ripple trim - timeDelta for shifting subsequent clips
        const _timeDelta = newStartTime - clip.startTime;
        void _timeDelta; // Future use
        store.trimClip(clip.id, 'start', newStartTime);
      } else {
        store.trimClip(clip.id, 'start', newStartTime);
      }
    } else if (state.dragType === 'trim-end') {
      let newEndTime = state.originalStartTime + state.originalDuration + deltaTime;
      const minEndTime = state.originalStartTime + 0.1;
      newEndTime = Math.max(newEndTime, minEndTime);

      // Apply snap to trim end point
      const snappedTime = store.getSnapPoint(newEndTime, clip.id);
      if (snappedTime !== newEndTime && snappedTime >= minEndTime) {
        newEndTime = snappedTime;
        if (onSnapLineShow) onSnapLineShow(snappedTime);
      } else {
        if (onSnapLineShow) onSnapLineShow(null);
      }

      store.trimClip(clip.id, 'end', newEndTime);
    }
  }, [clip.id, track.id, pixelsPerSecond, onSnapLineShow]);

  // Handle drag end
  const handleMouseUp = useCallback(() => {
    dragStateRef.current.isDragging = false;
    dragStateRef.current.dragType = null;
    setIsDragging(false);
    setDragType(null);
    // Hide snap line when drag ends
    if (onSnapLineShow) onSnapLineShow(null);
    window.removeEventListener('mousemove', handleMouseMove);
    window.removeEventListener('mouseup', handleMouseUp);
  }, [handleMouseMove, onSnapLineShow]);

  // Cleanup event listeners on unmount
  useEffect(() => {
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  // Get clip label
  const getClipLabel = () => {
    if (clip.isOpening) return '🎬 Opening Sequence';
    if (clip.isClosing) return '🎬 Closing Sequence';

    if (clip.type === 'subtitle' && clip.data.type === 'subtitle') {
      return clip.data.text?.slice(0, 30) || 'Subtitle';
    }
    if (clip.type === 'video' && clip.data.type === 'video') {
      return clip.data.name || 'Video';
    }
    if (clip.type === 'audio' && clip.data.type === 'audio') {
      return clip.data.name || 'Audio';
    }
    if (clip.type === 'image' && clip.data.type === 'image') {
      return clip.data.name || 'Image';
    }
    return clip.type.charAt(0).toUpperCase() + clip.type.slice(1);
  };

  // Render thumbnail for video/image clips
  const renderThumbnail = () => {
    if (clip.type === 'video' && clip.data.type === 'video' && clip.data.thumbnailUrl) {
      return (
        <div
          className="absolute inset-0 bg-cover bg-center opacity-50 transition-opacity group-hover:opacity-40"
          style={{ backgroundImage: `url(${clip.data.thumbnailUrl})` }}
        />
      );
    }
    if (clip.type === 'image' && clip.data.type === 'image' && clip.data.url) {
      return (
        <div
          className="absolute inset-0 bg-cover bg-center opacity-50 transition-opacity group-hover:opacity-40"
          style={{ backgroundImage: `url(${clip.data.url})` }}
        />
      );
    }
    return null;
  };

  // Waveform state
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [waveformLoading, setWaveformLoading] = useState(false);

  // Load waveform data for audio clips
  useEffect(() => {
    if (clip.type !== 'audio' || clip.data.type !== 'audio') return;

    const audioData = clip.data as AudioClipData;

    // Check if we have cached waveform data
    if (audioData.waveform && audioData.waveform.length > 0) {
      setWaveformPeaks(audioData.waveform);
      return;
    }

    // Analyze audio and generate waveform
    if (audioData.src) {
      setWaveformLoading(true);
      getWaveformData(audioData.src, false)
        .then(data => {
          setWaveformPeaks(data.peaks);
        })
        .catch(err => {
          console.warn('Failed to load waveform:', err);
          // Generate placeholder peaks
          setWaveformPeaks(Array.from({ length: 100 }, () => Math.random() * 0.8 + 0.1));
        })
        .finally(() => setWaveformLoading(false));
    }
  }, [clip.id, clip.type, clip.data]);

  // Render waveform for audio clips
  const renderWaveform = () => {
    if (clip.type !== 'audio' || clip.data.type !== 'audio') return null;

    if (waveformLoading) {
      return (
        <div className="absolute inset-0 flex items-center justify-center opacity-30">
          <div className="w-4 h-4 border-2 border-white/50 border-t-transparent rounded-full animate-spin" />
        </div>
      );
    }

    if (waveformPeaks.length > 0) {
      const path = generateWaveformPath(waveformPeaks, 200, 30, { mirror: true });
      return (
        <div className="absolute inset-0 flex items-center justify-center opacity-40">
          <svg viewBox="0 0 200 30" className="w-full h-full" preserveAspectRatio="none">
            <path d={path} fill="currentColor" />
          </svg>
        </div>
      );
    }

    // Fallback placeholder waveform - use deterministic pattern based on clip id
    return (
      <div className="absolute inset-0 flex items-center justify-center opacity-30">
        <svg viewBox="0 0 100 20" className="w-full h-4">
          {Array.from({ length: 50 }).map((_, i) => {
            // Deterministic pseudo-random based on clip.id and index
            const seed = (clip.id.charCodeAt(i % clip.id.length) + i * 17) % 100;
            const height = (seed / 100) * 16 + 2;
            const y = 10 - height / 2;
            return (
              <rect
                key={i}
                x={i * 2}
                y={y}
                width={1}
                height={height}
                fill="currentColor"
              />
            );
          })}
        </svg>
      </div>
    );
  };

  // Render VFX effect indicators
  const renderEffectBadges = () => {
    const effects = clip.effects;
    if (!effects) return null;

    const badges: Array<{ icon: React.ReactNode; label: string; color: string }> = [];

    // Ken Burns effect
    if (effects.kenBurns?.enabled) {
      const dirLabel = {
        'zoom_in': '줌인',
        'zoom_out': '줌아웃',
        'pan_left': '←',
        'pan_right': '→',
        'pan_up': '↑',
        'pan_down': '↓',
      }[effects.kenBurns.direction] || 'KB';
      badges.push({
        icon: <ZoomIn className="w-2.5 h-2.5" />,
        label: dirLabel,
        color: 'bg-cyan-500/80',
      });
    }

    // Scene transition effect
    if (effects.sceneTransition && effects.sceneTransition !== 'none' && effects.sceneTransition !== 'cut') {
      badges.push({
        icon: <Shuffle className="w-2.5 h-2.5" />,
        label: effects.sceneTransition,
        color: 'bg-violet-500/80',
      });
    }

    // Subtitle animation effect
    if (effects.subtitleAnimation && effects.subtitleAnimation !== 'none') {
      badges.push({
        icon: <MessageSquareText className="w-2.5 h-2.5" />,
        label: effects.subtitleAnimation,
        color: 'bg-amber-500/80',
      });
    }

    if (badges.length === 0) return null;

    return (
      <div className="absolute top-0.5 right-4 flex gap-0.5 z-30 pointer-events-none">
        {badges.map((badge, idx) => (
          <div
            key={idx}
            className={cn(
              'flex items-center gap-0.5 px-1 py-0.5 rounded text-[8px] text-white font-medium shadow-sm',
              badge.color
            )}
            title={`효과: ${badge.label}`}
          >
            {badge.icon}
            {width > 100 && <span>{badge.label}</span>}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      className={cn(
        'absolute top-[1px] bottom-[1px] rounded-[2px] transition-all overflow-hidden border-l border-r group',
        style.bg,
        style.border,
        isSelected ? 'ring-2 ring-white z-10 shadow-lg' : 'hover:brightness-110 shadow-sm',
        isDragging && 'opacity-60 grayscale',
        isLocked && 'opacity-75 cursor-not-allowed',
        isEditingText && 'ring-2 ring-yellow-400 z-50'
      )}
      style={{ left, width: Math.max(width, 10) }}
      onClick={!isLocked ? handleClick : undefined}
      onDoubleClick={!isLocked ? handleDoubleClick : undefined}
      onMouseDown={(e) => !isEditingText && !isLocked && handleMouseDown(e, 'move')}
    >
      {/* Background Media */}
      {!isSpecial && renderThumbnail()}

      {/* Clip Header Bar (Professional Look) */}
      <div className={cn('absolute top-0 left-0 right-0 h-4 flex items-center px-1 gap-1 z-20 transition-colors', style.header)}>
        {/* Icon */}
        <span className="text-white/90 shrink-0 opacity-80">
          {clipIcons[clip.type]}
        </span>

        {/* Label */}
        {width > 30 && (
          <span className="text-[9px] font-semibold text-white truncate leading-none tracking-tight">
            {getClipLabel()}
          </span>
        )}

        {isLocked && <Lock className="w-2 h-2 ml-auto text-white/50" />}
      </div>

      {/* Content Area (Waveform, etc) */}
      <div className="absolute top-4 bottom-0 left-0 right-0 z-10">
        {!isSpecial && renderWaveform()}
      </div>

      {/* VFX Effect Badges */}
      {!isSpecial && renderEffectBadges()}

      {/* 자막 편집 모드 */}
      {isEditingText && clip.type === 'subtitle' ? (
        <div className="absolute inset-0 z-40 flex items-center p-1 bg-gray-900/95 mt-4">
          <textarea
            ref={editInputRef}
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onKeyDown={handleEditKeyDown}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            className="flex-1 h-full bg-transparent text-white text-xs resize-none focus:outline-none px-1 font-mono leading-tight"
            placeholder="Subtitle text..."
          />
          <div className="flex flex-col gap-0.5 ml-1">
            <button
              onClick={(e) => { e.stopPropagation(); handleSaveText(); }}
              className="p-0.5 bg-green-600 hover:bg-green-500 rounded-sm transition-colors"
              title="Save (Enter)"
            >
              <Check className="w-3 h-3 text-white" />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); handleCancelEdit(); }}
              className="p-0.5 bg-red-600 hover:bg-red-500 rounded-sm transition-colors"
              title="Cancel (Esc)"
            >
              <X className="w-3 h-3 text-white" />
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Trim Handles - Only if not locked */}
          {!isLocked && (
            <>
              {/* Left Trim Handle */}
              <div
                className={cn(
                  'absolute left-0 top-0 bottom-0 w-4 -ml-2 cursor-ew-resize z-30 opacity-0 group-hover:opacity-100 transition-opacity',
                  'flex items-center justify-center group/handle'
                )}
                onMouseDown={(e) => handleMouseDown(e, 'trim-start')}
              >
                <div className="w-1.5 h-8 bg-white rounded-full shadow-lg transform scale-90 group-hover/handle:scale-100 transition-transform" />
              </div>

              {/* Right Trim Handle */}
              <div
                className={cn(
                  'absolute right-0 top-0 bottom-0 w-4 -mr-2 cursor-ew-resize z-30 opacity-0 group-hover:opacity-100 transition-opacity',
                  'flex items-center justify-center group/handle'
                )}
                onMouseDown={(e) => handleMouseDown(e, 'trim-end')}
              >
                <div className="w-1.5 h-8 bg-white rounded-full shadow-lg transform scale-90 group-hover/handle:scale-100 transition-transform" />
              </div>
            </>
          )}

          {/* Duration indicator (Bottom Right) */}
          {isSelected && width > 60 && !isSpecial && (
            <div className="absolute bottom-0 right-1 text-[8px] text-white/80 font-mono bg-black/60 px-1 rounded-[1px] mb-0.5 z-20 backdrop-blur-sm">
              {formatDuration(clip.duration)}
            </div>
          )}

          {/* Opening/Closing Visual Pattern */}
          {isSpecial && (
            <div className="absolute inset-0 bg-[linear-gradient(45deg,rgba(255,255,255,0.05)_25%,transparent_25%,transparent_50%,rgba(255,255,255,0.05)_50%,rgba(255,255,255,0.05)_75%,transparent_75%,transparent)] bg-[length:10px_10px] opacity-30 mt-4 pointer-events-none" />
          )}

          {/* Locked Clip Overlay */}
          {isLocked && !isSpecial && (
            <>
              {/* Diagonal stripe pattern for locked clips */}
              <div className="absolute inset-0 bg-[repeating-linear-gradient(135deg,transparent,transparent_4px,rgba(0,0,0,0.3)_4px,rgba(0,0,0,0.3)_8px)] pointer-events-none z-10" />
              {/* Lock icon overlay */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                <div className="bg-black/60 rounded-full p-1.5 shadow-lg">
                  <Lock className="w-3 h-3 text-yellow-500/80" />
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 100);
  if (mins > 0) {
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }
  return `${secs}.${ms.toString().padStart(2, '0')}s`;
}
