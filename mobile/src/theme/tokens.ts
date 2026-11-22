// Design tokens ported 1:1 from the web's src/app/globals.css (:root) so the app
// and the site share one visual identity. Riff is dark-only on the web too.
//
// The palette is the RIFF brand core (New-brand/RIFF Brand Guidelines.pdf):
// Neon Magenta #D946EF, Soft Purple #7A5AF8, Ink Black #050505, Crisp White
// #FFFFFF. Change a value here only when the web's :root changes too.

export const colors = {
  // Surfaces: Ink Black stepped up with a faint violet cast.
  background: "#050505", // Ink Black
  surface: "#111118",
  surface2: "#1b1b26",
  border: "#2b2b3b",
  foreground: "#ffffff", // Crisp White
  muted: "#9c9cb4",
  // Core brand.
  brand: "#7a5af8", // Soft Purple
  brand2: "#d946ef", // Neon Magenta
  // A tint of Soft Purple, not a fifth hue — see the note in globals.css.
  accent: "#c4b5fd",
  success: "#34d399",
  warning: "#fbbf24",
  danger: "#d946ef", // the web uses brand-2 as its danger tone
  white: "#ffffff",
  overlay: "rgba(5,5,5,0.9)",
} as const;

/** `.btn-primary` and the progress fill. Pass to expo-linear-gradient. */
export const gradients = {
  brand: { colors: [colors.brand, colors.brand2] as const, start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
  progress: { colors: [colors.brand, colors.brand2] as const, start: { x: 0, y: 0 }, end: { x: 1, y: 0 } },
};

/** Tinted chip border: the tone colour at 40% alpha, as on the web. */
export const tint = (hex: string, alpha = 0.4) =>
  hex + Math.round(alpha * 255).toString(16).padStart(2, "0");

export const radius = { sm: 4, md: 8, field: 10, card: 12, xl: 16, pill: 999 } as const;

// Tailwind's 4px grid.
export const space = (n: number) => n * 4;

// The two brand faces (RIFF Brand Guidelines, p.7): Inter for body copy and
// dense interface, Exo 2 for display and structure headers. The wordmark is
// vector artwork (components/ui/Wordmark.tsx), so no face is loaded for it.
export const fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  // Exo 2 — mirrors the web, where every heading level takes the display face.
  display: "Exo2_700Bold",
  displaySemibold: "Exo2_600SemiBold",
} as const;

// Tailwind type scale used on the web: [fontSize, lineHeight].
export const type = {
  xs: { fontSize: 12, lineHeight: 16 },
  sm: { fontSize: 14, lineHeight: 20 },
  base: { fontSize: 16, lineHeight: 24 },
  lg: { fontSize: 18, lineHeight: 28 },
  xl: { fontSize: 20, lineHeight: 28 },
  "2xl": { fontSize: 24, lineHeight: 30 },
  "3xl": { fontSize: 30, lineHeight: 36 },
} as const;

/** Minimum touch target, matching the web's coarse-pointer rule. */
export const TOUCH = 44;
