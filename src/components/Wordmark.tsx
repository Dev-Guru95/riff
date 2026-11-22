import Link from "next/link";
import { RiffLockup } from "./Logo";
import type { ComponentProps } from "react";

// The RIFF brand mark as it appears in the app shells (artist sidebar, admin
// sidebar, mobile top bars). It renders the approved primary lockup from
// components/Logo.tsx — pick plus wordmark — in the inverted variation, which
// is the one the brand guide specifies for dark surfaces and the app shell
// sits on Ink Black.
//
// The props are unchanged from the previous text mark, so every caller keeps
// working: `suffix` still appends the small context label ("admin").
//
// `height` exists because the mark's clear space is 1x its height on every
// side (brand guide p.8), so the artwork plus its zone occupies three times
// the height given here. The default of 18 is what the 56px mobile top bar
// can carry; the desktop sidebar has room and asks for more.

export function Wordmark({
  href,
  suffix,
  className = "",
  height = 18,
  clear,
}: {
  href?: string;
  suffix?: string;
  className?: string;
  height?: number;
  /** Per-side clear space; forwarded to the lockup. See RiffLockup. */
  clear?: ComponentProps<typeof RiffLockup>["clear"];
}) {
  const mark = (
    <span className={`flex items-center ${className}`}>
      <RiffLockup
        height={height}
        tone="inverted"
        title={suffix ? `Riff ${suffix}` : "Riff"}
        clear={clear}
      />
      {suffix && (
        <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)] font-semibold">
          {suffix}
        </span>
      )}
    </span>
  );

  return href ? (
    <Link href={href} className="shrink-0">
      {mark}
    </Link>
  ) : (
    mark
  );
}
