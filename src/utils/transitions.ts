import type { Transition, TransitionType, EasingType } from '../types';

// Easing functions
export function applyEasing(t: number, easing: EasingType): number {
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
      if (t === 0) return 0;
      if (t === 1) return 1;
      return -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * c4);
    default:
      return t;
  }
}

// Transition renderer
export interface TransitionContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  progress: number; // 0 to 1
  transition: Transition;
  direction: 'in' | 'out';
  // For crossfade transitions
  fromCanvas?: HTMLCanvasElement;
  toCanvas?: HTMLCanvasElement;
}

// Apply transition effect to canvas
export function applyTransition(context: TransitionContext): void {
  const { ctx, width, height, progress, transition, direction } = context;
  const easedProgress = applyEasing(progress, transition.easing);

  // For 'out' transitions, reverse the progress
  const p = direction === 'out' ? 1 - easedProgress : easedProgress;

  switch (transition.type) {
    case 'fade':
      applyFade(ctx, p);
      break;
    case 'dissolve':
      applyDissolve(ctx, width, height, p);
      break;
    case 'wipe-left':
      applyWipe(ctx, width, height, p, 'left');
      break;
    case 'wipe-right':
      applyWipe(ctx, width, height, p, 'right');
      break;
    case 'wipe-up':
      applyWipe(ctx, width, height, p, 'up');
      break;
    case 'wipe-down':
      applyWipe(ctx, width, height, p, 'down');
      break;
    case 'slide-left':
      applySlide(ctx, width, height, p, 'left');
      break;
    case 'slide-right':
      applySlide(ctx, width, height, p, 'right');
      break;
    case 'slide-up':
      applySlide(ctx, width, height, p, 'up');
      break;
    case 'slide-down':
      applySlide(ctx, width, height, p, 'down');
      break;
    case 'zoom-in':
      applyZoom(ctx, width, height, p, 'in');
      break;
    case 'zoom-out':
      applyZoom(ctx, width, height, p, 'out');
      break;
    case 'spin':
      applySpin(ctx, width, height, p);
      break;
    case 'blur':
      applyBlurTransition(ctx, p, transition.params?.intensity || 20);
      break;
    case 'pixelate':
      applyPixelate(ctx, width, height, p, transition.params?.intensity || 20);
      break;
    case 'flash':
      applyFlash(ctx, width, height, p, transition.params?.color || '#ffffff');
      break;
  }
}

// Fade transition
function applyFade(ctx: CanvasRenderingContext2D, progress: number): void {
  ctx.globalAlpha = progress;
}

