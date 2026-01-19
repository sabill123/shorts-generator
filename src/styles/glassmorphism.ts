/**
 * Glassmorphism Design System (Pro Edition)
 * Professional dark theme aimed at video editing productivity
 */

// Glass effect presets
export const glass = {
  // Main panel background - Deep black/grey for focus
  panel: 'bg-[#18181b]/95 backdrop-blur-xl border border-white/5 shadow-2xl',

  // Card component - Darker, cleaner
  card: 'bg-[#27272a]/40 backdrop-blur-md border border-white/5 rounded-lg',

  // Interactive card with hover
  cardInteractive: `
    bg-[#27272a]/30 backdrop-blur-md border border-white/5 rounded-lg
    hover:bg-[#27272a]/60 hover:border-white/10
    transition-all duration-150 ease-out
  `.replace(/\s+/g, ' ').trim(),

  // Button styles - Minimalist
  button: 'bg-white/5 hover:bg-white/10 border border-white/5 transition-all rounded-md',
  buttonActive: 'bg-[#3f3f46] text-white border-white/20 shadow-inner',

  // Input field - Professional look
  input: 'bg-black/40 border border-white/10 focus:border-white/30 focus:bg-black/60 transition-colors rounded-md text-sm',

  // Dropdown/Popover
  dropdown: 'bg-[#18181b] border border-white/10 shadow-2xl rounded-lg',

  // Tab bar
  tabBar: 'bg-[#121212] border-b border-white/5',
  tabActive: 'bg-[#27272a] text-white border-b-2 border-white',
  tabInactive: 'text-zinc-500 hover:text-zinc-300 hover:bg-white/5',

  // Toolbar
  toolbar: 'bg-[#121212] border-b border-white/5',
} as const;

// Glow effects - Toned down for professional use
export const glow = {
  // Pro Blue/White glow for primary elements
  primary: 'shadow-[0_0_20px_rgba(255,255,255,0.05)]',
  blue: 'shadow-[0_0_20px_rgba(59,130,246,0.15)]',

  // AI Feature Glow (Kept subtle)
  ai: 'shadow-[0_0_25px_rgba(168,85,247,0.15)]',
  violet: 'shadow-[0_0_20px_rgba(139,92,246,0.15)]',

  // Status glows
  success: 'shadow-[0_0_20px_rgba(34,197,94,0.15)]',
  green: 'shadow-[0_0_20px_rgba(34,197,94,0.15)]',
  warning: 'shadow-[0_0_20px_rgba(234,179,8,0.15)]',
  error: 'shadow-[0_0_20px_rgba(239,68,68,0.15)]',
} as const;

// Gradient presets - Professional Dark Gradients
export const gradients = {
  // Background gradients - Very subtle, mostly dark
  bgPrimary: 'bg-[#09090b]', // Zinc-950 equivalent, pure dark
  bgSubtle: 'bg-gradient-to-b from-[#18181b] to-[#09090b]',

  // Card gradients - Minimal
  cardDark: 'bg-gradient-to-br from-[#27272a]/50 to-[#18181b]/50',

  // Button gradients
  btnPrimary: 'bg-[#27272a] hover:bg-[#3f3f46] active:bg-[#52525b]',
  btnCallToAction: 'bg-white text-black hover:bg-zinc-200',

  // AI Badges
  badgeAI: 'bg-gradient-to-r from-violet-900/40 to-fuchsia-900/40',

  // Icon gradients
  iconViolet: 'text-violet-400',
} as const;

// Animation classes
export const animations = {
  fadeIn: 'animate-in fade-in duration-200',
  scaleHover: 'hover:scale-[1.01] transition-transform duration-150', // Reduced movement
  pulse: 'animate-pulse',
} as const;

// Bento Grid utilities
export const bento = {
  grid2: 'grid grid-cols-2 gap-2',
  grid3: 'grid grid-cols-3 gap-2',
  grid4: 'grid grid-cols-4 gap-2',
  gridAuto: 'grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-2',
  featured: 'col-span-2',

  // Tighter padding for pro tools
  cardSm: 'p-2',
  cardMd: 'p-3',
  cardLg: 'p-4',
} as const;

// Utility function to combine classes
export function cx(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}

// AI Feature specific styles - Professional AI integration
export const aiStyles = {
  // Minimal badge
  badge: 'px-1.5 py-0.5 text-[10px] uppercase tracking-wider font-bold rounded-sm bg-violet-500/10 text-violet-400 border border-violet-500/20',

  // Subtle highlight
  cardHighlight: 'border-violet-500/30 bg-violet-500/5',

  // Processing indicator
  processing: 'animate-spin text-white',

  // Status text
  success: 'text-emerald-400',
  error: 'text-red-400',
} as const;
