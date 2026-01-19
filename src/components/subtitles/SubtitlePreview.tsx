import { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { SubtitleOverlay } from './SubtitleOverlay';
import { cn } from '../../lib/utils';
import type { SubtitleStyle, SubtitleWord, SubtitleAnimation } from '../../types';

interface SubtitlePreviewProps {
  text: string;
  words?: SubtitleWord[];
  style: SubtitleStyle;
  className?: string;
}

// Sample words for preview with timing
const SAMPLE_WORDS: SubtitleWord[] = [
  { text: 'This', startTime: 0, endTime: 0.4 },
  { text: 'is', startTime: 0.4, endTime: 0.6 },
  { text: 'a', startTime: 0.6, endTime: 0.75 },
  { text: 'preview', startTime: 0.75, endTime: 1.2 },
  { text: 'of', startTime: 1.2, endTime: 1.4 },
  { text: 'your', startTime: 1.4, endTime: 1.7 },
  { text: 'subtitle', startTime: 1.7, endTime: 2.2 },
  { text: 'style!', startTime: 2.2, endTime: 2.8 },
];

export function SubtitlePreview({
  text,
  words,
  style,
  className,
}: SubtitlePreviewProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const previewWords = useMemo(() => {
    if (words && words.length > 0) return words;
    if (text) {
      // Generate words from text with estimated timing
      const textWords = text.split(' ');
      const wordDuration = 3 / textWords.length;
      return textWords.map((word, i) => ({
        text: word,
        startTime: i * wordDuration,
        endTime: (i + 1) * wordDuration,
      }));
    }
    return SAMPLE_WORDS;
  }, [text, words]);

  const duration = previewWords[previewWords.length - 1]?.endTime || 3;

  // Animation loop
  useEffect(() => {
    if (!isPlaying) return;

    const interval = setInterval(() => {
      setCurrentTime((prev) => {
        if (prev >= duration) {
          setIsPlaying(false);
          return 0;
        }
        return prev + 0.033; // ~30fps
      });
    }, 33);

    return () => clearInterval(interval);
  }, [isPlaying, duration]);

  const handlePlayPause = () => {
    if (currentTime >= duration) {
      setCurrentTime(0);
    }
    setIsPlaying(!isPlaying);
  };

  const handleReset = () => {
    setCurrentTime(0);
    setIsPlaying(false);
  };

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {/* Preview Area */}
      <div
        className="relative w-full aspect-[9/16] max-h-[300px] bg-gradient-to-b from-zinc-800 to-zinc-900 rounded-lg overflow-hidden"
        style={{
          backgroundImage: 'linear-gradient(45deg, #1a1a1a 25%, transparent 25%), linear-gradient(-45deg, #1a1a1a 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1a1a1a 75%), linear-gradient(-45deg, transparent 75%, #1a1a1a 75%)',
          backgroundSize: '20px 20px',
          backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
        }}
      >
        {/* Simulated video content */}
        <div className="absolute inset-0 bg-gradient-to-b from-zinc-700/20 to-zinc-900/40" />

        {/* Subtitle overlay */}
        <SubtitleOverlay
          text={text || previewWords.map((w) => w.text).join(' ')}
          words={previewWords}
          currentTime={currentTime}
          startTime={0}
          duration={duration}
          style={style}
          previewMode
        />

        {/* Progress indicator */}
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-zinc-800">
          <motion.div
            className="h-full bg-blue-500"
            style={{ width: `${(currentTime / duration) * 100}%` }}
          />
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-center gap-2">
        <button
          onClick={handleReset}
          className="p-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          onClick={handlePlayPause}
          className="p-3 rounded-full bg-blue-600 hover:bg-blue-500 text-white transition-colors"
        >
          {isPlaying ? (
            <Pause className="w-5 h-5" />
          ) : (
            <Play className="w-5 h-5 ml-0.5" />
          )}
        </button>
      </div>
    </div>
  );
}

// Animation style thumbnails for selection
interface AnimationThumbnailProps {
  animation: SubtitleAnimation;
  isSelected: boolean;
  onSelect: () => void;
}

