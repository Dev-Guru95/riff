import Link from "next/link";
import { RiffLockup } from "./Logo";

// Nav for signed-out pages (login, signup, public artist profiles). Only two
// actions, so it needs no drawer — it fits a 320px screen as-is. Server
// component: no state, no client bundle.

export function PublicNav() {
  return (
    <nav className="border-b border-[var(--border)]">
      <div className="max-w-5xl mx-auto px-6 h-[72px] flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center shrink-0">
          <RiffLockup height={24} tone="inverted" title="Riff" clear={{ r: 1 }} />
        </Link>
        <div className="flex items-center gap-2">
          <Link href="/login" className="btn btn-ghost">
            Log in
          </Link>
          <Link href="/signup" className="btn btn-primary">
            Get started
          </Link>
        </div>
      </div>
    </nav>
  );
}
