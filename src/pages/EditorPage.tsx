import { useEffect, useState } from 'react';
import { useEditorStore } from '../stores/editor-store';
import { Header } from '../components/editor/Header';
import { Preview } from '../components/editor/Preview';
import { Timeline } from '../components/timeline/Timeline';
import { PanelContainer } from '../components/panels/PanelContainer';
import { PropertyPanel } from '../components/panels/PropertyPanel';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function EditorPage() {
  const project = useEditorStore((s) => s.project);
  const createProject = useEditorStore((s) => s.createProject);
  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);

  // 속성 패널 표시 상태 (선택된 클립이 있으면 자동 표시)
  const [showPropertyPanel, setShowPropertyPanel] = useState(false);

  // Initialize keyboard shortcuts
  useKeyboardShortcuts();

  // 선택된 클립이 있을 때 자동으로 속성 패널 표시
  useEffect(() => {
    if (selectedClipIds.length > 0) {
      setShowPropertyPanel(true);
    }
  }, [selectedClipIds]);

  // Create default project if none exists
  useEffect(() => {
    if (!project) {
      createProject('Untitled Project', '9:16', '1080p');
    }
  }, [project, createProject]);

  if (!project) {
    return (
      <div className="min-h-screen bg-[#09090b] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-zinc-700 border-t-white rounded-full animate-spin" />
          <div className="text-zinc-500 text-xs font-mono">LOADING PROJECT...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-[#0f0f12] text-zinc-300 overflow-hidden select-none">
      {/* Header */}
      <div className="shrink-0 border-b border-white/5 bg-[#121215]">
        <Header />
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">

        {/* Left Panel (Compact Width) */}
        <div className="w-[340px] shrink-0 border-r border-white/5 bg-[#121215] flex flex-col shadow-xl z-20">
          <PanelContainer />
        </div>

        {/* Center - Extended Preview & Timeline */}
        <div className="flex-1 flex flex-col min-w-0 bg-[#09090b] relative">

          {/* Upper Section: Preview (Maximized) */}
          <div className="flex-1 flex flex-col min-h-0 relative z-10 bg-black">
            {/* Preview Area - Full Fill */}
            <div className="absolute inset-0 overflow-hidden bg-black">
              <Preview />
            </div>
          </div>

          {/* Lower Section: Timeline (40%) */}
          <div className="h-[40%] min-h-[300px] shrink-0 border-t border-white/5 bg-[#121215] flex flex-col z-30 shadow-[0_-10px_40px_rgba(0,0,0,0.3)]">
            <Timeline />
          </div>
        </div>

        {/* Right Panel - Property Panel (토글 가능) */}
        <div className="relative flex shrink-0">
          {/* 토글 버튼 */}
          <button
            onClick={() => setShowPropertyPanel(!showPropertyPanel)}
            className={`absolute left-0 top-1/2 -translate-x-full -translate-y-1/2 z-40
              w-6 h-16 bg-[#18181b] border border-white/5 border-r-0 rounded-l-lg
              flex items-center justify-center text-zinc-500 hover:text-white
              hover:bg-[#27272a] transition-colors`}
            title={showPropertyPanel ? '속성 패널 숨기기' : '속성 패널 보기'}
          >
            {showPropertyPanel ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>

          {/* Property Panel */}
          <div
            className={`border-l border-white/5 bg-[#121215] flex flex-col shadow-xl z-20 transition-all duration-300 overflow-hidden
              ${showPropertyPanel ? 'w-[280px]' : 'w-0'}`}
          >
            {showPropertyPanel && (
              <div className="w-[280px] h-full">
                <PropertyPanel />
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
