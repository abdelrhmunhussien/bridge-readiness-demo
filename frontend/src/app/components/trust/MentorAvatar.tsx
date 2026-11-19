/**
 * Initials avatar for a listed mentor. No photo is loaded: BRIDGE has no mentor photo
 * files of its own yet (MENTORS.md "Photos"). Theme tokens only.
 */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const picked = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return picked.map((part) => Array.from(part)[0]?.toLocaleUpperCase() ?? "").join("");
}

export default function MentorAvatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-2xl border border-accent/30 bg-accent/10 font-semibold tracking-wide text-accent ${
        size === "sm" ? "h-10 w-10 text-xs" : "h-12 w-12 text-sm"
      }`}
    >
      {initialsOf(name)}
    </span>
  );
}
