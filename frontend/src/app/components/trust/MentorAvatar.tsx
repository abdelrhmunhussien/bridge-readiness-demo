"use client";

import { useState } from "react";

/**
 * Avatar for a listed mentor. Shows the mentor's photo when the API returns a same-origin
 * `photoPath` (/mentors/<id>.webp|jpg; each mentor agreed to their photo being shown),
 * otherwise initials. Any other path is ignored, so no third-party image is ever loaded.
 * The name is always shown next to the avatar, so the image is decorative (alt="").
 */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const picked = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return picked.map((part) => Array.from(part)[0]?.toLocaleUpperCase() ?? "").join("");
}

const SAME_ORIGIN_PHOTO = /^\/mentors\/[a-z0-9-]+\.(webp|jpg)$/;

export default function MentorAvatar({
  name,
  photoPath,
  size = "md",
}: {
  name: string;
  photoPath?: string | null;
  size?: "sm" | "md";
}) {
  const [failed, setFailed] = useState(false);
  const box = size === "sm" ? "h-10 w-10 text-xs" : "h-12 w-12 text-sm";
  const usable = photoPath && SAME_ORIGIN_PHOTO.test(photoPath) && !failed;

  if (usable) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small same-origin files, sized by CSS
      <img
        src={photoPath}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={`${box} shrink-0 rounded-2xl border border-line object-cover`}
      />
    );
  }

  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-2xl border border-accent/30 bg-accent/10 font-semibold tracking-wide text-accent ${box}`}
    >
      {initialsOf(name)}
    </span>
  );
}
