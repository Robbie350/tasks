"use client";

import { useState, useTransition } from "react";
import { AArrowUp, ALargeSmall, Check, Monitor, Moon, Rows3, Rows4, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { useT } from "@/i18n/client";
import {
  ACCENT_SWATCH,
  CLASSIC_ACCENTS,
  LOCALES,
  STYLES,
  STYLE_PREVIEW,
  applyPreferencesInBrowser,
  isStyle,
  type ClassicAccent,
  type Density,
  type Look,
  type Locale,
  type Style,
  type TextSize,
  type Theme,
} from "@/lib/preferences";
import { Avatar } from "@/components/board/avatar";
import { changePassword, removeAvatar, saveProfile, uploadAvatar, type Result } from "./actions";

function Message({ result }: { result: Result | null }) {
  const { tr } = useT();
  if (!result) return null;
  return (
    <p
      role="status"
      className={cn("text-sm", result.ok ? "text-green-700 dark:text-green-400" : "text-destructive")}
    >
      {result.ok ? tr(result.message ?? "") : tr(result.error)}
    </p>
  );
}

export function NameForm({ fullName }: { fullName: string }) {
  const { t } = useT();
  const [name, setName] = useState(fullName);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => setResult(await saveProfile({ fullName: name })));
      }}
    >
      <div className="min-w-60 flex-1 space-y-2">
        <Label htmlFor="full-name">{t("account.fullName")}</Label>
        <Input id="full-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
      </div>
      <Button type="submit" disabled={pending || !name.trim() || name.trim() === fullName}>
        {pending ? t("common.saving") : t("common.save")}
      </Button>
      <div className="w-full">
        <Message result={result} />
      </div>
    </form>
  );
}

const THEME_OPTIONS: { value: Theme; icon: React.ReactNode }[] = [
  { value: "light", icon: <Sun /> },
  { value: "dark", icon: <Moon /> },
  { value: "system", icon: <Monitor /> },
];
const DENSITY_OPTIONS: { value: Density; icon: React.ReactNode }[] = [
  { value: "comfortable", icon: <Rows3 /> },
  { value: "compact", icon: <Rows4 /> },
];
const TEXT_OPTIONS: { value: TextSize; icon: React.ReactNode }[] = [
  { value: "normal", icon: <ALargeSmall /> },
  { value: "large", icon: <AArrowUp /> },
];

