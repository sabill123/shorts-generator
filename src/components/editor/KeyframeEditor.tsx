import { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Diamond,
  Trash2,
  ChevronDown,
  ChevronRight,
  Move,
  RotateCw,
  Maximize2,
  Eye,
  Volume2,
  Sun,
  Contrast,
  Droplets,
} from 'lucide-react';
import { useEditorStore } from '../../stores/editor-store';
import { cn } from '../../lib/utils';
import { glass } from '../../styles/glassmorphism';
import type { Keyframe, KeyframeProperty, EasingType, Clip } from '../../types';
import { v4 as uuid } from 'uuid';

// Property groups for organization
const PROPERTY_GROUPS = [
  {
    name: 'Transform',
    icon: Move,
    properties: [
      { id: 'positionX', label: 'Position X', icon: Move, defaultValue: 0, min: -1000, max: 1000 },
      { id: 'positionY', label: 'Position Y', icon: Move, defaultValue: 0, min: -1000, max: 1000 },
      { id: 'scale', label: 'Scale', icon: Maximize2, defaultValue: 1, min: 0, max: 5, step: 0.01 },
      { id: 'rotation', label: 'Rotation', icon: RotateCw, defaultValue: 0, min: -360, max: 360 },
      { id: 'opacity', label: 'Opacity', icon: Eye, defaultValue: 1, min: 0, max: 1, step: 0.01 },
    ],
  },
  {
    name: 'Audio',
    icon: Volume2,
    properties: [
      { id: 'volume', label: 'Volume', icon: Volume2, defaultValue: 1, min: 0, max: 2, step: 0.01 },
    ],
  },
  {
    name: 'Effects',
    icon: Sun,
    properties: [
      { id: 'brightness', label: 'Brightness', icon: Sun, defaultValue: 0, min: -100, max: 100 },
      { id: 'contrast', label: 'Contrast', icon: Contrast, defaultValue: 0, min: -100, max: 100 },
      { id: 'saturation', label: 'Saturation', icon: Droplets, defaultValue: 0, min: -100, max: 100 },
      { id: 'blur', label: 'Blur', icon: Eye, defaultValue: 0, min: 0, max: 50 },
    ],
  },
];

const EASING_OPTIONS: { id: EasingType; label: string }[] = [
  { id: 'linear', label: 'Linear' },
  { id: 'ease-in', label: 'Ease In' },
  { id: 'ease-out', label: 'Ease Out' },
  { id: 'ease-in-out', label: 'Ease In Out' },
  { id: 'ease-in-cubic', label: 'Ease In Cubic' },
  { id: 'ease-out-cubic', label: 'Ease Out Cubic' },
  { id: 'ease-in-out-cubic', label: 'Ease In Out Cubic' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'elastic', label: 'Elastic' },
];

interface KeyframeEditorProps {
  clip: Clip;
  onClose?: () => void;
}

