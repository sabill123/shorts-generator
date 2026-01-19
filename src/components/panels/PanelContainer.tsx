import { motion, AnimatePresence } from 'framer-motion';
import { useEditorStore } from '../../stores/editor-store';
import { MediaPanel } from './MediaPanel';
import { EffectsPanel } from './EffectsPanel';
import { SubtitlesPanel } from './SubtitlesPanel';
import { AudioPanel } from './AudioPanel';
import { ExportPanel } from './ExportPanel';
import { AICommandPanel } from './AICommandPanel';
import { cn } from '../../lib/utils';
import {
  FolderOpen,
  Sparkles,
  MessageSquare,
  Music,
  Download,
  Wand2,
} from 'lucide-react';

const panels = [
  { id: 'media', label: 'Media', icon: FolderOpen },
  { id: 'effects', label: 'Effects', icon: Sparkles },
  { id: 'subtitles', label: 'Subtitles', icon: MessageSquare },
  { id: 'audio', label: 'Audio', icon: Music },
  { id: 'ai', label: 'AI', icon: Wand2, highlight: true },
  { id: 'export', label: 'Export', icon: Download },
] as const;

export function PanelContainer() {
  const activePanel = useEditorStore((s) => s.activePanel);
  const setActivePanel = useEditorStore((s) => s.setActivePanel);

  const renderPanel = () => {
    switch (activePanel) {
      case 'media':
        return <MediaPanel />;
      case 'effects':
        return <EffectsPanel />;
      case 'subtitles':
        return <SubtitlesPanel />;
      case 'audio':
        return <AudioPanel />;
      case 'ai':
        return <AICommandPanel />;
      case 'export':
        return <ExportPanel />;
      default:
        return <MediaPanel />;
    }
  };

  return (
    <div className={cn(
      'w-full h-full flex flex-col',
      // Removed w-80 and rounded corners to fit the sidebar perfectly
    )}>
      {/* Panel Tabs */}
      <div className="flex bg-[#18181b] border-b border-white/5">
        {panels.map((panel) => {
          const isActive = activePanel === panel.id;
          const isHighlight = 'highlight' in panel && panel.highlight;

          return (
            <button
              key={panel.id}
              onClick={() => setActivePanel(panel.id)}
              className={cn(
                'relative flex-1 flex flex-col items-center gap-1 py-3 px-1 text-xs transition-all duration-200',
                isActive
                  ? 'text-white'
                  : isHighlight
                    ? 'text-violet-400 hover:text-violet-300'
                    : 'text-zinc-500 hover:text-zinc-300'
              )}
            >
              {/* Active indicator */}
              {isActive && (
                <motion.div
                  layoutId="activeTabIndicator"
                  className={cn(
                    'absolute inset-1 rounded-lg',
                    isHighlight
                      ? `bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 border border-violet-500/30 shadow-lg shadow-violet-500/20`
                      : 'bg-white/10 border border-white/10'
                  )}
                  transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }}
                />
              )}

              {/* Icon */}
              <div className="relative z-10">
                {isHighlight && !isActive ? (
                  <motion.div
                    animate={{ scale: [1, 1.1, 1] }}
                    transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
                  >
                    <panel.icon className="w-4 h-4" />
                  </motion.div>
                ) : (
                  <panel.icon className="w-4 h-4" />
                )}
              </div>

              {/* Label */}
              <span className="relative z-10 hidden lg:block font-medium">
                {panel.label}
              </span>

              {/* AI badge */}
              {isHighlight && !isActive && (
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-violet-500 shadow-lg shadow-violet-500/50"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Panel Content with animation */}
      <div className="flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={activePanel}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            transition={{ duration: 0.15 }}
            className="h-full"
          >
            {renderPanel()}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
