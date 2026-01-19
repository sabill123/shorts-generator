import { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Sparkles,
  ZoomIn,
  RotateCw,
  Contrast,
  Palette,
  Layers,
  Focus,
  ChevronRight,
  CheckCircle,
  Play,
  Diamond,
  Move,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useEditorStore } from '../../stores/editor-store';
import { toast } from 'sonner';
import * as Dialog from '@radix-ui/react-dialog';
import * as Slider from '@radix-ui/react-slider';
import { TRANSITION_PRESETS } from '../../utils/transitions';
import type { TransitionType, Transition, VideoFilter } from '../../types';
import { v4 as uuid } from 'uuid';
import { glass, gradients, glow } from '../../styles/glassmorphism';
import { KeyframeEditor } from '../editor/KeyframeEditor';

interface EffectCategory {
  id: string;
  name: string;
  icon: React.ReactNode;
  effects: Effect[];
}

interface Effect {
  id: string;
  name: string;
  description: string;
  preview?: string;
}

const EFFECT_CATEGORIES: EffectCategory[] = [
  {
    id: 'zoom',
    name: 'Zoom & Pan',
    icon: <ZoomIn className="w-4 h-4" />,
    effects: [
      { id: 'zoom-in', name: 'Zoom In', description: 'Gradual zoom in' },
      { id: 'zoom-out', name: 'Zoom Out', description: 'Gradual zoom out' },
      { id: 'ken-burns', name: 'Ken Burns', description: 'Slow pan & zoom' },
      { id: 'punch-in', name: 'Punch In', description: 'Quick emphasis zoom' },
    ],
  },
  {
    id: 'transitions',
    name: 'Transitions',
    icon: <Layers className="w-4 h-4" />,
    effects: [
      { id: 'fade', name: 'Fade', description: 'Smooth fade transition' },
      { id: 'dissolve', name: 'Dissolve', description: 'Cross dissolve' },
      { id: 'wipe', name: 'Wipe', description: 'Directional wipe' },
      { id: 'slide', name: 'Slide', description: 'Slide in/out' },
      { id: 'zoom-transition', name: 'Zoom', description: 'Zoom transition' },
    ],
  },
  {
    id: 'color',
    name: 'Color Grading',
    icon: <Palette className="w-4 h-4" />,
    effects: [
      { id: 'brightness', name: 'Brightness', description: 'Adjust brightness' },
      { id: 'contrast', name: 'Contrast', description: 'Adjust contrast' },
      { id: 'saturation', name: 'Saturation', description: 'Adjust saturation' },
      { id: 'temperature', name: 'Temperature', description: 'Warm/cool tones' },
      { id: 'vignette', name: 'Vignette', description: 'Edge darkening' },
    ],
  },
  {
    id: 'filters',
    name: 'Filters',
    icon: <Contrast className="w-4 h-4" />,
    effects: [
      { id: 'cinematic', name: 'Cinematic', description: 'Movie-like look' },
      { id: 'vintage', name: 'Vintage', description: 'Retro feel' },
      { id: 'b&w', name: 'Black & White', description: 'Monochrome' },
      { id: 'warm', name: 'Warm', description: 'Warm tones' },
      { id: 'cool', name: 'Cool', description: 'Cool tones' },
      { id: 'dramatic', name: 'Dramatic', description: 'High contrast' },
    ],
  },
  {
    id: 'blur',
    name: 'Blur & Focus',
    icon: <Focus className="w-4 h-4" />,
    effects: [
      { id: 'blur', name: 'Blur', description: 'Gaussian blur' },
      { id: 'motion-blur', name: 'Motion Blur', description: 'Directional blur' },
    ],
  },
];