/** A row of buttons where exactly one is chosen. */
function Segmented<T extends string>({
  legend,
  hint,
  value,
  onChange,
  options,
}: {
  legend: string;
  hint?: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; icon: React.ReactNode; label: string }[];
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{legend}</legend>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <div className="inline-flex flex-wrap rounded-lg border p-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm [&_svg]:size-4",
              value === o.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {o.icon}
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function AppearanceForm({ theme, accent, density, textSize }: Look) {
  const { t: tt } = useT();
  const [look, setLook] = useState<Look>({ theme, accent, density, textSize });
  const a = look.accent;
  const [lastClassic, setLastClassic] = useState<ClassicAccent>(isStyle(accent) ? "neutral" : accent);
  const [result, setResult] = useState<Result | null>(null);
  const [, start] = useTransition();

  // Apply instantly, then save in the background.
  function update(next: Partial<Look>) {
    const p = { ...look, ...next };
    setLook(p);
    applyPreferencesInBrowser(p);
    start(async () => setResult(await saveProfile(p)));
  }

  return (
    <div className="space-y-5">
      <Segmented
        legend={tt("account.theme")}
        value={look.theme}
        onChange={(v) => update({ theme: v })}
        options={THEME_OPTIONS.map((o) => ({ ...o, label: tt(`account.${o.value}`) }))}
      />

      <div className="flex flex-wrap gap-x-8 gap-y-5">
        <Segmented
          legend={tt("account.density")}
          hint={tt("account.densityHint")}
          value={look.density}
          onChange={(v) => update({ density: v })}
          options={DENSITY_OPTIONS.map((o) => ({ ...o, label: tt(`account.densities.${o.value}`) }))}
        />
        <Segmented
          legend={tt("account.textSize")}
          hint={tt("account.textSizeHint")}
          value={look.textSize}
          onChange={(v) => update({ textSize: v })}
          options={TEXT_OPTIONS.map((o) => ({ ...o, label: tt(`account.textSizes.${o.value}`) }))}
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{tt("account.style")}</legend>
        <p className="text-xs text-muted-foreground">{tt("account.styleHint")}</p>
        <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-3">
          <StyleTile
            name={tt("account.styles.classic")}
            selected={!isStyle(a)}
            onClick={() => update({ accent: isStyle(a) ? lastClassic : a })}
            preview={{ header: "#ffffff", page: "#f4f4f5", column: "#e4e4e7", card: "#ffffff", accent: ACCENT_SWATCH[lastClassic], font: "var(--font-inter)" }}
          />
          {STYLES.map((st) => (
            <StyleTile
              key={st}
              name={tt(`account.styles.${st}`)}
              selected={a === st}
              onClick={() => update({ accent: st })}
              preview={STYLE_PREVIEW[st]}
            />
          ))}
        </div>
      </fieldset>

      {!isStyle(a) && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{tt("account.accent")}</legend>
          <div className="flex flex-wrap gap-3">
            {CLASSIC_ACCENTS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={tt(`account.accents.${c}`)}
                aria-pressed={a === c}
                title={tt(`account.accents.${c}`)}
                onClick={() => {
                  setLastClassic(c);
                  update({ accent: c });
                }}
                className={cn(
                  "flex size-9 items-center justify-center rounded-full border border-foreground/20 ring-offset-2 ring-offset-card transition",
                  a === c ? "ring-2 ring-foreground" : "hover:scale-110"
                )}
                style={{ background: ACCENT_SWATCH[c] }}
              >
                {a === c && <Check className="size-4 text-white" />}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {result && !result.ok && <Message result={result} />}
    </div>
  );
}

/** A small picture of a style: header bar, page, a column with two cards. */
function StyleTile({
  name,
  selected,
  onClick,
  preview,
}: {
  name: string;
  selected: boolean;
  onClick: () => void;
  preview: (typeof STYLE_PREVIEW)[Style];
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "group overflow-hidden rounded-lg border text-left transition",
        selected ? "border-primary ring-2 ring-primary" : "hover:border-foreground/30"
      )}
    >
      <span className="block h-20 overflow-hidden border-b border-black/5" style={{ background: preview.page }} aria-hidden>
        <span className="flex h-4 items-center gap-1 px-2" style={{ background: preview.header }}>
          <span className="size-2 rounded-sm" style={{ background: preview.accent }} />
        </span>
        <span className="flex gap-1.5 p-2">
          {[0, 1].map((i) => (
            <span key={i} className="block flex-1 space-y-1 rounded p-1" style={{ background: preview.column }}>
              <span className="block h-3.5 rounded-sm shadow-xs" style={{ background: preview.card }} />
              <span className="block h-3.5 rounded-sm shadow-xs" style={{ background: preview.card }} />
            </span>
          ))}
        </span>
      </span>
      <span className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-sm font-medium" style={{ fontFamily: preview.font }}>
        {name}
        {selected && <Check className="size-4 text-primary" aria-hidden />}
      </span>
    </button>
  );
}

export function PasswordForm() {
  const { t } = useT();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="grid gap-4 sm:max-w-sm"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await changePassword({ current, next, confirm });
          setResult(res);
          if (res.ok) {
            setCurrent("");
            setNext("");
            setConfirm("");
          }
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="pw-current">{t("account.currentPassword")}</Label>
        <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="pw-new">{t("account.newPassword")}</Label>
        <Input id="pw-new" type="password" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="pw-confirm">{t("account.repeatPassword")}</Label>
        <Input id="pw-confirm" type="password" autoComplete="new-password" minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? t("account.changing") : t("account.changePassword")}
        </Button>
      </div>
      <Message result={result} />
    </form>
  );
}

export function LanguageForm({ locale }: { locale: Locale }) {
  const { t, tr } = useT();
  const [value, setValue] = useState(locale);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-2">
      <Select
        aria-label={t("account.languageTitle")}
        className="w-auto min-w-48"
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as Locale;
          setValue(next);
          start(async () => {
            const res = await saveProfile({ locale: next });
            if (res.ok) window.location.reload();
            else setError(tr(res.error));
          });
        }}
      >
        {LOCALES.map((l) => (
          <option key={l} value={l}>
            {t(`languages.${l}`)}
          </option>
        ))}
      </Select>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Crop to a centred square and shrink to 256x256 WebP (falls back to JPEG). */
async function toSquareImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  canvas.getContext("2d")!.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    256,
    256
  );
  const webp = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.85));
  if (webp && webp.type === "image/webp") return webp;
  return (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85)))!;
}

export function PhotoForm({ id, name, url }: { id: string; name: string; url: string | null }) {
  const { t, tr } = useT();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Avatar id={id} name={name} url={url} className="size-16 text-lg ring-0" />
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <label
            className={cn(
              "inline-flex h-8 cursor-pointer items-center rounded-md border px-3 text-sm font-medium hover:bg-muted",
              pending && "pointer-events-none opacity-60"
            )}
          >
            {pending ? t("common.saving") : t("account.uploadPhoto")}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={pending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setError(null);
                start(async () => {
                  try {
                    const blob = await toSquareImage(file);
                    const fd = new FormData();
                    fd.set("file", new File([blob], `avatar.${blob.type === "image/webp" ? "webp" : "jpg"}`, { type: blob.type }));
                    const res = await uploadAvatar(fd);
                    if (!res.ok) setError(tr(res.error));
                  } catch {
                    setError(tr("Use a JPG, PNG or WebP image up to 2 MB."));
                  }
                });
              }}
            />
          </label>
          {url && (
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await removeAvatar();
                  if (!res.ok) setError(tr(res.error));
                })
              }
            >
              {t("account.removePhoto")}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{t("account.photoHint")}</p>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}