export function AnimationThumbnail({
  animation,
  isSelected,
  onSelect,
}: AnimationThumbnailProps) {
  const animationLabels: Record<SubtitleAnimation, string> = {
    none: 'None',
    fade: 'Fade',
    'word-by-word': 'Word by Word',
    'word-highlight': 'Highlight',
    'word-scale': 'Scale',
    typewriter: 'Typewriter',
    bounce: 'Bounce',
    pop: 'Pop',
    shake: 'Shake',
    karaoke: 'Karaoke',
    glow: 'Glow',
    neon: 'Neon',
    'slide-up': 'Slide Up',
    scale_up: 'Scale Up',
    fade_pop: 'Fade Pop',
    clean: 'Clean',
    minimal: 'Minimal',
  };

  return (
    <button
      onClick={onSelect}
      className={cn(
        'relative p-3 rounded-lg border-2 transition-all',
        isSelected
          ? 'border-blue-500 bg-blue-500/10'
          : 'border-zinc-700 bg-zinc-800/50 hover:border-zinc-600'
      )}
    >
      {/* Mini preview */}
      <div className="w-24 h-10 bg-zinc-900 rounded mb-2 flex items-end justify-center pb-1 overflow-hidden">
        <AnimationMiniPreview animation={animation} />
      </div>
      <p className="text-xs text-center text-white">{animationLabels[animation]}</p>
    </button>
  );
}

function AnimationMiniPreview({ animation }: { animation: SubtitleAnimation }) {
  switch (animation) {
    case 'word-by-word':
      return (
        <div className="flex gap-1">
          <motion.span
            className="text-[10px] text-white font-bold"
            animate={{ opacity: [0, 1], y: [5, 0] }}
            transition={{ repeat: Infinity, duration: 2, delay: 0 }}
          >
            Hello
          </motion.span>
          <motion.span
            className="text-[10px] text-white font-bold"
            animate={{ opacity: [0, 1], y: [5, 0] }}
            transition={{ repeat: Infinity, duration: 2, delay: 0.5 }}
          >
            World
          </motion.span>
        </div>
      );

    case 'word-highlight':
      return (
        <div className="flex gap-1">
          <motion.span
            className="text-[10px] font-bold"
            animate={{ color: ['#ffffff', '#ffff00', '#ffffff'] }}
            transition={{ repeat: Infinity, duration: 2 }}
          >
            Hello
          </motion.span>
          <motion.span
            className="text-[10px] font-bold"
            animate={{ color: ['#ffffff', '#ffffff', '#ffff00'] }}
            transition={{ repeat: Infinity, duration: 2 }}
          >
            World
          </motion.span>
        </div>
      );

    case 'word-scale':
      return (
        <div className="flex gap-1">
          <motion.span
            className="text-[10px] text-white font-bold"
            animate={{ scale: [0, 1.2, 1] }}
            transition={{ repeat: Infinity, duration: 2, delay: 0 }}
          >
            Hello
          </motion.span>
          <motion.span
            className="text-[10px] text-white font-bold"
            animate={{ scale: [0, 1.2, 1] }}
            transition={{ repeat: Infinity, duration: 2, delay: 0.5 }}
          >
            World
          </motion.span>
        </div>
      );

    case 'typewriter':
      return (
        <motion.span
          className="text-[10px] text-white font-bold"
          animate={{ width: ['0%', '100%'] }}
          transition={{ repeat: Infinity, duration: 2 }}
          style={{ overflow: 'hidden', whiteSpace: 'nowrap' }}
        >
          Hello World
        </motion.span>
      );

    case 'bounce':
      return (
        <div className="flex gap-1">
          <motion.span
            className="text-[10px] text-white font-bold"
            animate={{ y: [-20, 0], opacity: [0, 1] }}
            transition={{ repeat: Infinity, duration: 2, type: 'spring' }}
          >
            Hello
          </motion.span>
          <motion.span
            className="text-[10px] text-white font-bold"
            animate={{ y: [-20, 0], opacity: [0, 1] }}
            transition={{ repeat: Infinity, duration: 2, delay: 0.3, type: 'spring' }}
          >
            World
          </motion.span>
        </div>
      );

    case 'fade':
      return (
        <motion.span
          className="text-[10px] text-white font-bold"
          animate={{ opacity: [0, 1] }}
          transition={{ repeat: Infinity, duration: 2 }}
        >
          Hello World
        </motion.span>
      );

    default:
      return (
        <span className="text-[10px] text-white font-bold">Hello World</span>
      );
  }
}
