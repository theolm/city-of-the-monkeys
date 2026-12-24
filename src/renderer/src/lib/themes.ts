export type ThemeMode = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'
export type ChatFontSize = 'compact' | 'default' | 'comfortable'

export type ColorSchemeId =
  | 'midnight-indigo'
  | 'yogurt-violet'
  | 'forest-emerald'
  | 'graphite-teal'
  | 'editorial-rose'
  | 'pure-ink'
  | 'stone-ochre'

export type ColorSchemeDefinition = {
  id: ColorSchemeId
  name: string
  description: string
  isDefault?: boolean
  preview: {
    light: { sidebar: string; canvas: string; ink: string; accent: string }
    dark: { sidebar: string; canvas: string; ink: string; accent: string }
  }
}

export const DEFAULT_COLOR_SCHEME: ColorSchemeId = 'midnight-indigo'
export const DEFAULT_THEME_MODE: ThemeMode = 'system'

export const COLOR_SCHEMES: ColorSchemeDefinition[] = [
  {
    id: 'midnight-indigo',
    name: 'Midnight Indigo',
    description: 'Cool slate neutrals paired with crisp indigo accents.',
    isDefault: true,
    preview: {
      light: { sidebar: '#EDEEF3', canvas: '#FAFAFC', ink: '#1F2230', accent: '#4F46E5' },
      dark: { sidebar: '#1D1E27', canvas: '#15161D', ink: '#E8E9F2', accent: '#818CF8' }
    }
  },
  {
    id: 'yogurt-violet',
    name: 'Yogurt Violet',
    description: 'Quiet neutral layers with a vivid electric violet focus.',
    preview: {
      light: { sidebar: '#ECECEF', canvas: '#FAFAFA', ink: '#252529', accent: '#6F00FF' },
      dark: { sidebar: '#232325', canvas: '#1B1B1D', ink: '#E7E6EB', accent: '#B780FF' }
    }
  },
  {
    id: 'forest-emerald',
    name: 'Forest Emerald',
    description: 'Subtle sage-tinted surfaces with calm emerald highlights.',
    preview: {
      light: { sidebar: '#ECEFEE', canvas: '#FAFBF9', ink: '#1F2623', accent: '#059669' },
      dark: { sidebar: '#1C201E', canvas: '#151817', ink: '#E6ECE9', accent: '#34D399' }
    }
  },
  {
    id: 'graphite-teal',
    name: 'Graphite & Teal',
    description: 'Pure neutral graphite balanced with sharp teal accents.',
    preview: {
      light: { sidebar: '#EDEDEE', canvas: '#FAFAFA', ink: '#222426', accent: '#0D9488' },
      dark: { sidebar: '#202224', canvas: '#18191B', ink: '#E8EAED', accent: '#2DD4BF' }
    }
  },
  {
    id: 'editorial-rose',
    name: 'Editorial Rose',
    description: 'Warm editorial paper and charcoal with carmine accents.',
    preview: {
      light: { sidebar: '#F1EDEE', canvas: '#FCFAFA', ink: '#272123', accent: '#D92D56' },
      dark: { sidebar: '#231E20', canvas: '#1A1718', ink: '#EFE9EB', accent: '#FB7185' }
    }
  },
  {
    id: 'pure-ink',
    name: 'Pure Ink',
    description: 'Timeless monochrome ink; color is reserved for status only.',
    preview: {
      light: { sidebar: '#ECECEC', canvas: '#FAFAFA', ink: '#1C1C1E', accent: '#1C1C1E' },
      dark: { sidebar: '#232325', canvas: '#1B1B1D', ink: '#F2F2F5', accent: '#F2F2F5' }
    }
  },
  {
    id: 'stone-ochre',
    name: 'Stone & Ochre',
    description: 'Warm stone neutrals paired with refined golden ochre.',
    preview: {
      light: { sidebar: '#EFECE7', canvas: '#FAFAF7', ink: '#24221E', accent: '#B4720E' },
      dark: { sidebar: '#211F1C', canvas: '#181715', ink: '#EDEAE4', accent: '#F5B942' }
    }
  }
]

const THEME_MODE_KEY = 'cotm.themeMode'
const COLOR_SCHEME_KEY = 'cotm.colorScheme'
const CHAT_FONT_SIZE_KEY = 'cotm.chatFontSize'

const VALID_MODES = new Set<ThemeMode>(['system', 'light', 'dark'])
const VALID_SCHEMES = new Set<ColorSchemeId>(COLOR_SCHEMES.map((s) => s.id))
const VALID_FONT_SIZES = new Set<ChatFontSize>(['compact', 'default', 'comfortable'])

export const CHAT_FONT_SIZE_PX: Record<ChatFontSize, { size: string; lineHeight: string }> = {
  compact: { size: '12.5px', lineHeight: '19.5px' },
  default: { size: '13.5px', lineHeight: '21px' },
  comfortable: { size: '15px', lineHeight: '23.5px' }
}

export function loadStoredChatFontSize(): ChatFontSize {
  try {
    const raw = window.localStorage.getItem(CHAT_FONT_SIZE_KEY)
    if (raw && VALID_FONT_SIZES.has(raw as ChatFontSize)) {
      return raw as ChatFontSize
    }
  } catch {
    // Ignore storage read errors
  }
  return 'default'
}

export function applyChatFontSizeToDocument(fontSize: ChatFontSize): void {
  const spec = CHAT_FONT_SIZE_PX[fontSize]
  const root = document.documentElement
  root.style.setProperty('--chat-font-size', spec.size)
  root.style.setProperty('--chat-line-height', spec.lineHeight)
  try {
    window.localStorage.setItem(CHAT_FONT_SIZE_KEY, fontSize)
  } catch {
    // Ignore storage write errors
  }
}

export function loadStoredThemeMode(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_MODE_KEY)
    if (raw && VALID_MODES.has(raw as ThemeMode)) {
      return raw as ThemeMode
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_THEME_MODE
}

export function loadStoredColorScheme(): ColorSchemeId {
  try {
    const raw = window.localStorage.getItem(COLOR_SCHEME_KEY)
    if (raw && VALID_SCHEMES.has(raw as ColorSchemeId)) {
      return raw as ColorSchemeId
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_COLOR_SCHEME
}

export function resolveThemeMode(mode: ThemeMode): ResolvedTheme {
  if (mode === 'light' || mode === 'dark') return mode
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'dark'
}

export function applyThemeToDocument(mode: ThemeMode, scheme: ColorSchemeId): ResolvedTheme {
  const resolved = resolveThemeMode(mode)
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  root.classList.toggle('light', resolved === 'light')
  root.dataset.scheme = scheme
  root.style.colorScheme = resolved

  try {
    window.localStorage.setItem(THEME_MODE_KEY, mode)
    window.localStorage.setItem(COLOR_SCHEME_KEY, scheme)
  } catch {
    // Ignore storage write errors
  }

  if (typeof window !== 'undefined' && window.api?.setNativeTheme) {
    void window.api.setNativeTheme(mode)
  }

  return resolved
}

const REPO_DOT_PALETTE = [
  'var(--primary)',
  '#0891B2',
  '#D97706',
  '#059669',
  '#E11D48',
  '#8B5CF6'
]

export function getProjectAccentColor(projectId: string): string {
  let hash = 0
  for (let i = 0; i < projectId.length; i += 1) {
    hash = (hash * 31 + projectId.charCodeAt(i)) >>> 0
  }
  return REPO_DOT_PALETTE[hash % REPO_DOT_PALETTE.length]
}
