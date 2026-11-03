import { StyleSheet } from 'react-native';

export const colors = {
  bg: '#0b0b0d',
  surface: '#17171b',
  surfaceRaised: '#222228',
  text: '#f2f2f5',
  textDim: '#9b9ba6',
  textFaint: '#5f5f6a',
  accent: '#a46cf0',
  accentDim: 'rgba(164,108,240,0.18)',
  focusRing: '#ffffff',
  danger: '#ef5a6f',
} as const;

/** Layout runs in dp; the TV reports a 960×540 dp window at density 2. */
export const space = { xs: 4, sm: 8, md: 12, lg: 20, xl: 32, gutter: 40 } as const;

export const radius = { sm: 6, md: 10, lg: 14, pill: 999 } as const;

export const type = StyleSheet.create({
  hero: { color: colors.text, fontSize: 34, fontWeight: '700', letterSpacing: -0.5 },
  title: { color: colors.text, fontSize: 22, fontWeight: '700' },
  section: { color: colors.text, fontSize: 15, fontWeight: '600' },
  body: { color: colors.text, fontSize: 13, lineHeight: 19 },
  meta: { color: colors.textDim, fontSize: 12 },
  caption: { color: colors.textDim, fontSize: 11 },
});

/** Durations in ms. Kept short: the TV's CPU is weak and remotes are pressed fast. */
export const motion = { focus: 140, fade: 180, scroll: 220, focusScale: 1.06 } as const;

export const cardSize = {
  poster: { width: 104, height: 156 },
  landscape: { width: 200, height: 112 },
} as const;
