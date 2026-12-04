/**
 * Dark-first 60-30-10 design tokens for the Gym Companion mobile UI.
 * All text/surface pairings meet WCAG AA contrast requirements,
 * and interactive gym controls enforce a minimum 48pt touch target.
 */
export const colors = {
  bgBase: '#0F1115',
  surface: '#181C24',
  surfaceElevated: '#222834',
  accent: '#D4FF33',
  accentText: '#0F1115',
  textPrimary: '#F4F6FA',
  textSecondary: '#A0AABF',
  warning: '#FFB020',
  warningSurface: '#2B2212',
  warningBorder: '#66460D',
  success: '#34D399',
  border: '#2C3342',
} as const;

export const touchTarget = {
  minHeight: 48,
  minWidth: 48,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const typography = {
  display: {
    fontSize: 28,
    fontWeight: '800' as const,
    letterSpacing: -0.5,
  },
  title: {
    fontSize: 20,
    fontWeight: '700' as const,
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: '600' as const,
  },
  body: {
    fontSize: 15,
    fontWeight: '400' as const,
  },
  caption: {
    fontSize: 13,
    fontWeight: '500' as const,
  },
  badge: {
    fontSize: 12,
    fontWeight: '700' as const,
    letterSpacing: 0.6,
  },
} as const;

export const theme = {
  colors,
  touchTarget,
  spacing,
  radii,
  typography,
} as const;

export type ThemeTokens = typeof theme;