// Dissolve (noise-based fade)
function applyDissolve(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number
): void {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const threshold = progress * 255;

  for (let i = 0; i < data.length; i += 4) {
    // Simple pseudo-random based on position
    const noise = (((i / 4) * 9301 + 49297) % 233280) / 233280 * 255;
    if (noise > threshold) {
      data[i + 3] = 0; // Set alpha to 0
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

// Wipe transition
function applyWipe(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  direction: 'left' | 'right' | 'up' | 'down'
): void {
  ctx.save();
  ctx.beginPath();

  switch (direction) {
    case 'left':
      ctx.rect(0, 0, width * progress, height);
      break;
    case 'right':
      ctx.rect(width * (1 - progress), 0, width * progress, height);
      break;
    case 'up':
      ctx.rect(0, 0, width, height * progress);
      break;
    case 'down':
      ctx.rect(0, height * (1 - progress), width, height * progress);
      break;
  }

  ctx.clip();
}

// Slide transition
function applySlide(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  direction: 'left' | 'right' | 'up' | 'down'
): void {
  let translateX = 0;
  let translateY = 0;

  switch (direction) {
    case 'left':
      translateX = width * (1 - progress);
      break;
    case 'right':
      translateX = -width * (1 - progress);
      break;
    case 'up':
      translateY = height * (1 - progress);
      break;
    case 'down':
      translateY = -height * (1 - progress);
      break;
  }

  ctx.translate(translateX, translateY);
}

// Zoom transition
function applyZoom(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  direction: 'in' | 'out'
): void {
  const scale = direction === 'in' ? progress : 2 - progress;
  const centerX = width / 2;
  const centerY = height / 2;

  ctx.translate(centerX, centerY);
  ctx.scale(scale, scale);
  ctx.translate(-centerX, -centerY);
  ctx.globalAlpha = progress;
}

// Spin transition
function applySpin(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number
): void {
  const rotation = (1 - progress) * Math.PI * 2; // Full rotation
  const scale = progress;
  const centerX = width / 2;
  const centerY = height / 2;

  ctx.translate(centerX, centerY);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  ctx.translate(-centerX, -centerY);
  ctx.globalAlpha = progress;
}

// Blur transition
function applyBlurTransition(
  ctx: CanvasRenderingContext2D,
  progress: number,
  maxBlur: number
): void {
  const blurAmount = maxBlur * (1 - progress);
  ctx.filter = `blur(${blurAmount}px)`;
  ctx.globalAlpha = progress;
}

// Pixelate transition
function applyPixelate(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  maxPixelSize: number
): void {
  const pixelSize = Math.max(1, Math.floor(maxPixelSize * (1 - progress)));

  if (pixelSize > 1) {
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = Math.ceil(width / pixelSize);
    tempCanvas.height = Math.ceil(height / pixelSize);
    const tempCtx = tempCanvas.getContext('2d')!;

    // Scale down
    tempCtx.drawImage(ctx.canvas, 0, 0, tempCanvas.width, tempCanvas.height);

    // Clear and scale back up with nearest neighbor
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(tempCanvas, 0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
  }

  ctx.globalAlpha = progress;
}

// Flash transition
function applyFlash(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  color: string
): void {
  // Flash at the midpoint
  const flashIntensity = progress < 0.5
    ? progress * 2
    : 2 - progress * 2;

  ctx.globalAlpha = progress;

  // Draw flash overlay
  if (flashIntensity > 0) {
    ctx.save();
    ctx.globalAlpha = flashIntensity * 0.8;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

// Get transition progress for a clip at a specific time
export function getTransitionProgress(
  clipStartTime: number,
  clipDuration: number,
  currentTime: number,
  transition: Transition | undefined,
  direction: 'in' | 'out'
): { active: boolean; progress: number } {
  if (!transition || transition.type === 'none') {
    return { active: false, progress: 1 };
  }

  const relativeTime = currentTime - clipStartTime;

  if (direction === 'in') {
    if (relativeTime < transition.duration) {
      return {
        active: true,
        progress: relativeTime / transition.duration,
      };
    }
  } else {
    const exitStart = clipDuration - transition.duration;
    if (relativeTime > exitStart) {
      return {
        active: true,
        progress: (relativeTime - exitStart) / transition.duration,
      };
    }
  }

  return { active: false, progress: 1 };
}

// Crossfade between two clips (for transitions between clips)
export function renderCrossfade(
  ctx: CanvasRenderingContext2D,
  fromCanvas: HTMLCanvasElement,
  toCanvas: HTMLCanvasElement,
  progress: number,
  transition: Transition
): void {
  const easedProgress = applyEasing(progress, transition.easing);

  // Draw 'from' clip with decreasing opacity
  ctx.globalAlpha = 1 - easedProgress;
  ctx.drawImage(fromCanvas, 0, 0);

  // Draw 'to' clip with increasing opacity
  ctx.globalAlpha = easedProgress;
  ctx.drawImage(toCanvas, 0, 0);

  ctx.globalAlpha = 1;
}

// Transition presets for UI
export const TRANSITION_PRESETS: { type: TransitionType; label: string; category: string }[] = [
  { type: 'none', label: 'None', category: 'Basic' },
  { type: 'fade', label: 'Fade', category: 'Basic' },
  { type: 'dissolve', label: 'Dissolve', category: 'Basic' },
  { type: 'wipe-left', label: 'Wipe Left', category: 'Wipe' },
  { type: 'wipe-right', label: 'Wipe Right', category: 'Wipe' },
  { type: 'wipe-up', label: 'Wipe Up', category: 'Wipe' },
  { type: 'wipe-down', label: 'Wipe Down', category: 'Wipe' },
  { type: 'slide-left', label: 'Slide Left', category: 'Slide' },
  { type: 'slide-right', label: 'Slide Right', category: 'Slide' },
  { type: 'slide-up', label: 'Slide Up', category: 'Slide' },
  { type: 'slide-down', label: 'Slide Down', category: 'Slide' },
  { type: 'zoom-in', label: 'Zoom In', category: 'Zoom' },
  { type: 'zoom-out', label: 'Zoom Out', category: 'Zoom' },
  { type: 'spin', label: 'Spin', category: 'Special' },
  { type: 'blur', label: 'Blur', category: 'Special' },
  { type: 'pixelate', label: 'Pixelate', category: 'Special' },
  { type: 'flash', label: 'Flash', category: 'Special' },
];