export function EffectsPanel() {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showKeyframeEditor, setShowKeyframeEditor] = useState(false);

  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);
  const updateClip = useEditorStore((s) => s.updateClip);
  const getClipById = useEditorStore((s) => s.getClipById);

  const filteredCategories = EFFECT_CATEGORIES.filter((category) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      category.name.toLowerCase().includes(query) ||
      category.effects.some(
        (e) => e.name.toLowerCase().includes(query) || e.description.toLowerCase().includes(query)
      )
    );
  });

  // Filter presets with actual values
  const FILTER_PRESETS: Record<string, VideoFilter[]> = {
    'cinematic': [
      { type: 'contrast', intensity: 20, params: {} },
      { type: 'saturation', intensity: -10, params: {} },
      { type: 'vignette', intensity: 30, params: {} },
    ],
    'vintage': [
      { type: 'sepia', intensity: 40, params: {} },
      { type: 'contrast', intensity: -10, params: {} },
      { type: 'brightness', intensity: 10, params: {} },
    ],
    'b&w': [
      { type: 'grayscale', intensity: 100, params: {} },
      { type: 'contrast', intensity: 10, params: {} },
    ],
    'warm': [
      { type: 'saturation', intensity: 20, params: {} },
      { type: 'brightness', intensity: 5, params: {} },
    ],
    'cool': [
      { type: 'saturation', intensity: -20, params: {} },
      { type: 'brightness', intensity: -5, params: {} },
    ],
    'dramatic': [
      { type: 'contrast', intensity: 40, params: {} },
      { type: 'saturation', intensity: 30, params: {} },
      { type: 'vignette', intensity: 40, params: {} },
    ],
  };

  const handleApplyEffect = (effect: Effect) => {
    if (selectedClipIds.length === 0) {
      toast.error('Please select a clip first');
      return;
    }

    const clip = getClipById(selectedClipIds[0]);
    if (!clip) return;

    // Handle transitions
    if (['fade', 'dissolve', 'wipe', 'slide', 'zoom-transition'].includes(effect.id)) {
      setShowTransitionModal(true);
      setSelectedTransitionType(effect.id === 'zoom-transition' ? 'zoom-in' : effect.id as TransitionType);
      return;
    }

    // Handle zoom/pan effects
    if (['zoom-in', 'zoom-out', 'ken-burns', 'punch-in'].includes(effect.id)) {
      if (clip.type === 'image' && clip.data.type === 'image') {
        updateClip(clip.id, {
          data: {
            ...clip.data,
            animation: {
              type: effect.id as any,
              duration: clip.duration,
            },
          },
        });
        toast.success(`Applied ${effect.name} animation`);
      } else if (clip.type === 'video' && clip.data.type === 'video') {
        // For video, add keyframes for zoom
        const keyframes = clip.keyframes || {};
        const zoomKeyframes = effect.id === 'zoom-in'
          ? [
              { id: uuid(), time: 0, property: 'scale' as const, value: 1, easing: 'ease-in-out' as const },
              { id: uuid(), time: clip.duration, property: 'scale' as const, value: 1.3, easing: 'ease-in-out' as const },
            ]
          : effect.id === 'zoom-out'
          ? [
              { id: uuid(), time: 0, property: 'scale' as const, value: 1.3, easing: 'ease-in-out' as const },
              { id: uuid(), time: clip.duration, property: 'scale' as const, value: 1, easing: 'ease-in-out' as const },
            ]
          : effect.id === 'punch-in'
          ? [
              { id: uuid(), time: 0, property: 'scale' as const, value: 1, easing: 'ease-out' as const },
              { id: uuid(), time: 0.2, property: 'scale' as const, value: 1.2, easing: 'ease-in' as const },
              { id: uuid(), time: 0.5, property: 'scale' as const, value: 1, easing: 'ease-in-out' as const },
            ]
          : []; // ken-burns handled separately

        if (zoomKeyframes.length > 0) {
          updateClip(clip.id, {
            keyframes: {
              ...keyframes,
              scale: zoomKeyframes,
            },
          });
          toast.success(`Applied ${effect.name} effect`);
        }
      }
      return;
    }

    // Handle filter presets
    if (FILTER_PRESETS[effect.id]) {
      if ((clip.type === 'video' && clip.data.type === 'video') || (clip.type === 'image' && clip.data.type === 'image')) {
        updateClip(clip.id, {
          data: {
            ...clip.data,
            filters: FILTER_PRESETS[effect.id],
          },
        });
        toast.success(`Applied ${effect.name} preset`);
      }
      return;
    }

    // For individual effects, add to clip's filters
    if (clip.type === 'video' && clip.data.type === 'video') {
      const currentFilters = clip.data.filters || [];

      // Check if filter already exists
      const existingIndex = currentFilters.findIndex(f => f.type === effect.id);

      let newFilters: VideoFilter[];
      if (existingIndex >= 0) {
        // Update existing filter
        newFilters = [...currentFilters];
        newFilters[existingIndex] = {
          type: effect.id as any,
          intensity: 50, // Default intensity
          params: {},
        };
      } else {
        // Add new filter
        newFilters = [
          ...currentFilters,
          {
            type: effect.id as any,
            intensity: 50,
            params: {},
          },
        ];
      }

      updateClip(clip.id, {
        data: {
          ...clip.data,
          filters: newFilters,
        },
      });

      toast.success(`Applied ${effect.name} effect`);
    }
  };

  // Transition state
  const [showTransitionModal, setShowTransitionModal] = useState(false);
  const [selectedTransitionType, setSelectedTransitionType] = useState<TransitionType>('fade');
  const [transitionDuration, setTransitionDuration] = useState(0.5);
  const [transitionDirection, setTransitionDirection] = useState<'in' | 'out' | 'both'>('both');

  // Apply transition to selected clip
  const handleApplyTransition = useCallback(() => {
    if (selectedClipIds.length === 0) {
      toast.error('Please select a clip first');
      return;
    }

    const clip = getClipById(selectedClipIds[0]);
    if (!clip) return;

    const transition: Transition = {
      id: uuid(),
      type: selectedTransitionType,
      duration: transitionDuration,
      easing: 'ease-in-out',
    };

    const updates: Partial<typeof clip> = {};

    if (transitionDirection === 'in' || transitionDirection === 'both') {
      updates.transitionIn = transition;
    }
    if (transitionDirection === 'out' || transitionDirection === 'both') {
      updates.transitionOut = { ...transition, id: uuid() };
    }

    updateClip(clip.id, updates);
    toast.success(`Applied ${selectedTransitionType} transition`);
    setShowTransitionModal(false);
  }, [selectedClipIds, selectedTransitionType, transitionDuration, transitionDirection, getClipById, updateClip]);

  // Quick Actions handlers
  const handleQuickAction = useCallback((action: string) => {
    if (selectedClipIds.length === 0) {
      toast.error('Please select a clip first');
      return;
    }

    const clip = getClipById(selectedClipIds[0]);
    if (!clip) return;

    if (clip.type !== 'video' && clip.type !== 'image') {
      toast.error('This action only works on video/image clips');
      return;
    }

    const currentTransform = (clip.data as any).transform || { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

    switch (action) {
      case 'rotate':
        updateClip(clip.id, {
          data: {
            ...clip.data,
            transform: {
              ...currentTransform,
              rotation: (currentTransform.rotation + 90) % 360,
            },
          } as any,
        });
        toast.success('Rotated 90°');
        break;
      case 'position':
        // Reset position
        updateClip(clip.id, {
          data: {
            ...clip.data,
            transform: {
              ...currentTransform,
              x: 0,
              y: 0,
            },
          } as any,
        });
        toast.success('Position reset');
        break;
      case 'scale':
        // Toggle between 100% and 120%
        const newScale = currentTransform.scale === 1 ? 1.2 : 1;
        updateClip(clip.id, {
          data: {
            ...clip.data,
            transform: {
              ...currentTransform,
              scale: newScale,
            },
          } as any,
        });
        toast.success(`Scale: ${Math.round(newScale * 100)}%`);
        break;
      case 'adjust':
        // Open color grading category
        setSelectedCategory('color');
        break;
    }
  }, [selectedClipIds, getClipById, updateClip]);

  return (
    <div className="h-full flex flex-col">
      {/* Search */}
      <div className="p-3 border-b border-zinc-800">
        <input
          type="text"
          placeholder="Search effects..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full px-3 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
        />
      </div>

      {/* Keyframe Editor Button - Show when clip is selected */}
      {selectedClipIds.length > 0 && (
        <div className="p-3 border-b border-zinc-800">
          <motion.button
            onClick={() => setShowKeyframeEditor(!showKeyframeEditor)}
            className={cn(
              "w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-all",
              showKeyframeEditor
                ? "bg-violet-600/30 border border-violet-500/50 text-violet-300"
                : "bg-gradient-to-r from-violet-600/20 to-fuchsia-600/20 border border-violet-500/30 text-white hover:border-violet-500/50"
            )}
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.99 }}
          >
            <Diamond className="w-4 h-4 text-violet-400" />
            {showKeyframeEditor ? 'Hide Keyframe Editor' : 'Open Keyframe Editor'}
          </motion.button>
        </div>
      )}

      {/* Keyframe Editor Panel */}
      {showKeyframeEditor && selectedClipIds.length > 0 && (() => {
        const selectedClip = getClipById(selectedClipIds[0]);
        return selectedClip ? (
          <div className="border-b border-zinc-800 max-h-[300px] overflow-hidden">
            <KeyframeEditor clip={selectedClip} onClose={() => setShowKeyframeEditor(false)} />
          </div>
        ) : null;
      })()}

      {/* Categories */}
      <div className="flex-1 overflow-y-auto">
        {selectedCategory === null ? (
          <div className="p-2 space-y-1">
            {filteredCategories.map((category) => (
              <button
                key={category.id}
                onClick={() => setSelectedCategory(category.id)}
                className="w-full flex items-center gap-3 p-3 rounded-lg hover:bg-zinc-800 transition-colors text-left group"
              >
                <div className="p-2 bg-zinc-800 rounded-lg text-zinc-400 group-hover:text-white transition-colors">
                  {category.icon}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-white">{category.name}</p>
                  <p className="text-xs text-zinc-500">{category.effects.length} effects</p>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-zinc-400" />
              </button>
            ))}
          </div>
        ) : (
          <div>
            {/* Back button */}
            <button
              onClick={() => setSelectedCategory(null)}
              className="w-full flex items-center gap-2 p-3 border-b border-zinc-800 text-sm text-zinc-400 hover:text-white transition-colors"
            >
              <ChevronRight className="w-4 h-4 rotate-180" />
              Back to categories
            </button>

            {/* Effects list */}
            <div className="p-2 space-y-1">
              {EFFECT_CATEGORIES.find((c) => c.id === selectedCategory)?.effects.map((effect) => (
                <button
                  key={effect.id}
                  onClick={() => handleApplyEffect(effect)}
                  className="w-full flex items-center gap-3 p-2 rounded hover:bg-zinc-800 transition-colors text-left"
                >
                  {/* Preview thumbnail */}
                  <div className="w-12 h-12 bg-zinc-800 rounded flex items-center justify-center">
                    <Sparkles className="w-5 h-5 text-zinc-600" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm text-white">{effect.name}</p>
                    <p className="text-xs text-zinc-500">{effect.description}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="p-3 border-t border-zinc-800">
        <p className="text-xs text-zinc-500 mb-2">Quick Actions</p>
        <div className="grid grid-cols-4 gap-1">
          {[
            { icon: <RotateCw className="w-4 h-4" />, label: 'Rotate', action: 'rotate' },
            { icon: <Move className="w-4 h-4" />, label: 'Position', action: 'position' },
            { icon: <ZoomIn className="w-4 h-4" />, label: 'Scale', action: 'scale' },
            { icon: <Contrast className="w-4 h-4" />, label: 'Adjust', action: 'adjust' },
          ].map((item) => (
            <button
              key={item.label}
              onClick={() => handleQuickAction(item.action)}
              className="flex flex-col items-center gap-1 p-2 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors"
            >
              {item.icon}
              <span className="text-[10px]">{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Transition Modal */}
      <Dialog.Root open={showTransitionModal} onOpenChange={setShowTransitionModal}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50" />
          <Dialog.Content className={cn(
            "fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] max-h-[85vh] rounded-xl shadow-2xl z-50 overflow-hidden",
            glass.panel
          )}>
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-violet-400" />
                <Dialog.Title className="text-lg font-semibold text-white">
                  Add Transition
                </Dialog.Title>
              </div>
              <Dialog.Close asChild>
                <button className="p-1 text-zinc-500 hover:text-white rounded transition-colors">
                  <ChevronRight className="w-5 h-5 rotate-45" />
                </button>
              </Dialog.Close>
            </div>

            {/* Content */}
            <div className="p-4 space-y-4 max-h-[60vh] overflow-y-auto">
              {/* Transition Type Grid */}
              <div>
                <label className="block text-sm text-zinc-400 mb-3">Transition Type</label>
                <div className="grid grid-cols-4 gap-2">
                  {TRANSITION_PRESETS.filter(t => t.type !== 'none').map((preset) => (
                    <motion.button
                      key={preset.type}
                      onClick={() => setSelectedTransitionType(preset.type)}
                      className={cn(
                        'flex flex-col items-center gap-1 p-3 rounded-lg border transition-all',
                        selectedTransitionType === preset.type
                          ? 'border-violet-500 bg-violet-500/20'
                          : 'border-white/10 hover:border-white/20 bg-white/5'
                      )}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <div className={cn(
                        'w-8 h-8 rounded-lg flex items-center justify-center',
                        selectedTransitionType === preset.type
                          ? 'bg-violet-500/30'
                          : 'bg-white/10'
                      )}>
                        <Play className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] text-zinc-400">{preset.label}</span>
                    </motion.button>
                  ))}
                </div>
              </div>

              {/* Direction */}
              <div>
                <label className="block text-sm text-zinc-400 mb-2">Apply To</label>
                <div className="flex gap-2">
                  {(['in', 'out', 'both'] as const).map((dir) => (
                    <button
                      key={dir}
                      onClick={() => setTransitionDirection(dir)}
                      className={cn(
                        'flex-1 py-2 rounded-lg text-sm capitalize transition-colors',
                        transitionDirection === dir
                          ? 'bg-violet-600 text-white'
                          : 'bg-zinc-800 text-zinc-400 hover:text-white'
                      )}
                    >
                      {dir === 'in' ? 'Enter' : dir === 'out' ? 'Exit' : 'Both'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Duration */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm text-zinc-400">Duration</label>
                  <span className="text-sm text-white">{transitionDuration.toFixed(1)}s</span>
                </div>
                <Slider.Root
                  className="relative flex items-center select-none touch-none w-full h-5"
                  value={[transitionDuration]}
                  onValueChange={([value]) => setTransitionDuration(value)}
                  min={0.1}
                  max={2}
                  step={0.1}
                >
                  <Slider.Track className="bg-zinc-700 relative grow rounded-full h-1.5">
                    <Slider.Range className={cn('absolute rounded-full h-full', gradients.btnPrimary)} />
                  </Slider.Track>
                  <Slider.Thumb className="block w-4 h-4 bg-white rounded-full shadow-md focus:outline-none focus:ring-2 focus:ring-violet-500" />
                </Slider.Root>
              </div>

              {/* Preview */}
              <div className="p-4 bg-zinc-800/50 rounded-lg">
                <div className="text-xs text-zinc-500 mb-2">Preview</div>
                <div className="h-20 bg-black rounded-lg overflow-hidden relative">
                  <motion.div
                    key={`${selectedTransitionType}-${transitionDirection}`}
                    className="absolute inset-0 bg-gradient-to-br from-violet-500 to-fuchsia-500"
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: transitionDuration, ease: 'easeInOut' }}
                  />
                  <div className="absolute inset-0 flex items-center justify-center text-white/50 text-xs">
                    {selectedTransitionType}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-2 p-4 border-t border-white/10">
              <Dialog.Close asChild>
                <button className="px-4 py-2 text-sm text-zinc-400 hover:text-white transition-colors">
                  Cancel
                </button>
              </Dialog.Close>
              <button
                onClick={handleApplyTransition}
                className={cn(
                  'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors',
                  gradients.btnPrimary,
                  glow.violet
                )}
              >
                <CheckCircle className="w-4 h-4" />
                Apply Transition
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
