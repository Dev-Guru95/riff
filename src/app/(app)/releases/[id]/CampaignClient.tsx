"use client";

import { useMemo, useState } from "react";
import { Chip, ProgressBar, PageHeader } from "@/components/ui";

export type TaskDTO = {
  id: string;
  day: number;
  phase: string;
  title: string;
  body: string;
  contentType: string;
  caption: string;
  hashtags: string[];
  completed: boolean;
  custom: boolean;
  notes: string;
};

export type ProjectDTO = {
  id: string;
  name: string;
  artistName: string;
  releaseType: string;
  genre: string;
  releaseDate: string | null;
  artworkPath: string | null;
  trackTitles: string[];
  platforms: string[];
  streamingLinks: string[];
  description: string;
  campaignStatus: string;
  notes: string;
};

const PHASE_LABELS: Record<string, string> = {
  awareness: "Phase 1 · Awareness & preparation",
  pre_release: "Phase 2 · Pre-release promotion",
  release_week: "Phase 3 · Release week",
  post_release: "Phase 4 · Post-release promotion",
};
const PHASE_ORDER = ["awareness", "pre_release", "release_week", "post_release"];

const inp =
  "w-full text-sm bg-[var(--surface-2)] border border-[var(--border)] rounded px-2 py-1.5 outline-none focus:border-[var(--brand)]";

