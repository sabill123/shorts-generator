import { useRef, useState, useCallback, useEffect } from 'react';
import { Plus, Lock, Eye, EyeOff, Volume2, VolumeX, Music, Headphones, Link2, Magnet, Repeat, LogIn, LogOut } from 'lucide-react';
import { useEditorStore } from '../../stores/editor-store';
import { TimelineClip } from './TimelineClip';
import { cn } from '../../lib/utils';
import type { Track } from '../../types';

const PIXELS_PER_SECOND = 100; // Base pixels per second
const DEFAULT_TRACK_HEIGHT = 48;

export function Timeline() {
  const containerRef = useRef<HTMLDivElement>(null);
  const tracksRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const pendingTimeRef = useRef<number | null>(null);

  // Marquee selection state
  const [marqueeStart, setMarqueeStart] = useState<{ x: number; y: number } | null>(null);
  const [marqueeEnd, setMarqueeEnd] = useState<{ x: number; y: number } | null>(null);
  const [isMarqueeSelecting, setIsMarqueeSelecting] = useState(false);

  // Snap line state
  const [snapLinePosition, setSnapLinePosition] = useState<number | null>(null);

  const project = useEditorStore((s) => s.project);
  const currentTime = useEditorStore((s) => s.currentTime);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const isLooping = useEditorStore((s) => s.isLooping);
  const zoom = useEditorStore((s) => s.zoom);
  const scrollX = useEditorStore((s) => s.scrollX);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setScrollX = useEditorStore((s) => s.setScrollX);
  const addTrack = useEditorStore((s) => s.addTrack);
  const getProjectDuration = useEditorStore((s) => s.getProjectDuration);
  const inOutPoints = useEditorStore((s) => s.inOutPoints);
  const snapSettings = useEditorStore((s) => s.snapSettings);
  const toggleSnap = useEditorStore((s) => s.toggleSnap);
  const toggleLoop = useEditorStore((s) => s.toggleLoop);
  const setInPoint = useEditorStore((s) => s.setInPoint);
  const setOutPoint = useEditorStore((s) => s.setOutPoint);
  const clearInOutPoints = useEditorStore((s) => s.clearInOutPoints);
  const selectClipsInRange = useEditorStore((s) => s.selectClipsInRange);
  const trackHeights = useEditorStore((s) => s.trackHeights);
  const setTrackHeight = useEditorStore((s) => s.setTrackHeight);

  const [, setDragState] = useState(0); // Force re-render for cursor style

  const duration = Math.max(getProjectDuration(), 60); // Minimum 60 seconds visible
  const pixelsPerSecond = PIXELS_PER_SECOND * zoom;
  const timelineWidth = duration * pixelsPerSecond;

  // 스페이스바 단축키는 useKeyboardShortcuts 훅에서 전역으로 처리됨

  // 재생 중 플레이헤드 자동 스크롤 (플레이헤드가 화면 밖으로 나갈 때)
  useEffect(() => {
    if (!isPlaying || !tracksRef.current) return;

    const checkScroll = () => {
      const container = tracksRef.current;
      if (!container) return;

      const playheadX = currentTime * pixelsPerSecond;
      const containerWidth = container.clientWidth;
      const currentScrollX = container.scrollLeft;

      // 플레이헤드가 화면 오른쪽 80% 지점을 넘으면 스크롤
      if (playheadX > currentScrollX + containerWidth * 0.8) {
        container.scrollLeft = playheadX - containerWidth * 0.2;
      }
    };

    const intervalId = setInterval(checkScroll, 100);
    return () => clearInterval(intervalId);
  }, [isPlaying, currentTime, pixelsPerSecond]);

  // Smooth time update using RAF
  const updateTimeSmooth = useCallback((time: number) => {
    pendingTimeRef.current = time;
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        if (pendingTimeRef.current !== null) {
          setCurrentTime(pendingTimeRef.current);
          pendingTimeRef.current = null;
        }
        rafRef.current = null;
      });
    }
  }, [setCurrentTime]);

  // Handle timeline click for seeking
  const handleTimelineClick = useCallback(
    (e: React.MouseEvent) => {
      if (isDraggingRef.current) return;
      const rect = tracksRef.current?.getBoundingClientRect();
      if (!rect) return;
      const scrollLeft = tracksRef.current?.scrollLeft || 0;
      const x = e.clientX - rect.left + scrollLeft;
      const time = Math.max(0, x / pixelsPerSecond);
      setCurrentTime(time);
    },
    [pixelsPerSecond, setCurrentTime]
  );

  // Handle playhead drag with smooth updates
  const handlePlayheadMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    isDraggingRef.current = true;
    setDragState(prev => prev + 1);
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
  }, []);

  useEffect(() => {
    // 자동 스크롤 ref
    const autoScrollRef = { intervalId: null as number | null };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const container = tracksRef.current;
      const rect = container?.getBoundingClientRect();
      if (!rect || !container) return;

      const scrollLeft = container.scrollLeft;
      const x = e.clientX - rect.left + scrollLeft;
      const time = Math.max(0, x / pixelsPerSecond);
      updateTimeSmooth(time);

      // 피벗 드래그 시 자동 스크롤 (가장자리 감지)
      const edgeThreshold = 50; // 가장자리 50px 이내
      const scrollSpeed = 10;   // 스크롤 속도

      // 기존 자동 스크롤 정리
      if (autoScrollRef.intervalId) {
        clearInterval(autoScrollRef.intervalId);
        autoScrollRef.intervalId = null;
      }

      // 오른쪽 가장자리: 오른쪽으로 스크롤
      if (e.clientX > rect.right - edgeThreshold) {
        autoScrollRef.intervalId = window.setInterval(() => {
          if (container) {
            container.scrollLeft += scrollSpeed;
            // 스크롤 후 시간도 업데이트
            const newX = e.clientX - rect.left + container.scrollLeft;
            const newTime = Math.max(0, newX / pixelsPerSecond);
            updateTimeSmooth(newTime);
          }
        }, 16); // ~60fps
      }
      // 왼쪽 가장자리: 왼쪽으로 스크롤
      else if (e.clientX < rect.left + edgeThreshold) {
        autoScrollRef.intervalId = window.setInterval(() => {
          if (container && container.scrollLeft > 0) {
            container.scrollLeft -= scrollSpeed;
            // 스크롤 후 시간도 업데이트
            const newX = e.clientX - rect.left + container.scrollLeft;
            const newTime = Math.max(0, newX / pixelsPerSecond);
            updateTimeSmooth(newTime);
          }
        }, 16);
      }
    };

    const handleMouseUp = () => {
      // 자동 스크롤 정리
      if (autoScrollRef.intervalId) {
        clearInterval(autoScrollRef.intervalId);
        autoScrollRef.intervalId = null;
      }

      if (isDraggingRef.current) {
        isDraggingRef.current = false;
        setDragState(prev => prev + 1);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
      if (autoScrollRef.intervalId) {
        clearInterval(autoScrollRef.intervalId);
      }
    };
  }, [pixelsPerSecond, updateTimeSmooth]);

  // Handle scroll and sync header
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setScrollX(e.currentTarget.scrollLeft);
    if (headerRef.current) {
      headerRef.current.scrollTop = e.currentTarget.scrollTop;
    }
  };

  // Time markers
  const renderTimeMarkers = () => {
    const markers = [];
    const step = zoom > 0.5 ? 1 : zoom > 0.2 ? 5 : 10;
    for (let t = 0; t <= duration; t += step) {
      markers.push(
        <div
          key={t}
          className="absolute top-0 h-full border-l border-zinc-800 text-[10px] text-zinc-600 pl-1"
          style={{ left: t * pixelsPerSecond }}
        >
          {formatTimeMarker(t)}
        </div>
      );
    }
    return markers;
  };

  const formatTimeMarker = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Get track height helper
  const getTrackHeight = (trackId: string) => trackHeights[trackId] || DEFAULT_TRACK_HEIGHT;

  // Marquee selection handlers
  const handleMarqueeStart = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    const rect = tracksRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scrollLeft = tracksRef.current?.scrollLeft || 0;
    const scrollTop = tracksRef.current?.scrollTop || 0;
    const x = e.clientX - rect.left + scrollLeft;
    const y = e.clientY - rect.top + scrollTop;
    setMarqueeStart({ x, y });
    setMarqueeEnd({ x, y });
    setIsMarqueeSelecting(true);
  }, []);

  const handleMarqueeMove = useCallback((e: MouseEvent) => {
    if (!isMarqueeSelecting || !marqueeStart) return;
    const rect = tracksRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scrollLeft = tracksRef.current?.scrollLeft || 0;
    const scrollTop = tracksRef.current?.scrollTop || 0;
    const x = e.clientX - rect.left + scrollLeft;
    const y = e.clientY - rect.top + scrollTop;
    setMarqueeEnd({ x, y });
  }, [isMarqueeSelecting, marqueeStart]);

  const handleMarqueeEnd = useCallback(() => {
    if (isMarqueeSelecting && marqueeStart && marqueeEnd) {
      const startTime = Math.min(marqueeStart.x, marqueeEnd.x) / pixelsPerSecond;
      const endTime = Math.max(marqueeStart.x, marqueeEnd.x) / pixelsPerSecond;
      selectClipsInRange(startTime, endTime);
    }
    setIsMarqueeSelecting(false);
    setMarqueeStart(null);
    setMarqueeEnd(null);
  }, [isMarqueeSelecting, marqueeStart, marqueeEnd, pixelsPerSecond, selectClipsInRange]);

  useEffect(() => {
    if (isMarqueeSelecting) {
      window.addEventListener('mousemove', handleMarqueeMove);
      window.addEventListener('mouseup', handleMarqueeEnd);
      return () => {
        window.removeEventListener('mousemove', handleMarqueeMove);
        window.removeEventListener('mouseup', handleMarqueeEnd);
      };
    }
  }, [isMarqueeSelecting, handleMarqueeMove, handleMarqueeEnd]);

  // Show snap line callback (called from TimelineClip)
  const showSnapLine = useCallback((time: number | null) => {
    setSnapLinePosition(time !== null ? time * pixelsPerSecond : null);
  }, [pixelsPerSecond]);

  if (!project) return null;

  return (
    <div ref={containerRef} className="h-full flex flex-col bg-[#0a0a0b] select-none">
      {/* Timeline Toolbar */}
      <div className="h-8 flex items-center gap-1.5 px-3 border-b border-white/5 bg-[#111113]">
        {/* Snap Toggle */}
        <button
          onClick={toggleSnap}
          className={cn(
            'flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors',
            snapSettings.enabled
              ? 'bg-violet-500/20 text-violet-400 border border-violet-500/30'
              : 'bg-white/5 text-zinc-500 hover:text-zinc-300 border border-white/5'
          )}
          title="스냅 켜기/끄기 (S)"
        >
          <Magnet className="w-3 h-3" />
          Snap
        </button>

        {/* Loop Toggle */}
        <button
          onClick={toggleLoop}
          className={cn(
            'flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors',
            isLooping
              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
              : 'bg-white/5 text-zinc-500 hover:text-zinc-300 border border-white/5'
          )}
          title="루프 재생 (L)"
        >
          <Repeat className="w-3 h-3" />
          Loop
        </button>

        <div className="w-px h-4 bg-white/10 mx-1" />

        {/* In Point */}
        <button
          onClick={() => setInPoint()}
          className={cn(
            'flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors',
            inOutPoints.inPoint !== null
              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
              : 'bg-white/5 text-zinc-500 hover:text-zinc-300 border border-white/5'
          )}
          title="In 포인트 설정 (I)"
        >
          <LogIn className="w-3 h-3" />
          In
          {inOutPoints.inPoint !== null && (
            <span className="text-[10px] opacity-70 ml-0.5">{formatTimeMarker(inOutPoints.inPoint)}</span>
          )}
        </button>

        {/* Out Point */}
        <button
          onClick={() => setOutPoint()}
          className={cn(
            'flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors',
            inOutPoints.outPoint !== null
              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
              : 'bg-white/5 text-zinc-500 hover:text-zinc-300 border border-white/5'
          )}
          title="Out 포인트 설정 (O)"
        >
          <LogOut className="w-3 h-3" />
          Out
          {inOutPoints.outPoint !== null && (
            <span className="text-[10px] opacity-70 ml-0.5">{formatTimeMarker(inOutPoints.outPoint)}</span>
          )}
        </button>

        {/* Clear In/Out */}
        {(inOutPoints.inPoint !== null || inOutPoints.outPoint !== null) && (
          <button
            onClick={clearInOutPoints}
            className="px-2 py-1 rounded-md text-[11px] font-medium bg-white/5 text-zinc-500 hover:text-zinc-300 border border-white/5 transition-colors"
            title="In/Out 클리어"
          >
            Clear
          </button>
        )}

        <div className="flex-1" />

        {/* Zoom Controls */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => useEditorStore.getState().setZoom(Math.max(0.1, zoom - 0.2))}
            className="p-1 rounded-md bg-white/5 text-zinc-500 hover:text-zinc-300 border border-white/5 transition-colors"
            title="축소 (-)"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <path d="M21 21l-4.35-4.35M8 11h6" />
            </svg>
          </button>

          <input
            type="range"
            min={0.1}
            max={3}
            step={0.1}
            value={zoom}
            onChange={(e) => useEditorStore.getState().setZoom(parseFloat(e.target.value))}
            className="w-16 h-1 bg-white/10 rounded-full appearance-none cursor-pointer
              [&::-webkit-slider-thumb]:appearance-none
              [&::-webkit-slider-thumb]:w-2.5
              [&::-webkit-slider-thumb]:h-2.5
              [&::-webkit-slider-thumb]:bg-violet-400
              [&::-webkit-slider-thumb]:rounded-full
              [&::-webkit-slider-thumb]:shadow-sm"
            title={`줌: ${Math.round(zoom * 100)}%`}
          />

          <button
            onClick={() => useEditorStore.getState().setZoom(Math.min(3, zoom + 0.2))}
            className="p-1 rounded-md bg-white/5 text-zinc-500 hover:text-zinc-300 border border-white/5 transition-colors"
            title="확대 (+)"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <path d="M21 21l-4.35-4.35M11 8v6M8 11h6" />
            </svg>
          </button>

          <span className="text-[10px] text-zinc-500 font-mono w-8">{Math.round(zoom * 100)}%</span>
        </div>
      </div>

      {/* Time Ruler */}
      <div className="h-6 flex border-b border-white/5">
        {/* Track Header Space */}
        <div className="w-48 shrink-0 bg-[#0d0d0f] border-r border-white/5" />

        {/* Time Markers - 클릭 및 드래그로 피벗 이동 가능 */}
        <div
          className="flex-1 relative overflow-hidden bg-[#0a0a0b] cursor-pointer hover:bg-white/[0.02] transition-colors"
          onScroll={handleScroll}
          onMouseDown={(e) => {
            // 룰러 영역 클릭 시 플레이헤드 이동 시작
            const rect = e.currentTarget.getBoundingClientRect();
            const x = e.clientX - rect.left + scrollX;
            const time = Math.max(0, x / pixelsPerSecond);
            setCurrentTime(time);
            // 드래그 시작
            isDraggingRef.current = true;
            setDragState(prev => prev + 1);
            document.body.style.cursor = 'ew-resize';
            document.body.style.userSelect = 'none';
          }}
        >
          <div
            className="absolute h-full pointer-events-none"
            style={{ width: timelineWidth, left: -scrollX }}
          >
            {renderTimeMarkers()}

            {/* In/Out Point Markers on Ruler */}
            {inOutPoints.inPoint !== null && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-yellow-500 z-30"
                style={{ left: inOutPoints.inPoint * pixelsPerSecond }}
              >
                <div className="absolute -top-0.5 left-0 w-2 h-2 bg-yellow-500 rounded-sm" />
              </div>
            )}
            {inOutPoints.outPoint !== null && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-yellow-500 z-30"
                style={{ left: inOutPoints.outPoint * pixelsPerSecond }}
              >
                <div className="absolute -top-0.5 right-0 w-2 h-2 bg-yellow-500 rounded-sm" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tracks */}
      <div className="flex-1 flex overflow-hidden">
        {/* Track Headers */}
        <div className="w-48 shrink-0 bg-[#0d0d0f] border-r border-white/5 flex flex-col">
          <div ref={headerRef} className="flex-1 overflow-hidden">
            {project.tracks.map((track) => (
              <TrackHeader
                key={track.id}
                track={track}
                height={getTrackHeight(track.id)}
                onHeightChange={(h) => setTrackHeight(track.id, h)}
              />
            ))}
            <div className="h-10" />
          </div>

          {/* Add Track Button (Fixed at Bottom) */}
          <button
            onClick={() => addTrack('video')}
            className="w-full h-9 shrink-0 flex items-center justify-center gap-1.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-300 hover:bg-white/5 transition-colors border-t border-white/5 bg-[#0d0d0f]"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Track
          </button>
        </div>

        {/* Timeline Content */}
        <div
          ref={tracksRef}
          className="flex-1 overflow-auto relative"
          onClick={handleTimelineClick}
          onScroll={handleScroll}
          onMouseDown={handleMarqueeStart}
        >
          <div
            className="relative"
            style={{ width: timelineWidth, minHeight: '100%', paddingBottom: '2.5rem' }} // Add padding for scrolling room
          >
            {/* Grid Lines */}
            <div className="absolute inset-0 pointer-events-none">
              {renderTimeMarkers()}
            </div>

            {/* In/Out Range Highlight */}
            {inOutPoints.inPoint !== null && inOutPoints.outPoint !== null && (
              <div
                className="absolute top-0 bottom-0 bg-yellow-500/10 border-l border-r border-yellow-500/30 pointer-events-none z-10"
                style={{
                  left: inOutPoints.inPoint * pixelsPerSecond,
                  width: (inOutPoints.outPoint - inOutPoints.inPoint) * pixelsPerSecond,
                }}
              />
            )}

            {/* Tracks */}
            {project.tracks.map((track, index) => (
              <div
                key={track.id}
                className={cn(
                  'relative border-b border-zinc-800',
                  index % 2 === 0 ? 'bg-zinc-900/30' : 'bg-zinc-900/10',
                  track.locked && 'opacity-50'
                )}
                style={{ height: getTrackHeight(track.id) }}
              >
                {/* Clips */}
                {track.clips.map((clip) => (
                  <TimelineClip
                    key={clip.id}
                    clip={clip}
                    track={track}
                    pixelsPerSecond={pixelsPerSecond}
                    trackHeight={getTrackHeight(track.id)}
                    onSnapLineShow={showSnapLine}
                  />
                ))}
              </div>
            ))}

            {/* Snap Line */}
            {snapLinePosition !== null && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-cyan-400 z-40 pointer-events-none"
                style={{ left: snapLinePosition, transform: 'translateX(-50%)' }}
              >
                <div className="absolute inset-0 w-1 -left-[1px] bg-cyan-400/50 blur-sm" />
              </div>
            )}

            {/* Marquee Selection Box */}
            {isMarqueeSelecting && marqueeStart && marqueeEnd && (
              <div
                className="absolute border border-blue-500 bg-blue-500/20 pointer-events-none z-50"
                style={{
                  left: Math.min(marqueeStart.x, marqueeEnd.x),
                  top: Math.min(marqueeStart.y, marqueeEnd.y),
                  width: Math.abs(marqueeEnd.x - marqueeStart.x),
                  height: Math.abs(marqueeEnd.y - marqueeStart.y),
                }}
              />
            )}

            {/* Playhead */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-50 cursor-ew-resize transition-none"
              style={{
                left: currentTime * pixelsPerSecond,
                transform: 'translateX(-50%)',
              }}
              onMouseDown={handlePlayheadMouseDown}
            >
              {/* Playhead Handle - larger hit area */}
              <div
                className="absolute -top-6 left-1/2 -translate-x-1/2 w-4 h-4 bg-red-500 rounded-sm cursor-ew-resize hover:bg-red-400 transition-colors"
                style={{ clipPath: 'polygon(50% 100%, 0% 0%, 100% 0%)' }}
              />
              {/* Glow effect */}
              <div className="absolute inset-0 w-1 -left-[1px] bg-red-500/30 blur-sm pointer-events-none" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TrackHeader({ track, height, onHeightChange }: { track: Track; height: number; onHeightChange: (h: number) => void }) {
  const updateTrack = useEditorStore((s) => s.updateTrack);
  const selectTrack = useEditorStore((s) => s.selectTrack);
  const selectedTrackId = useEditorStore((s) => s.selectedTrackId);
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const resizeStartY = useRef(0);
  const resizeStartHeight = useRef(0);

  const isSelected = selectedTrackId === track.id;

  // Track height resize handlers
  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);
    resizeStartY.current = e.clientY;
    resizeStartHeight.current = height;
  }, [height]);

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      const delta = e.clientY - resizeStartY.current;
      const newHeight = Math.max(32, Math.min(200, resizeStartHeight.current + delta));
      onHeightChange(newHeight);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, onHeightChange]);

  const trackTypeColors: Record<Track['type'], { bg: string; border: string; text: string }> = {
    video: { bg: 'bg-sky-500/10', border: 'border-sky-500/30', text: 'text-sky-400' },
    image: { bg: 'bg-indigo-500/10', border: 'border-indigo-500/30', text: 'text-indigo-400' },
    audio: { bg: 'bg-emerald-500/10', border: 'border-emerald-500/30', text: 'text-emerald-400' },
    subtitle: { bg: 'bg-amber-500/10', border: 'border-amber-500/30', text: 'text-amber-400' },
    overlay: { bg: 'bg-violet-500/10', border: 'border-violet-500/30', text: 'text-violet-400' },
  };

  const trackTypeLabels: Record<Track['type'], string> = {
    video: 'V',
    image: 'I',
    audio: 'A',
    subtitle: 'S',
    overlay: 'O',
  };

  // Fallback for unknown track types
  const defaultColors = { bg: 'bg-zinc-500/10', border: 'border-zinc-500/30', text: 'text-zinc-400' };
  const colors = trackTypeColors[track.type] || defaultColors;
  const label = trackTypeLabels[track.type] || '?';

  return (
    <div
      className={cn(
        'relative flex items-center gap-2 px-2 border-b border-white/5 cursor-pointer transition-colors',
        isSelected ? 'bg-white/5' : 'hover:bg-white/[0.02]'
      )}
      style={{ height }}
      onClick={() => selectTrack(track.id)}
    >
      {/* Track Type Badge */}
      <div
        className={cn(
          'w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold border',
          track.color ? '' : `${colors.bg} ${colors.border} ${colors.text}`
        )}
        style={track.color ? { backgroundColor: `${track.color}20`, borderColor: `${track.color}50`, color: track.color } : undefined}
      >
        {label}
      </div>

      {/* Track Name */}
      <span className="flex-1 text-[11px] font-medium text-zinc-300 truncate">{track.name}</span>

      {/* Resize Handle */}
      <div
        className="absolute bottom-0 left-0 right-0 h-1 cursor-ns-resize hover:bg-violet-500/50 transition-colors group"
        onMouseDown={handleResizeStart}
      >
        <div className="absolute inset-x-0 bottom-0 h-px bg-white/5 group-hover:bg-violet-500" />
      </div>

      {/* Track Controls */}
      <div className="flex items-center gap-0.5">
        {/* 비디오 트랙: 내장 오디오 음소거 버튼 */}
        {track.type === 'video' && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              updateTrack(track.id, { audioMuted: !track.audioMuted });
            }}
            className={cn(
              'p-1 rounded transition-colors',
              track.audioMuted
                ? 'text-red-500 bg-red-500/10'
                : 'text-zinc-400 hover:text-white'
            )}
            title={track.audioMuted ? '비디오 오디오 켜기' : '비디오 오디오 끄기'}
          >
            {track.audioMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Music className="w-3.5 h-3.5" />}
          </button>
        )}

        {/* 오디오 트랙: 음소거 & 솔로 버튼 */}
        {track.type === 'audio' && (
          <>
            {/* 솔로 버튼 */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                updateTrack(track.id, { solo: !track.solo });
              }}
              className={cn(
                'p-1 rounded transition-colors',
                track.solo
                  ? 'text-yellow-400 bg-yellow-500/10'
                  : 'text-zinc-400 hover:text-white'
              )}
              title={track.solo ? '솔로 해제' : '솔로 (이 트랙만 재생)'}
            >
              <Headphones className="w-3.5 h-3.5" />
            </button>

            {/* 음소거 버튼 */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                updateTrack(track.id, { muted: !track.muted });
              }}
              className={cn(
                'p-1 rounded transition-colors',
                track.muted
                  ? 'text-red-500 bg-red-500/10'
                  : 'text-zinc-400 hover:text-white'
              )}
              title={track.muted ? '음소거 해제' : '음소거'}
            >
              {track.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>

            {/* 볼륨 슬라이더 (호버 시 표시) */}
            <div
              className="relative"
              onMouseEnter={() => setShowVolumeSlider(true)}
              onMouseLeave={() => setShowVolumeSlider(false)}
            >
              {showVolumeSlider && (
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 p-2 bg-zinc-800 rounded-lg shadow-lg z-50">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={track.volume ?? 1}
                    onChange={(e) => {
                      e.stopPropagation();
                      updateTrack(track.id, { volume: parseFloat(e.target.value) });
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-20 h-1 bg-zinc-600 rounded-full appearance-none cursor-pointer
                      [&::-webkit-slider-thumb]:appearance-none
                      [&::-webkit-slider-thumb]:w-3
                      [&::-webkit-slider-thumb]:h-3
                      [&::-webkit-slider-thumb]:bg-white
                      [&::-webkit-slider-thumb]:rounded-full"
                  />
                  <div className="text-xs text-center mt-1 text-zinc-400">
                    {Math.round((track.volume ?? 1) * 100)}%
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* 비디오 트랙: 오디오 연결 상태 표시 */}
        {track.type === 'video' && track.linkedAudioTrackId && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              // TODO: 오디오 트랙 연결 해제 구현
            }}
            className="p-1 rounded text-blue-400"
            title="오디오 트랙과 연결됨"
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
        )}

        {/* 가시성 버튼 (비디오/이미지/자막/오버레이) */}
        {track.type !== 'audio' && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              updateTrack(track.id, { visible: track.visible === false ? true : false });
            }}
            className={cn(
              'p-1 rounded transition-colors',
              track.visible === false
                ? 'text-zinc-600'
                : 'text-zinc-400 hover:text-white'
            )}
            title={track.visible === false ? '트랙 보이기' : '트랙 숨기기'}
          >
            {track.visible === false ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        )}

        {/* 잠금 버튼 */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            updateTrack(track.id, { locked: !track.locked });
          }}
          className={cn(
            'p-1 rounded transition-colors',
            track.locked ? 'text-yellow-500' : 'text-zinc-400 hover:text-white'
          )}
          title={track.locked ? '잠금 해제' : '트랙 잠금'}
        >
          <Lock className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
