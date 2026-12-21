"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const inp =
  "w-full text-sm bg-[var(--surface-2)] border border-[var(--border)] rounded px-3 py-2 outline-none focus:border-[var(--brand)]";

/**
 * Create a release project. Artwork is uploaded through the existing
 * /api/uploads endpoint, so it is stored and served exactly like every other
 * user file rather than through a second mechanism.
 */
export function NewReleaseForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [f, setF] = useState({
    name: "", artistName: "", releaseType: "single", genre: "", releaseDate: "",
    trackTitles: "", description: "", targetAudience: "", platforms: "",
    objectives: "", tone: "", streamingLinks: "", extraNotes: "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });

  const [artwork, setArtwork] = useState<File | null>(null);

  const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      let artworkPath: string | null = null;
      if (artwork) {
        const fd = new FormData();
        fd.append("file", artwork);
        const up = await fetch("/api/uploads", { method: "POST", body: fd });
        const upJson = await up.json().catch(() => ({}));
        if (!up.ok) throw new Error(upJson?.error ?? "Artwork upload failed");
        artworkPath = upJson.url ?? null;
      }

      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: f.name.trim(),
          artistName: f.artistName.trim(),
          releaseType: f.releaseType,
          genre: f.genre.trim(),
          releaseDate: f.releaseDate ? new Date(f.releaseDate).toISOString() : null,
          artworkPath,
          trackTitles: list(f.trackTitles),
          platforms: list(f.platforms),
          streamingLinks: list(f.streamingLinks),
          description: f.description,
          targetAudience: f.targetAudience,
          objectives: f.objectives,
          tone: f.tone,
          extraNotes: f.extraNotes,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error ?? "Could not create the project");
      router.push(`/releases/${json.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button className="btn btn-primary" onClick={() => setOpen(true)}>
        Create new project
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="card p-5 grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-xs text-[var(--muted)]">Release name *</span>
        <input className={inp} value={f.name} onChange={set("name")} required maxLength={140} />
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-[var(--muted)]">Artist name</span>
        <input className={inp} value={f.artistName} onChange={set("artistName")} maxLength={140} />
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-[var(--muted)]">Release type</span>
        <select className={inp} value={f.releaseType} onChange={set("releaseType")}>
          <option value="single">Single</option>
          <option value="ep">EP</option>
          <option value="album">Album</option>
        </select>
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-[var(--muted)]">Genre</span>
        <input className={inp} value={f.genre} onChange={set("genre")} maxLength={80} />
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-[var(--muted)]">Release date</span>
        <input type="date" className={inp} value={f.releaseDate} onChange={set("releaseDate")} />
      </label>
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-xs text-[var(--muted)]">Release artwork</span>
        <input
          type="file"
          accept="image/*"
          className={inp}
          onChange={(e) => setArtwork(e.target.files?.[0] ?? null)}
        />
      </label>
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-xs text-[var(--muted)]">Track titles (comma separated)</span>
        <input className={inp} value={f.trackTitles} onChange={set("trackTitles")} />
      </label>
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-xs text-[var(--muted)]">About this release</span>
        <textarea className={inp} rows={3} value={f.description} onChange={set("description")} maxLength={4000} />
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-[var(--muted)]">Target audience</span>
        <textarea className={inp} rows={2} value={f.targetAudience} onChange={set("targetAudience")} maxLength={2000} />
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-[var(--muted)]">Main platforms (comma separated)</span>
        <input className={inp} value={f.platforms} onChange={set("platforms")} placeholder="TikTok, Instagram, YouTube" />
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-[var(--muted)]">Marketing objectives</span>
        <textarea className={inp} rows={2} value={f.objectives} onChange={set("objectives")} maxLength={2000} />
      </label>
      <label className="grid gap-1">
        <span className="text-xs text-[var(--muted)]">Campaign tone / direction</span>
        <input className={inp} value={f.tone} onChange={set("tone")} maxLength={500} />
      </label>
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-xs text-[var(--muted)]">Streaming links (comma separated)</span>
        <input className={inp} value={f.streamingLinks} onChange={set("streamingLinks")} />
      </label>
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-xs text-[var(--muted)]">Anything else the AI should consider</span>
        <textarea className={inp} rows={2} value={f.extraNotes} onChange={set("extraNotes")} maxLength={4000} />
      </label>

      {error ? <p className="text-sm text-[var(--brand-2)] sm:col-span-2">{error}</p> : null}

      <div className="flex gap-2 sm:col-span-2">
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Creating…" : "Create project"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}