async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { ok: res.ok, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

export function CampaignClient({ project, initialTasks }: { project: ProjectDTO; initialTasks: TaskDTO[] }) {
  const [tasks, setTasks] = useState<TaskDTO[]>(initialTasks);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState(project.notes);
  const [editing, setEditing] = useState<string | null>(null);

  const done = tasks.filter((t) => t.completed).length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;

  const byPhase = useMemo(() => {
    const map: Record<string, TaskDTO[]> = {};
    for (const p of PHASE_ORDER) map[p] = [];
    for (const t of tasks) (map[t.phase] ??= []).push(t);
    for (const p of Object.keys(map)) map[p].sort((a, b) => a.day - b.day);
    return map;
  }, [tasks]);

  async function generate(regenerate = false) {
    setBusy("generate");
    setError(null);
    const { ok, data } = await api(`/api/projects/${project.id}/campaign`, "POST", { regenerate });
    setBusy(null);
    if (!ok) {
      setError(typeof data.error === "string" ? data.error : "Could not generate the campaign.");
      return;
    }
    // Reload so the saved plan is the single source of truth.
    window.location.reload();
  }

  async function patchTask(id: string, patch: Partial<TaskDTO>) {
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    const { ok } = await api(`/api/projects/${project.id}/tasks/${id}`, "PATCH", patch);
    if (!ok) window.location.reload();
  }

  async function removeTask(id: string) {
    setTasks((ts) => ts.filter((t) => t.id !== id));
    await api(`/api/projects/${project.id}/tasks/${id}`, "DELETE");
  }

  async function regenerateOne(id: string) {
    const direction = window.prompt("New creative direction (optional)") ?? undefined;
    setBusy(id);
    setError(null);
    const { ok, data } = await api(`/api/projects/${project.id}/tasks/${id}/regenerate`, "POST", { direction });
    setBusy(null);
    if (!ok) {
      setError(typeof data.error === "string" ? data.error : "Could not regenerate that activity.");
      return;
    }
    setTasks((ts) =>
      ts.map((t) =>
        t.id === id
          ? {
              ...t,
              title: String(data.title ?? t.title),
              body: String(data.body ?? t.body),
              contentType: String(data.contentType ?? t.contentType),
              caption: String(data.caption ?? t.caption),
              hashtags: Array.isArray(data.hashtags) ? (data.hashtags as string[]) : t.hashtags,
            }
          : t,
      ),
    );
  }

  async function addTask(phase: string, day: number) {
    const title = window.prompt("What is the activity?");
    if (!title?.trim()) return;
    const { ok, data } = await api(`/api/projects/${project.id}/tasks`, "POST", {
      day, phase, title: title.trim(),
    });
    if (!ok) return;
    setTasks((ts) => [
      ...ts,
      {
        id: String(data.id), day, phase, title: title.trim(), body: "", contentType: "other",
        caption: "", hashtags: [], completed: false, custom: true, notes: "",
      },
    ]);
  }

  async function saveNotes() {
    setBusy("notes");
    await api(`/api/projects/${project.id}`, "PATCH", { notes });
    setBusy(null);
  }

  return (
    <>
      <PageHeader
        title={project.name}
        subtitle={`${project.artistName || "—"} · ${project.releaseType}${
          project.releaseDate ? ` · ${new Date(project.releaseDate).toLocaleDateString()}` : ""
        }`}
      />

      <div className="grid gap-4 sm:grid-cols-[180px_1fr] mb-6">
        {project.artworkPath ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={project.artworkPath}
            alt={`${project.name} artwork`}
            className="w-full rounded-lg border border-[var(--border)]"
          />
        ) : null}
        <div className="card p-5">
          {project.description ? <p className="text-sm mb-3">{project.description}</p> : null}
          <div className="flex flex-wrap gap-2 text-xs">
            {project.genre ? <Chip>{project.genre}</Chip> : null}
            {project.trackTitles.map((t) => <Chip key={t}>{t}</Chip>)}
            {project.platforms.map((p) => <Chip key={p} tone="brand">{p}</Chip>)}
          </div>
        </div>
      </div>

      {tasks.length === 0 ? (
        <div className="card p-6 text-center">
          <h2 className="font-semibold mb-2">No campaign yet</h2>
          <p className="text-sm text-[var(--muted)] mb-4">
            Generate a 60-day plan built around this release. It is saved, so you can come back to
            it and pick up where you left off.
          </p>
          <button className="btn btn-primary" onClick={() => generate(false)} disabled={busy === "generate"}>
            {busy === "generate" ? "Generating… this takes a minute" : "Generate 60-day campaign"}
          </button>
          {error ? <p className="text-sm text-[var(--brand-2)] mt-3">{error}</p> : null}
        </div>
      ) : (
        <>
          <div className="card p-5 mb-6">
            <div className="flex items-center justify-between gap-3 mb-2">
              <span className="text-sm font-semibold">Campaign progress</span>
              <span className="text-sm text-[var(--muted)]">{done} / {tasks.length} done</span>
            </div>
            <ProgressBar pct={pct} />
            <div className="flex gap-2 mt-4">
              <button
                className="btn btn-ghost text-xs"
                onClick={() => {
                  if (window.confirm("Replace the generated activities with a fresh plan? Your own added activities and progress on them are kept.")) {
                    generate(true);
                  }
                }}
                disabled={busy === "generate"}
              >
                {busy === "generate" ? "Regenerating…" : "Regenerate plan"}
              </button>
            </div>
            {error ? <p className="text-sm text-[var(--brand-2)] mt-3">{error}</p> : null}
          </div>

          {PHASE_ORDER.map((phase) => {
            const list = byPhase[phase] ?? [];
            if (list.length === 0) return null;
            return (
              <section key={phase} className="mb-8">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <h2 className="font-semibold">{PHASE_LABELS[phase]}</h2>
                  <button className="btn btn-ghost text-xs" onClick={() => addTask(phase, list[0]?.day ?? 1)}>
                    + Add activity
                  </button>
                </div>
                <div className="grid gap-3">
                  {list.map((t) => (
                    <article key={t.id} className="card p-4">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={t.completed}
                          onChange={(e) => patchTask(t.id, { completed: e.target.checked })}
                          aria-label={`Mark "${t.title}" complete`}
                          className="mt-1"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <Chip tone="brand">Day {t.day}</Chip>
                            <Chip>{t.contentType}</Chip>
                            {t.custom ? <Chip tone="success">Yours</Chip> : null}
                          </div>
                          {editing === t.id ? (
                            <div className="grid gap-2 mt-2">
                              <input
                                className={inp}
                                defaultValue={t.title}
                                onBlur={(e) => patchTask(t.id, { title: e.target.value })}
                              />
                              <textarea
                                className={inp}
                                rows={2}
                                defaultValue={t.body}
                                onBlur={(e) => patchTask(t.id, { body: e.target.value })}
                              />
                              <label className="text-xs text-[var(--muted)]">
                                Day
                                <input
                                  type="number"
                                  min={1}
                                  max={60}
                                  className={inp}
                                  defaultValue={t.day}
                                  onBlur={(e) => patchTask(t.id, { day: Number(e.target.value) })}
                                />
                              </label>
                              <textarea
                                className={inp}
                                rows={2}
                                placeholder="Your notes"
                                defaultValue={t.notes}
                                onBlur={(e) => patchTask(t.id, { notes: e.target.value })}
                              />
                              <button className="btn btn-ghost text-xs self-start" onClick={() => setEditing(null)}>
                                Done editing
                              </button>
                            </div>
                          ) : (
                            <>
                              <h3 className={`font-medium ${t.completed ? "line-through opacity-60" : ""}`}>{t.title}</h3>
                              {t.body ? <p className="text-sm text-[var(--muted)] mt-1">{t.body}</p> : null}
                              {t.caption ? (
                                <p className="text-sm mt-2 border-l-2 border-[var(--border)] pl-3">{t.caption}</p>
                              ) : null}
                              {t.hashtags.length ? (
                                <p className="text-xs text-[var(--muted)] mt-2">
                                  {t.hashtags.map((h) => `#${h}`).join(" ")}
                                </p>
                              ) : null}
                              {t.notes ? <p className="text-xs mt-2 text-[var(--muted)]">Note: {t.notes}</p> : null}
                            </>
                          )}
                          <div className="flex gap-3 mt-3 text-xs">
                            <button className="text-[var(--muted)] hover:text-[var(--foreground)]" onClick={() => setEditing(editing === t.id ? null : t.id)}>
                              {editing === t.id ? "Close" : "Edit"}
                            </button>
                            {!t.custom ? (
                              <button
                                className="text-[var(--muted)] hover:text-[var(--foreground)]"
                                onClick={() => regenerateOne(t.id)}
                                disabled={busy === t.id}
                              >
                                {busy === t.id ? "Regenerating…" : "Regenerate"}
                              </button>
                            ) : null}
                            <button className="text-[var(--muted)] hover:text-[var(--brand-2)]" onClick={() => removeTask(t.id)}>
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </>
      )}

      <section className="card p-5 mt-8">
        <h2 className="font-semibold mb-2">Project notes</h2>
        <textarea
          className={inp}
          rows={4}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Anything you want to keep against this release."
        />
        <button className="btn btn-ghost text-xs mt-2" onClick={saveNotes} disabled={busy === "notes"}>
          {busy === "notes" ? "Saving…" : "Save notes"}
        </button>
      </section>
    </>
  );
}
