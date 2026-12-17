import { cn } from "@/lib/utils";

const COLORS = [
  "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
  "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300",
];

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function colorFor(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

export function Avatar({
  id,
  name,
  url,
  className,
}: {
  id: string;
  name: string;
  url?: string | null;
  className?: string;
}) {
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small remote avatar, no optimisation needed
      <img
        src={url}
        alt={name}
        title={name}
        loading="lazy"
        className={cn("inline-block size-7 shrink-0 rounded-full object-cover ring-2 ring-card", className)}
      />
    );
  }
  return (
    <span
      title={name}
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-semibold ring-2 ring-card",
        colorFor(id),
        className
      )}
    >
      {initials(name)}
    </span>
  );
}

export function AvatarStack({
  people,
  max = 3,
}: {
  people: { id: string; full_name: string; avatar_url?: string | null }[];
  max?: number;
}) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <div className="flex -space-x-1">
      {shown.map((p) => (
        <Avatar key={p.id} id={p.id} name={p.full_name} url={p.avatar_url} />
      ))}
      {extra > 0 && (
        <span
          title={people.slice(max).map((p) => p.full_name).join(", ")}
          className="inline-flex size-7 items-center justify-center rounded-full bg-muted text-[0.6875rem] font-semibold ring-2 ring-card"
        >
          +{extra}
        </span>
      )}
    </div>
  );
}

/**
 * Avatars plus readable names, for cards:
 * one person: full name; two: first names; three or more: "First +2".
 * The full list is always in the tooltip.
 */
export function AssigneeNames({
  people,
  className,
}: {
  people: { id: string; full_name: string; avatar_url?: string | null }[];
  className?: string;
}) {
  if (people.length === 0) return null;
  const first = (name: string) => name.trim().split(/\s+/)[0];
  const label =
    people.length === 1
      ? people[0].full_name
      : people.length === 2
        ? `${first(people[0].full_name)}, ${first(people[1].full_name)}`
        : `${first(people[0].full_name)} +${people.length - 1}`;
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", className)} title={people.map((p) => p.full_name).join(", ")}>
      {/* 3+ people: one circle and "Aziz +3", so the count isn't shown twice */}
      <AvatarStack people={people.length >= 3 ? people.slice(0, 1) : people} />
      <span className="truncate text-xs text-muted-foreground">{label}</span>
    </span>
  );
}