export function KeyframeEditor({ clip, onClose }: KeyframeEditorProps) {
  const currentTime = useEditorStore((s) => s.currentTime);
  const updateClip = useEditorStore((s) => s.updateClip);

  const [expandedGroups, setExpandedGroups] = useState<string[]>(['Transform']);
  const [selectedKeyframes, setSelectedKeyframes] = useState<string[]>([]);
  const [zoom] = useState(1);

  // Time relative to clip
  const relativeTime = currentTime - clip.startTime;
  const clipDuration = clip.duration;

  // Get keyframes for this clip
  const keyframes = clip.keyframes || {};

  // Add keyframe
  const addKeyframe = useCallback((property: KeyframeProperty, value: number) => {
    const newKeyframe: Keyframe = {
      id: uuid(),
      time: relativeTime,
      property,
      value,
      easing: 'ease-in-out',
    };

    const propertyKeyframes = [...(keyframes[property] || [])];

    // Remove existing keyframe at same time
    const existingIndex = propertyKeyframes.findIndex(k => Math.abs(k.time - relativeTime) < 0.01);
    if (existingIndex >= 0) {
      propertyKeyframes[existingIndex] = newKeyframe;
    } else {
      propertyKeyframes.push(newKeyframe);
      propertyKeyframes.sort((a, b) => a.time - b.time);
    }

    updateClip(clip.id, {
      keyframes: {
        ...keyframes,
        [property]: propertyKeyframes,
      },
    });
  }, [clip.id, keyframes, relativeTime, updateClip]);

  // Remove keyframe
  const removeKeyframe = useCallback((property: KeyframeProperty, keyframeId: string) => {
    const propertyKeyframes = (keyframes[property] || []).filter(k => k.id !== keyframeId);

    updateClip(clip.id, {
      keyframes: {
        ...keyframes,
        [property]: propertyKeyframes,
      },
    });
  }, [clip.id, keyframes, updateClip]);

  // Update keyframe
  const updateKeyframe = useCallback((property: KeyframeProperty, keyframeId: string, updates: Partial<Keyframe>) => {
    const propertyKeyframes = (keyframes[property] || []).map(k =>
      k.id === keyframeId ? { ...k, ...updates } : k
    );

    updateClip(clip.id, {
      keyframes: {
        ...keyframes,
        [property]: propertyKeyframes,
      },
    });
  }, [clip.id, keyframes, updateClip]);

  // Get interpolated value at current time
  const getValueAtTime = useCallback((property: KeyframeProperty, defaultValue: number): number => {
    const propertyKeyframes = keyframes[property] || [];
    if (propertyKeyframes.length === 0) return defaultValue;

    // Find surrounding keyframes
    const before = propertyKeyframes.filter(k => k.time <= relativeTime).pop();
    const after = propertyKeyframes.find(k => k.time > relativeTime);

    if (!before && !after) return defaultValue;
    if (!before) return after!.value;
    if (!after) return before.value;

    // Interpolate
    const t = (relativeTime - before.time) / (after.time - before.time);
    const easedT = applyEasing(t, before.easing);
    return before.value + (after.value - before.value) * easedT;
  }, [keyframes, relativeTime]);

  // Toggle group expansion
  const toggleGroup = (groupName: string) => {
    setExpandedGroups(prev =>
      prev.includes(groupName)
        ? prev.filter(g => g !== groupName)
        : [...prev, groupName]
    );
  };

  // Convert time to position
  const timeToPosition = (time: number) => (time / clipDuration) * 100 * zoom;
  const positionToTime = (position: number) => (position / (100 * zoom)) * clipDuration;

  return (
    <div className={cn('flex flex-col h-full', glass.panel, 'rounded-xl')}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Diamond className="w-4 h-4 text-violet-400" />
          <span className="text-sm font-medium">Keyframe Editor</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-400">
            {relativeTime.toFixed(2)}s / {clipDuration.toFixed(2)}s
          </span>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 hover:bg-white/10 rounded transition-colors"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Property Groups */}
      <div className="flex-1 overflow-y-auto">
        {PROPERTY_GROUPS.map(group => (
          <div key={group.name} className="border-b border-white/5">
            {/* Group Header */}
            <button
              onClick={() => toggleGroup(group.name)}
              className="w-full flex items-center gap-2 px-4 py-2 hover:bg-white/5 transition-colors"
            >
              {expandedGroups.includes(group.name) ? (
                <ChevronDown className="w-3 h-3 text-zinc-400" />
              ) : (
                <ChevronRight className="w-3 h-3 text-zinc-400" />
              )}
              <group.icon className="w-4 h-4 text-zinc-400" />
              <span className="text-sm text-zinc-300">{group.name}</span>
            </button>

            {/* Properties */}
            {expandedGroups.includes(group.name) && (
              <div className="px-2 pb-2">
                {group.properties.map(prop => {
                  const propertyKeyframes = keyframes[prop.id as KeyframeProperty] || [];
                  const currentValue = getValueAtTime(prop.id as KeyframeProperty, prop.defaultValue);
                  const hasKeyframeAtTime = propertyKeyframes.some(k => Math.abs(k.time - relativeTime) < 0.01);

                  return (
                    <div key={prop.id} className="mb-2">
                      {/* Property Header */}
                      <div className="flex items-center gap-2 px-2 py-1">
                        <prop.icon className="w-3 h-3 text-zinc-500" />
                        <span className="text-xs text-zinc-400 flex-1">{prop.label}</span>

                        {/* Current Value Input */}
                        <input
                          type="number"
                          value={currentValue.toFixed(2)}
                          onChange={(e) => {
                            const value = parseFloat(e.target.value);
                            if (!isNaN(value)) {
                              addKeyframe(prop.id as KeyframeProperty, value);
                            }
                          }}
                          className="w-16 px-1.5 py-0.5 text-xs bg-zinc-800 border border-zinc-700 rounded text-right"
                          step={prop.step || 1}
                          min={prop.min}
                          max={prop.max}
                        />

                        {/* Add Keyframe Button */}
                        <motion.button
                          onClick={() => addKeyframe(prop.id as KeyframeProperty, currentValue)}
                          className={cn(
                            'p-1 rounded transition-colors',
                            hasKeyframeAtTime
                              ? 'bg-violet-500/30 text-violet-300'
                              : 'hover:bg-white/10 text-zinc-400'
                          )}
                          whileHover={{ scale: 1.1 }}
                          whileTap={{ scale: 0.9 }}
                        >
                          <Diamond className="w-3 h-3" />
                        </motion.button>
                      </div>

                      {/* Keyframe Timeline */}
                      <div className="relative h-6 mx-2 bg-zinc-800/50 rounded overflow-hidden">
                        {/* Time indicator */}
                        <div
                          className="absolute top-0 bottom-0 w-px bg-red-500 z-10"
                          style={{ left: `${timeToPosition(relativeTime)}%` }}
                        />

                        {/* Keyframes */}
                        {propertyKeyframes.map(kf => (
                          <motion.div
                            key={kf.id}
                            className={cn(
                              'absolute top-1/2 -translate-y-1/2 w-3 h-3 cursor-pointer',
                              selectedKeyframes.includes(kf.id)
                                ? 'text-violet-400'
                                : 'text-yellow-400 hover:text-yellow-300'
                            )}
                            style={{ left: `calc(${timeToPosition(kf.time)}% - 6px)` }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (e.shiftKey) {
                                setSelectedKeyframes(prev =>
                                  prev.includes(kf.id)
                                    ? prev.filter(id => id !== kf.id)
                                    : [...prev, kf.id]
                                );
                              } else {
                                setSelectedKeyframes([kf.id]);
                              }
                            }}
                            onDoubleClick={() => removeKeyframe(prop.id as KeyframeProperty, kf.id)}
                            drag="x"
                            dragConstraints={{ left: 0, right: 100 }}
                            dragMomentum={false}
                            onDragEnd={(_, info) => {
                              const newTime = Math.max(0, Math.min(clipDuration,
                                kf.time + positionToTime(info.offset.x)
                              ));
                              updateKeyframe(prop.id as KeyframeProperty, kf.id, { time: newTime });
                            }}
                            whileHover={{ scale: 1.2 }}
                          >
                            <Diamond className="w-full h-full fill-current" />
                          </motion.div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Selected Keyframe Properties */}
      {selectedKeyframes.length > 0 && (
        <div className="p-4 border-t border-white/10">
          <div className="text-xs text-zinc-400 mb-2">
            {selectedKeyframes.length} keyframe(s) selected
          </div>
          <div className="flex items-center gap-2">
            <select
              className="flex-1 px-2 py-1 text-xs bg-zinc-800 border border-zinc-700 rounded"
              onChange={(e) => {
                const easing = e.target.value as EasingType;
                // Update all selected keyframes
                Object.entries(keyframes).forEach(([property, kfs]) => {
                  kfs.forEach(kf => {
                    if (selectedKeyframes.includes(kf.id)) {
                      updateKeyframe(property as KeyframeProperty, kf.id, { easing });
                    }
                  });
                });
              }}
            >
              {EASING_OPTIONS.map(opt => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
            <button
              onClick={() => {
                Object.entries(keyframes).forEach(([property, kfs]) => {
                  kfs.forEach(kf => {
                    if (selectedKeyframes.includes(kf.id)) {
                      removeKeyframe(property as KeyframeProperty, kf.id);
                    }
                  });
                });
                setSelectedKeyframes([]);
              }}
              className="p-1.5 bg-red-500/20 text-red-400 rounded hover:bg-red-500/30 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Easing functions
function applyEasing(t: number, easing: EasingType): number {
  switch (easing) {
    case 'linear':
      return t;
    case 'ease-in':
      return t * t;
    case 'ease-out':
      return 1 - (1 - t) * (1 - t);
    case 'ease-in-out':
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case 'ease-in-cubic':
      return t * t * t;
    case 'ease-out-cubic':
      return 1 - Math.pow(1 - t, 3);
    case 'ease-in-out-cubic':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    case 'bounce':
      const n1 = 7.5625;
      const d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
      if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
      return n1 * (t -= 2.625 / d1) * t + 0.984375;
    case 'elastic':
      const c4 = (2 * Math.PI) / 3;
      return t === 0 ? 0 : t === 1 ? 1 : -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * c4);
    default:
      return t;
  }
}

// Export easing function for use in Preview
export { applyEasing };
