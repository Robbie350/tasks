import type { Metadata } from "next";
import { Inter, Manrope, Nunito, Roboto } from "next/font/google";
import { cookies } from "next/headers";
import { PREF_COOKIES, THEME_BOOT_SCRIPT, normalizePreferences } from "@/lib/preferences";
import { I18nProvider } from "@/i18n/client";
import { ConfirmProvider } from "@/components/confirm-dialog";
import { loadMessages } from "@/i18n";
import "./globals.css";

// Fonts for the styles. All cover Cyrillic and Uzbek Latin (o‘, g‘).
// Only Inter (the default) is preloaded; the others load when a style uses them.
const inter = Inter({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-inter", display: "swap" });
const manrope = Manrope({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-manrope", display: "swap", preload: false });
const nunito = Nunito({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-nunito", display: "swap", preload: false });
const roboto = Roboto({ subsets: ["latin", "latin-ext", "cyrillic"], weight: ["400", "500", "700"], variable: "--font-roboto", display: "swap", preload: false });
const fontVars = [inter.variable, manrope.variable, nunito.variable, roboto.variable].join(" ");

export const metadata: Metadata = {
  title: "Team Task Board",
  description: "Internal kanban board for the team",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const jar = await cookies();
  const prefs = normalizePreferences({
    theme: jar.get(PREF_COOKIES.theme)?.value,
    accent: jar.get(PREF_COOKIES.accent)?.value,
    locale: jar.get(PREF_COOKIES.locale)?.value,
    density: jar.get(PREF_COOKIES.density)?.value,
    textSize: jar.get(PREF_COOKIES.textSize)?.value,
  });

  const messages = await loadMessages(prefs.locale);

  return (
    <html
      lang={prefs.locale}
      className={prefs.theme === "dark" ? `dark ${fontVars}` : fontVars}
      data-theme={prefs.theme}
      data-accent={prefs.accent}
      data-density={prefs.density}
      data-text={prefs.textSize}
      // The boot script may add "dark" before React hydrates.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="antialiased">
        <I18nProvider locale={prefs.locale} messages={messages}>
          <ConfirmProvider>{children}</ConfirmProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
