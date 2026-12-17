import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPublicLinkPage } from "@/lib/studio-growth";
import { safeHref } from "@/lib/safe-url";

// PUBLIC, unauthenticated page — sits outside the (app) auth layout.
// This page renders standalone (no app shell, no globals.css tokens), so the
// RIFF palette is inlined here. Values must stay in step with :root in
// src/app/globals.css.
const VAR: Record<string, string> = { brand: "#7a5af8", "brand-2": "#d946ef", accent: "#c4b5fd", success: "#34d399", warning: "#fbbf24" };
const INK = "#050505";
const WHITE = "#ffffff";
const MUTED = "#9c9cb4";
// This page is public, so a link on it is checked here as well as on save:
// anything that is not an http/https/mailto URL is dropped rather than
// rendered. The old version prefixed "https://" onto whatever did not already
// start with it, which happened to defuse a "javascript:" link by mangling it
// into nonsense — protection by accident, and it still rendered a dead link.

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const { handle } = await params;
  const page = await getPublicLinkPage(handle);
  return { title: page ? `${page.title} — Links` : "Links" };
}

export default async function PublicLinkPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const page = await getPublicLinkPage(handle);
  if (!page) notFound();
  const color = VAR[page.theme] ?? VAR.brand;

  return (
    <main style={{ minHeight: "100vh", background: INK, color: WHITE, display: "flex", justifyContent: "center", padding: "3rem 1rem" }}>
      <div style={{ width: "100%", maxWidth: 460, textAlign: "center" }}>
        <div style={{ height: 88, width: 88, borderRadius: "50%", margin: "0 auto", display: "grid", placeItems: "center", fontSize: 34, fontWeight: 700, color: WHITE, background: color }}>
          {(page.title || "A")[0]?.toUpperCase()}
        </div>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginTop: 16 }}>{page.title || "Artist"}</h1>
        {page.bio && <p style={{ color: MUTED, marginTop: 8, fontSize: 14 }}>{page.bio}</p>}
        <div style={{ marginTop: 28, display: "flex", flexDirection: "column", gap: 12 }}>
          {page.links
            .map((l) => ({ ...l, href: safeHref(l.url) }))
            .filter((l): l is typeof l & { href: string } => !!l.href)
            .map((l, i) => (
            <a key={i} href={l.href} target="_blank" rel="noopener noreferrer nofollow"
              style={{ display: "block", padding: "14px", borderRadius: 12, border: `1px solid ${color}`, color: WHITE, textDecoration: "none", fontWeight: 600, fontSize: 15, transition: "background 0.15s" }}>
              {l.label || l.url}
            </a>
          ))}
        </div>
        <div style={{ marginTop: 40, fontSize: 11, color: MUTED, opacity: 0.7 }}>Made with Riff</div>
      </div>
    </main>
  );
}
