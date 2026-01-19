/**
 * Keyboard shortcuts hook for editor
 * Provides global keyboard shortcuts for common editing operations
 */

import { useEffect, useCallback } from 'react';
import { useEditorStore } from '../stores/editor-store';
import { toast } from 'sonner';

export function useKeyboardShortcuts() {
  const togglePlayback = useEditorStore((s) => s.togglePlayback);
  const play = useEditorStore((s) => s.play);
  const pause = useEditorStore((s) => s.pause);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const stepForward = useEditorStore((s) => s.stepForward);
  const stepBackward = useEditorStore((s) => s.stepBackward);
  const seekToStart = useEditorStore((s) => s.seekToStart);
  const seekToEnd = useEditorStore((s) => s.seekToEnd);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const canUndo = useEditorStore((s) => s.canUndo);
  const canRedo = useEditorStore((s) => s.canRedo);
  const saveProject = useEditorStore((s) => s.saveProject);
  const saveProjectAs = useEditorStore((s) => s.saveProjectAs);
  const loadProjectFromDisk = useEditorStore((s) => s.loadProjectFromDisk);
  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);
  const removeClip = useEditorStore((s) => s.removeClip);
  const duplicateClip = useEditorStore((s) => s.duplicateClip);
  const splitClip = useEditorStore((s) => s.splitClip);
  const getClipById = useEditorStore((s) => s.getClipById);
  const currentTime = useEditorStore((s) => s.currentTime);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const zoomIn = useEditorStore((s) => s.zoomIn);
  const zoomOut = useEditorStore((s) => s.zoomOut);
  const zoomToFit = useEditorStore((s) => s.zoomToFit);
  const clearSelection = useEditorStore((s) => s.clearSelection);

  // New features
  const setInPoint = useEditorStore((s) => s.setInPoint);
  const setOutPoint = useEditorStore((s) => s.setOutPoint);
  const goToInPoint = useEditorStore((s) => s.goToInPoint);
  const goToOutPoint = useEditorStore((s) => s.goToOutPoint);
  const toggleSnap = useEditorStore((s) => s.toggleSnap);
  const toggleLoop = useEditorStore((s) => s.toggleLoop);
  const copySelectedClips = useEditorStore((s) => s.copySelectedClips);
  const cutSelectedClips = useEditorStore((s) => s.cutSelectedClips);
  const pasteClips = useEditorStore((s) => s.pasteClips);
  const rippleDelete = useEditorStore((s) => s.rippleDelete);
  const setPlaybackRate = useEditorStore((s) => s.setPlaybackRate);
  const playbackRate = useEditorStore((s) => s.playbackRate);
  const nudgeSelectedClips = useEditorStore((s) => s.nudgeSelectedClips);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    // Ignore if user is typing in an input field
    const target = e.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
      return;
    }

    const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
    const modKey = isMac ? e.metaKey : e.ctrlKey;

    // Playback controls
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      togglePlayback();
      return;
    }

    // Arrow key navigation / Clip nudge
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (e.altKey && selectedClipIds.length > 0) {
        // Alt+Arrow: Nudge selected clips
        // Shift+Alt+Arrow: Fine nudge (1 frame = 1/30 sec)
        const frameTime = 1 / 30; // Assume 30fps
        const nudgeAmount = e.shiftKey ? frameTime : frameTime * 5; // 1 frame or 5 frames
        nudgeSelectedClips(nudgeAmount);
        toast.info(`클립 ${e.shiftKey ? '1프레임' : '5프레임'} 이동`);
      } else if (e.shiftKey) {
        stepForward(10); // 10 frames
      } else {
        stepForward(1);
      }
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (e.altKey && selectedClipIds.length > 0) {
        // Alt+Arrow: Nudge selected clips
        const frameTime = 1 / 30;
        const nudgeAmount = e.shiftKey ? frameTime : frameTime * 5;
        nudgeSelectedClips(-nudgeAmount);
        toast.info(`클립 ${e.shiftKey ? '1프레임' : '5프레임'} 이동`);
      } else if (e.shiftKey) {
        stepBackward(10);
      } else {
        stepBackward(1);
      }
      return;
    }

    // Home/End
    if (e.key === 'Home') {
      e.preventDefault();
      seekToStart();
      return;
    }

    if (e.key === 'End') {
      e.preventDefault();
      seekToEnd();
      return;
    }

    // Undo/Redo
    if (modKey && e.key === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        if (canRedo()) {
          redo();
          toast.info('Redo');
        }
      } else {
        if (canUndo()) {
          undo();
          toast.info('Undo');
        }
      }
      return;
    }

    if (modKey && e.key === 'y') {
      e.preventDefault();
      if (canRedo()) {
        redo();
        toast.info('Redo');
      }
      return;
    }

    // Save
    if (modKey && e.key === 's') {
      e.preventDefault();
      if (e.shiftKey) {
        saveProjectAs().then(saved => {
          if (saved) toast.success('Project saved as new file');
        });
      } else {
        saveProject().then(saved => {
          if (saved) toast.success('Project saved');
        });
      }
      return;
    }

    // Open
    if (modKey && e.key === 'o') {
      e.preventDefault();
      loadProjectFromDisk().then(loaded => {
        if (loaded) toast.success('Project loaded');
      });
      return;
    }

    // Delete selected clips
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selectedClipIds.length > 0) {
        e.preventDefault();
        selectedClipIds.forEach(id => removeClip(id));
        toast.info(`Deleted ${selectedClipIds.length} clip(s)`);
      }
      return;
    }

    // Duplicate
    if (modKey && e.key === 'd') {
      e.preventDefault();
      if (selectedClipIds.length > 0) {
        selectedClipIds.forEach(id => duplicateClip(id));
        toast.info(`Duplicated ${selectedClipIds.length} clip(s)`);
      }
      return;
    }

    // Split clip at playhead
    if (modKey && e.key === 'b') {
      e.preventDefault();
      if (selectedClipIds.length > 0) {
        const clip = getClipById(selectedClipIds[0]);
        if (clip && currentTime > clip.startTime && currentTime < clip.startTime + clip.duration) {
          splitClip(clip.id, currentTime);
          toast.info('Clip split');
        }
      }
      return;
    }

    // Tool shortcuts
    if (e.key === 'v' || e.key === 'V') {
      setActiveTool('select');
      toast.info('Select tool');
      return;
    }

    if (e.key === 'c' || e.key === 'C') {
      if (!modKey) { // Don't interfere with copy
        setActiveTool('cut');
        toast.info('Cut tool');
      }
      return;
    }

    if (e.key === 't' || e.key === 'T') {
      setActiveTool('trim');
      toast.info('Trim tool');
      return;
    }

    // Zoom
    if (modKey && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      zoomIn();
      return;
    }

    if (modKey && e.key === '-') {
      e.preventDefault();
      zoomOut();
      return;
    }

    if (modKey && e.key === '0') {
      e.preventDefault();
      zoomToFit();
      return;
    }

    // Escape - clear selection
    if (e.key === 'Escape') {
      clearSelection();
      return;
    }

    // J/K/L - shuttle playback (like professional video editors)
    // J: reverse (decrease speed or step back)
    // K: pause
    // L: forward (increase speed or step forward)
    if (e.key === 'j' || e.key === 'J') {
      e.preventDefault();
      if (isPlaying) {
        // Decrease playback rate
        const rates = [0.25, 0.5, 1, 1.5, 2];
        const currentIndex = rates.indexOf(playbackRate);
        if (currentIndex > 0) {
          setPlaybackRate(rates[currentIndex - 1]);
          toast.info(`${rates[currentIndex - 1]}x`);
        } else {
          pause();
          stepBackward(5);
        }
      } else {
        stepBackward(5);
      }
      return;
    }

    if (e.key === 'k' || e.key === 'K') {
      e.preventDefault();
      pause();
      return;
    }

    if (e.key === 'l' && !modKey) { // 'l' without modifier (Ctrl+L might be used elsewhere)
      e.preventDefault();
      if (isPlaying) {
        // Increase playback rate
        const rates = [0.25, 0.5, 1, 1.5, 2];
        const currentIndex = rates.indexOf(playbackRate);
        if (currentIndex < rates.length - 1) {
          setPlaybackRate(rates[currentIndex + 1]);
          toast.info(`${rates[currentIndex + 1]}x`);
        }
      } else {
        play();
      }
      return;
    }

    // Copy/Cut/Paste
    if (modKey && e.key === 'c' && selectedClipIds.length > 0) {
      e.preventDefault();
      copySelectedClips();
      toast.info(`Copied ${selectedClipIds.length} clip(s)`);
      return;
    }

    if (modKey && e.key === 'x' && selectedClipIds.length > 0) {
      e.preventDefault();
      cutSelectedClips();
      toast.info(`Cut ${selectedClipIds.length} clip(s)`);
      return;
    }

    if (modKey && e.key === 'v') {
      e.preventDefault();
      pasteClips();
      toast.info('Pasted clips');
      return;
    }

    // In/Out points
    if (e.key === 'i' || e.key === 'I') {
      e.preventDefault();
      setInPoint();
      toast.info('In point set');
      return;
    }

    if (e.key === 'o' || e.key === 'O') {
      if (!modKey) { // Don't interfere with Open
        e.preventDefault();
        setOutPoint();
        toast.info('Out point set');
      }
      return;
    }

    // Go to In/Out points
    if (e.shiftKey && e.key === 'I') {
      e.preventDefault();
      goToInPoint();
      return;
    }

    if (e.shiftKey && e.key === 'O') {
      e.preventDefault();
      goToOutPoint();
      return;
    }

    // Snap toggle
    if (e.key === 's' || e.key === 'S') {
      if (!modKey) { // Don't interfere with Save
        e.preventDefault();
        toggleSnap();
        toast.info('Snap toggled');
      }
      return;
    }

    // Loop toggle
    if (e.key === 'g' || e.key === 'G') {
      e.preventDefault();
      toggleLoop();
      toast.info('Loop toggled');
      return;
    }

    // Ripple delete (Shift+Delete)
    if (e.shiftKey && (e.key === 'Delete' || e.key === 'Backspace')) {
      if (selectedClipIds.length > 0) {
        e.preventDefault();
        selectedClipIds.forEach(id => rippleDelete(id));
        toast.info(`Ripple deleted ${selectedClipIds.length} clip(s)`);
      }
      return;
    }
  }, [
    togglePlayback,
    play,
    pause,
    isPlaying,
    stepForward,
    stepBackward,
    seekToStart,
    seekToEnd,
    undo,
    redo,
    canUndo,
    canRedo,
    saveProject,
    saveProjectAs,
    loadProjectFromDisk,
    selectedClipIds,
    removeClip,
    duplicateClip,
    splitClip,
    getClipById,
    currentTime,
    setActiveTool,
    zoomIn,
    zoomOut,
    zoomToFit,
    clearSelection,
    setInPoint,
    setOutPoint,
    goToInPoint,
    goToOutPoint,
    toggleSnap,
    toggleLoop,
    copySelectedClips,
    cutSelectedClips,
    pasteClips,
    rippleDelete,
    setPlaybackRate,
    playbackRate,
    nudgeSelectedClips,
  ]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);

  return null;
}

