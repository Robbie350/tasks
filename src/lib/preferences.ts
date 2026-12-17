// Per-user appearance and language. Stored on the profile (so they follow the
// user to any device) and mirrored in cookies (so the first paint is right).

export const THEMES = ["light", "dark", "system"] as const;
/** Accent colours for the Classic style. */
export const CLASSIC_ACCENTS = ["neutral", "blue", "green", "violet", "orange", "rose"] as const;
/** Full styles: colours, shapes and font change together. */
export const STYLES = ["board", "calm", "coral", "sky", "ocean", "forest", "sunset", "midnight"] as const;
/** Both are stored in the same "accent" field (profiles.accent, cookie, data-accent). */
export const ACCENTS = [...CLASSIC_ACCENTS, ...STYLES] as const;
export const LOCALES = ["en", "ru", "uz"] as const;
export const DENSITIES = ["comfortable", "compact"] as const;
export const TEXT_SIZES = ["normal", "large"] as const;

export type Theme = (typeof THEMES)[number];
export type ClassicAccent = (typeof CLASSIC_ACCENTS)[number];
export type Style = (typeof STYLES)[number];
export type Accent = (typeof ACCENTS)[number];

export const isStyle = (a: Accent): a is Style => (STYLES as readonly string[]).includes(a);
export type Locale = (typeof LOCALES)[number];

export type Density = (typeof DENSITIES)[number];
export type TextSize = (typeof TEXT_SIZES)[number];

export type Preferences = { theme: Theme; accent: Accent; locale: Locale; density: Density; textSize: TextSize };

export const DEFAULT_PREFERENCES: Preferences = {
  theme: "system",
  accent: "neutral",
  locale: "en",
  density: "comfortable",
  textSize: "normal",
};

export const PREF_COOKIES = {
  theme: "pref-theme",
  accent: "pref-accent",
  locale: "pref-locale",
  density: "pref-density",
  textSize: "pref-text",
} as const;

/** The appearance part of the preferences (everything but the language). */
export type Look = Pick<Preferences, "theme" | "accent" | "density" | "textSize">;

export const ACCENT_SWATCH: Record<ClassicAccent, string> = {
  neutral: "oklch(0.205 0 0)",
  blue: "oklch(0.546 0.245 262.881)",
  green: "oklch(0.527 0.154 150.069)",
  violet: "oklch(0.541 0.281 293.009)",
  orange: "oklch(0.553 0.195 38.402)",
  rose: "oklch(0.586 0.253 17.585)",
};

/** Small preview of each style (light mode) for the Account page. */
export const STYLE_PREVIEW: Record<Style, { header: string; page: string; column: string; card: string; accent: string; font: string }> = {
  board: { header: "#0c66e4", page: "linear-gradient(135deg,#0c66e4,#6e5dc6)", column: "#f1f2f4", card: "#fff", accent: "#0c66e4", font: "var(--font-inter)" },
  calm: { header: "#fbfbfa", page: "#fbfbfa", column: "#f1f1ef", card: "#fff", accent: "#2383e2", font: "var(--font-inter)" },
  coral: { header: "#fff", page: "#f6f8f9", column: "#fff", card: "#fff", accent: "#f06a6a", font: "var(--font-manrope)" },
  sky: { header: "#168acd", page: "#dfe8f0", column: "#eef4f9", card: "#fff", accent: "#2aabee", font: "var(--font-roboto)" },
  ocean: { header: "#0f2a44", page: "#eef5fb", column: "#e2edf7", card: "#fff", accent: "#0e9aa7", font: "var(--font-manrope)" },
  forest: { header: "#fbfaf5", page: "#f4f2ea", column: "#ebe8dc", card: "#fffefb", accent: "#2f7d4f", font: "var(--font-nunito)" },
  sunset: { header: "linear-gradient(90deg,#ea580c,#db2777)", page: "#fff6ef", column: "#ffeadb", card: "#fff", accent: "#ea580c", font: "var(--font-manrope)" },
  midnight: { header: "#13141b", page: "#0f1015", column: "#15161e", card: "#1b1c26", accent: "#7c86ef", font: "var(--font-inter)" },
};

const pick = <T extends readonly string[]>(list: T, v: unknown, d: T[number]): T[number] =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T[number]) : d;

/** Accepts camelCase keys or the profile's column names (text_size). */
export function normalizePreferences(
  raw: Partial<Record<keyof Preferences | "text_size", unknown>>
): Preferences {
  return {
    theme: pick(THEMES, raw.theme, DEFAULT_PREFERENCES.theme),
    accent: pick(ACCENTS, raw.accent, DEFAULT_PREFERENCES.accent),
    locale: pick(LOCALES, raw.locale, DEFAULT_PREFERENCES.locale),
    density: pick(DENSITIES, raw.density, DEFAULT_PREFERENCES.density),
    textSize: pick(TEXT_SIZES, raw.textSize ?? raw.text_size, DEFAULT_PREFERENCES.textSize),
  };
}

/** Runs before first paint: resolves "system" and follows OS changes live. */
export const THEME_BOOT_SCRIPT = `(function(){try{var d=document.documentElement;var m=window.matchMedia('(prefers-color-scheme: dark)');function a(){if(d.dataset.theme==='system'){d.classList.toggle('dark',m.matches)}}a();m.addEventListener('change',a)}catch(e){}})();`;

/** Apply in the browser right away (used by the account page for instant preview). */
export function applyPreferencesInBrowser(p: Look) {
  const d = document.documentElement;
  d.dataset.theme = p.theme;
  d.dataset.accent = p.accent;
  d.dataset.density = p.density;
  d.dataset.text = p.textSize;
  const dark =
    p.theme === "dark" ||
    (p.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  d.classList.toggle("dark", dark);
  const year = 60 * 60 * 24 * 365;
  const set = (name: string, value: string) =>
    (document.cookie = `${name}=${value}; path=/; max-age=${year}; samesite=lax`);
  set(PREF_COOKIES.theme, p.theme);
  set(PREF_COOKIES.accent, p.accent);
  set(PREF_COOKIES.density, p.density);
  set(PREF_COOKIES.textSize, p.textSize);
}
