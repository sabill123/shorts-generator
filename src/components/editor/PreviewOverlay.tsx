/**
 * Preview Overlay Component
 *
 * Provides interactive overlay for selecting, moving, and resizing clips
 * directly on the preview canvas.
 */

import { useCallback, useRef, useState, useEffect, useMemo } from 'react';
import { useEditorStore } from '../../stores/editor-store';
import { cn } from '../../lib/utils';
import type { Clip, VideoClipData, ImageClipData, SubtitleClipData } from '../../types';

interface Transform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}

interface DragState {
  type: 'move' | 'resize-nw' | 'resize-ne' | 'resize-sw' | 'resize-se' | 'resize-n' | 'resize-s' | 'resize-e' | 'resize-w' | null;
  startX: number;
  startY: number;
  startTransform: Transform;
}

interface ClipBounds {
  id: string;
  type: Clip['type'];
  x: number;
  y: number;
  width: number;
  height: number;
  transform: Transform;
}

interface PreviewOverlayProps {
  containerWidth: number;
  containerHeight: number;
  compositionWidth: number;
  compositionHeight: number;
}

export function PreviewOverlay({
  containerWidth,
  containerHeight,
  compositionWidth,
  compositionHeight,
}: PreviewOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<DragState>({ type: null, startX: 0, startY: 0, startTransform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 } });
  const [hoveredClipId, setHoveredClipId] = useState<string | null>(null);

  const project = useEditorStore((s) => s.project);
  const currentTime = useEditorStore((s) => s.currentTime);
  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);
  const selectClip = useEditorStore((s) => s.selectClip);
  const clearSelection = useEditorStore((s) => s.clearSelection);

  // Calculate scale factor between composition and container
  const scale = useMemo(() => {
    const scaleX = containerWidth / compositionWidth;
    const scaleY = containerHeight / compositionHeight;
    return Math.min(scaleX, scaleY);
  }, [containerWidth, containerHeight, compositionWidth, compositionHeight]);

  // Calculate offset for centering
  const offset = useMemo(() => {
    const scaledWidth = compositionWidth * scale;
    const scaledHeight = compositionHeight * scale;
    return {
      x: (containerWidth - scaledWidth) / 2,
      y: (containerHeight - scaledHeight) / 2,
    };
  }, [containerWidth, containerHeight, compositionWidth, compositionHeight, scale]);

  // Get visible clips at current time
  const visibleClips = useMemo(() => {
    if (!project?.tracks) return [];

    const clips: ClipBounds[] = [];

    project.tracks.forEach(track => {
      track.clips.forEach(clip => {
        // Check if clip is visible at current time
        const clipEnd = clip.startTime + clip.duration;
        if (currentTime >= clip.startTime && currentTime < clipEnd) {
          // Only include video, image, and subtitle clips (visual clips)
          if (clip.type === 'video' || clip.type === 'image' || clip.type === 'subtitle') {
            const data = clip.data as VideoClipData | ImageClipData | SubtitleClipData;

            // Get existing transform or default
            const transform = (data as any).transform || { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

            // Calculate bounds based on clip type
            let bounds: ClipBounds;

            if (clip.type === 'subtitle') {
              // Subtitle positioning based on yPercent
              const subData = data as SubtitleClipData;
              const yPercent = subData.style?.yPercent || 80;
              const fontSize = subData.style?.fontSize || 48;
              const estimatedWidth = (subData.text?.length || 10) * fontSize * 0.6;
              const estimatedHeight = fontSize * 1.5;

              bounds = {
                id: clip.id,
                type: clip.type,
                x: (compositionWidth - estimatedWidth) / 2 + transform.x,
                y: (compositionHeight * yPercent / 100) - estimatedHeight / 2 + transform.y,
                width: estimatedWidth,
                height: estimatedHeight,
                transform,
              };
            } else {
              // Video/Image takes full composition size by default
              bounds = {
                id: clip.id,
                type: clip.type,
                x: transform.x,
                y: transform.y,
                width: compositionWidth * transform.scale,
                height: compositionHeight * transform.scale,
                transform,
              };
            }

            clips.push(bounds);
          }
        }
      });
    });

    return clips;
  }, [project, currentTime, compositionWidth, compositionHeight]);

  // Convert composition coordinates to screen coordinates
  const toScreen = useCallback((x: number, y: number) => ({
    x: x * scale + offset.x,
    y: y * scale + offset.y,
  }), [scale, offset]);

  // Handle clip selection
  const handleClipClick = useCallback((clipId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.shiftKey) {
      // Multi-select
      selectClip(clipId, true);
    } else {
      selectClip(clipId, false);
    }
  }, [selectClip]);

  // Handle background click (deselect)
  const handleBackgroundClick = useCallback(() => {
    clearSelection();
  }, [clearSelection]);

  // Handle drag start
  const handleDragStart = useCallback((
    clipId: string,
    type: DragState['type'],
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    e.preventDefault();

    const clip = visibleClips.find(c => c.id === clipId);
    if (!clip) return;

    setDragState({
      type,
      startX: e.clientX,
      startY: e.clientY,
      startTransform: { ...clip.transform },
    });

    // Select if not already selected
    if (!selectedClipIds.includes(clipId)) {
      selectClip(clipId, false);
    }
  }, [visibleClips, selectedClipIds, selectClip]);

  // Handle drag move
  // Use refs to avoid stale closure issues with frequently changing values
  const dragStateRef = useRef(dragState);
  const selectedClipIdsRef = useRef(selectedClipIds);

  useEffect(() => {
    dragStateRef.current = dragState;
  }, [dragState]);

  useEffect(() => {
    selectedClipIdsRef.current = selectedClipIds;
  }, [selectedClipIds]);

  useEffect(() => {
    if (dragState.type === null) return;

    const handleMouseMove = (e: MouseEvent) => {
      const currentDragState = dragStateRef.current;
      if (currentDragState.type === null) return;

      const deltaX = (e.clientX - currentDragState.startX) / scale;
      const deltaY = (e.clientY - currentDragState.startY) / scale;

      selectedClipIdsRef.current.forEach(clipId => {
        // Get the actual clip from store to preserve all data (use fresh state)
        const actualClip = useEditorStore.getState().getClipById(clipId);
        if (!actualClip) return;

        // Only update visual clips (video, image, subtitle) that have transform
        if (actualClip.type !== 'video' && actualClip.type !== 'image' && actualClip.type !== 'subtitle') {
          return;
        }

        let newTransform = { ...currentDragState.startTransform };

        switch (currentDragState.type) {
          case 'move':
            newTransform.x = currentDragState.startTransform.x + deltaX;
            newTransform.y = currentDragState.startTransform.y + deltaY;
            break;
          case 'resize-se':
            const scaleDelta = Math.max(0.1, 1 + (deltaX + deltaY) / 500);
            newTransform.scale = currentDragState.startTransform.scale * scaleDelta;
            break;
          case 'resize-nw':
            const scaleNW = Math.max(0.1, 1 - (deltaX + deltaY) / 500);
            newTransform.scale = currentDragState.startTransform.scale * scaleNW;
            break;
          // Add more resize handles as needed
        }

        // Update clip with merged data (preserve existing properties, only update transform)
        useEditorStore.getState().updateClip(clipId, {
          data: {
            ...actualClip.data,  // Keep all existing data (src, type, etc.)
            transform: newTransform,
          } as typeof actualClip.data,
        });
      });
    };

    const handleMouseUp = () => {
      setDragState({ type: null, startX: 0, startY: 0, startTransform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 } });
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [dragState.type, scale]); // Minimal dependencies - use refs and direct store access for fresh data

  // Render resize handles for selected clip
  const renderResizeHandles = useCallback((clip: ClipBounds) => {
    const screenPos = toScreen(clip.x, clip.y);
    const screenWidth = clip.width * scale;
    const screenHeight = clip.height * scale;

    const handleSize = 8;
    const handles = [
      { id: 'nw', x: -handleSize/2, y: -handleSize/2, cursor: 'nwse-resize' },
      { id: 'ne', x: screenWidth - handleSize/2, y: -handleSize/2, cursor: 'nesw-resize' },
      { id: 'sw', x: -handleSize/2, y: screenHeight - handleSize/2, cursor: 'nesw-resize' },
      { id: 'se', x: screenWidth - handleSize/2, y: screenHeight - handleSize/2, cursor: 'nwse-resize' },
    ];

    return handles.map(handle => (
      <div
        key={handle.id}
        className="absolute bg-white border-2 border-violet-500 rounded-sm"
        style={{
          left: screenPos.x + handle.x,
          top: screenPos.y + handle.y,
          width: handleSize,
          height: handleSize,
          cursor: handle.cursor,
        }}
        onMouseDown={(e) => handleDragStart(clip.id, `resize-${handle.id}` as DragState['type'], e)}
      />
    ));
  }, [toScreen, scale, handleDragStart]);

  return (
    <div
      ref={overlayRef}
      className="absolute inset-0 pointer-events-auto"
      onClick={handleBackgroundClick}
      style={{ cursor: dragState.type ? 'grabbing' : 'default' }}
    >
      {/* Clip overlays */}
      {visibleClips.map(clip => {
        const screenPos = toScreen(clip.x, clip.y);
        const screenWidth = clip.width * scale;
        const screenHeight = clip.height * scale;
        const isSelected = selectedClipIds.includes(clip.id);
        const isHovered = hoveredClipId === clip.id;

        return (
          <div key={clip.id}>
            {/* Clickable area */}
            <div
              className={cn(
                "absolute border-2 transition-colors cursor-move",
                isSelected
                  ? "border-violet-500 bg-violet-500/10"
                  : isHovered
                  ? "border-blue-400/50 bg-blue-400/5"
                  : "border-transparent"
              )}
              style={{
                left: screenPos.x,
                top: screenPos.y,
                width: screenWidth,
                height: screenHeight,
              }}
              onClick={(e) => handleClipClick(clip.id, e)}
              onMouseEnter={() => setHoveredClipId(clip.id)}
              onMouseLeave={() => setHoveredClipId(null)}
              onMouseDown={(e) => {
                if (isSelected) {
                  handleDragStart(clip.id, 'move', e);
                }
              }}
            >
              {/* Label */}
              {(isSelected || isHovered) && (
                <div className="absolute -top-6 left-0 px-2 py-0.5 bg-violet-500 text-white text-xs rounded">
                  {clip.type}
                </div>
              )}
            </div>

            {/* Resize handles for selected clips */}
            {isSelected && renderResizeHandles(clip)}
          </div>
        );
      })}

      {/* Instructions */}
      {selectedClipIds.length > 0 && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 px-3 py-1.5 bg-black/80 rounded-lg text-xs text-zinc-400">
          Drag to move • Drag corners to resize • Shift+Click for multi-select
        </div>
      )}
    </div>
  );
}
