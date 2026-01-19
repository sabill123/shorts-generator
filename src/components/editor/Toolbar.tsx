/**
 * Toolbar - 편집 도구 모음
 *
 * 기능:
 * - 선택/자르기/텍스트 등 편집 도구
 * - 타임라인 줌 컨트롤
 * - 재생 컨트롤
 */

import { useEditorStore } from '../../stores/editor-store';
import { cn } from '../../lib/utils';
import {
  MousePointer2,
  Scissors,
  Type,
  Hand,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ZoomIn,
  ZoomOut,
  Maximize,
} from 'lucide-react';

type Tool = 'select' | 'cut' | 'text' | 'hand';

const tools: { id: Tool; icon: React.ElementType; label: string; shortcut: string }[] = [
  { id: 'select', icon: MousePointer2, label: 'Select', shortcut: 'V' },
  { id: 'cut', icon: Scissors, label: 'Cut', shortcut: 'C' },
  { id: 'text', icon: Type, label: 'Text', shortcut: 'T' },
  { id: 'hand', icon: Hand, label: 'Hand', shortcut: 'H' },
];

export function Toolbar() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const togglePlayback = useEditorStore((s) => s.togglePlayback);
  const currentTime = useEditorStore((s) => s.currentTime);
  const project = useEditorStore((s) => s.project);
  const zoom = useEditorStore((s) => s.zoom);
  const zoomIn = useEditorStore((s) => s.zoomIn);
  const zoomOut = useEditorStore((s) => s.zoomOut);
  const zoomToFit = useEditorStore((s) => s.zoomToFit);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);

  // 시간 포맷 (MM:SS:FF)
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const frames = Math.floor((seconds % 1) * 30);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${frames.toString().padStart(2, '0')}`;
  };

  return (
    <div className="h-9 flex items-center px-3 gap-2 bg-[#0d0d0f] border-b border-white/5">
      {/* Editing Tools */}
      <div className="flex items-center">
        {tools.map((tool) => (
          <button
            key={tool.id}
            onClick={() => setActiveTool(tool.id)}
            title={`${tool.label} (${tool.shortcut})`}
            className={cn(
              'w-8 h-7 flex items-center justify-center rounded transition-colors',
              activeTool === tool.id
                ? 'bg-violet-600/20 text-violet-400'
                : 'text-zinc-500 hover:text-white hover:bg-white/5'
            )}
          >
            <tool.icon className="w-4 h-4" />
          </button>
        ))}
      </div>

      {/* Divider */}
      <div className="w-px h-5 bg-white/10" />

      {/* Playback Controls */}
      <div className="flex items-center gap-0.5">
        <button
          onClick={() => setCurrentTime(0)}
          className="w-7 h-7 flex items-center justify-center rounded text-zinc-500 hover:text-white hover:bg-white/5 transition-colors"
          title="Go to Start (Home)"
        >
          <SkipBack className="w-4 h-4" />
        </button>
        <button
          onClick={togglePlayback}
          className="w-8 h-7 flex items-center justify-center rounded bg-white/5 text-white hover:bg-white/10 transition-colors"
          title="Play/Pause (Space)"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>
        <button
          onClick={() => setCurrentTime(project?.duration || 0)}
          className="w-7 h-7 flex items-center justify-center rounded text-zinc-500 hover:text-white hover:bg-white/5 transition-colors"
          title="Go to End (End)"
        >
          <SkipForward className="w-4 h-4" />
        </button>
      </div>

      {/* Timecode Display */}
      <div className="px-3 py-1 bg-black/30 rounded font-mono text-[11px] text-zinc-400 tabular-nums">
        {formatTime(currentTime)}
        <span className="text-zinc-600 mx-1">/</span>
        {formatTime(project?.duration || 0)}
      </div>

      {/* Spacer */}
      <div className="flex-1" />

      {/* Zoom Controls */}
      <div className="flex items-center gap-0.5">
        <button
          onClick={zoomOut}
          className="w-7 h-7 flex items-center justify-center rounded text-zinc-500 hover:text-white hover:bg-white/5 transition-colors"
          title="Zoom Out (⌘-)"
        >
          <ZoomOut className="w-4 h-4" />
        </button>

        <div className="w-12 text-center text-[11px] text-zinc-400 font-medium tabular-nums">
          {Math.round(zoom * 100)}%
        </div>

        <button
          onClick={zoomIn}
          className="w-7 h-7 flex items-center justify-center rounded text-zinc-500 hover:text-white hover:bg-white/5 transition-colors"
          title="Zoom In (⌘=)"
        >
          <ZoomIn className="w-4 h-4" />
        </button>

        <button
          onClick={zoomToFit}
          className="w-7 h-7 flex items-center justify-center rounded text-zinc-500 hover:text-white hover:bg-white/5 transition-colors"
          title="Fit to Window (⌘0)"
        >
          <Maximize className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