// Shortcuts reference for help display
export const KEYBOARD_SHORTCUTS = [
  { category: 'Playback', shortcuts: [
    { keys: 'Space', description: 'Play/Pause' },
    { keys: 'J', description: 'Decrease speed / Step back' },
    { keys: 'K', description: 'Pause' },
    { keys: 'L', description: 'Increase speed / Play' },
    { keys: '→', description: 'Step forward 1 frame' },
    { keys: '←', description: 'Step backward 1 frame' },
    { keys: 'Shift + →', description: 'Step forward 10 frames' },
    { keys: 'Shift + ←', description: 'Step backward 10 frames' },
    { keys: 'Home', description: 'Go to start' },
    { keys: 'End', description: 'Go to end' },
    { keys: 'G', description: 'Toggle loop' },
  ]},
  { category: 'Edit', shortcuts: [
    { keys: '⌘/Ctrl + Z', description: 'Undo' },
    { keys: '⌘/Ctrl + Shift + Z', description: 'Redo' },
    { keys: '⌘/Ctrl + C', description: 'Copy clips' },
    { keys: '⌘/Ctrl + X', description: 'Cut clips' },
    { keys: '⌘/Ctrl + V', description: 'Paste clips' },
    { keys: '⌘/Ctrl + S', description: 'Save project' },
    { keys: '⌘/Ctrl + Shift + S', description: 'Save project as' },
    { keys: '⌘/Ctrl + O', description: 'Open project' },
    { keys: 'Delete', description: 'Delete selected clips' },
    { keys: 'Shift + Delete', description: 'Ripple delete' },
    { keys: '⌘/Ctrl + D', description: 'Duplicate selected clips' },
    { keys: '⌘/Ctrl + B', description: 'Split clip at playhead' },
    { keys: 'Alt + →', description: 'Nudge clip right 5 frames' },
    { keys: 'Alt + ←', description: 'Nudge clip left 5 frames' },
    { keys: 'Shift + Alt + →', description: 'Nudge clip right 1 frame' },
    { keys: 'Shift + Alt + ←', description: 'Nudge clip left 1 frame' },
  ]},
  { category: 'Mark', shortcuts: [
    { keys: 'I', description: 'Set In point' },
    { keys: 'O', description: 'Set Out point' },
    { keys: 'Shift + I', description: 'Go to In point' },
    { keys: 'Shift + O', description: 'Go to Out point' },
  ]},
  { category: 'Tools', shortcuts: [
    { keys: 'V', description: 'Select tool' },
    { keys: 'C', description: 'Cut tool' },
    { keys: 'T', description: 'Trim tool' },
    { keys: 'S', description: 'Toggle snap' },
  ]},
  { category: 'View', shortcuts: [
    { keys: '⌘/Ctrl + +', description: 'Zoom in' },
    { keys: '⌘/Ctrl + -', description: 'Zoom out' },
    { keys: '⌘/Ctrl + 0', description: 'Fit to window' },
    { keys: 'Escape', description: 'Clear selection' },
  ]},
];
