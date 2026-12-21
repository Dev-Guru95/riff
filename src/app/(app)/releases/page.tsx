import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canUseProjects } from "@/lib/release-projects";
import { PageHeader, EmptyState, Chip, ProgressBar } from "@/components/ui";
import { NewReleaseForm } from "./NewReleaseForm";

export const dynamic = "force-dynamic";

export default async function ReleasesPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/releases");

  if (!(await canUseProjects(session.id))) {
    return (
      <main className="max-w-2xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold mb-3">Release Projects is a Pro feature</h1>
        <p className="text-sm text-[var(--muted)] mb-8">
          Plan a whole release — a 60-day campaign built around your record, your genre and your
          audience, with every activity written out and tracked.
        </p>
        <Link href="/pricing" className="btn btn-primary">See plans</Link>
      </main>
    );
  }

  const projects = await prisma.releaseProject.findMany({
    where: { userId: session.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, name: true, artistName: true, releaseType: true, releaseDate: true,
      campaignStatus: true, artworkPath: true,
      _count: { select: { tasks: true } },
    },
  });

  const doneCounts = await prisma.campaignTask.groupBy({
    by: ["projectId"],
    where: { projectId: { in: projects.map((p) => p.id) }, completed: true },
    _count: { _all: true },
  });

  return (
    <main className="max-w-5xl mx-auto px-4 py-8">
      <PageHeader
        title="Release Projects"
        subtitle="Plan a release end to end: a 60-day campaign, written for this record."
      />

      <NewReleaseForm />

      {projects.length === 0 ? (
        <EmptyState
          icon="music"
          title="No releases yet"
          hint="Create your first release project and generate its campaign."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 mt-6">
          {projects.map((p) => {
            const done = doneCounts.find((d) => d.projectId === p.id)?._count._all ?? 0;
            const pct = p._count.tasks ? Math.round((done / p._count.tasks) * 100) : 0;
            return (
              <Link key={p.id} href={`/releases/${p.id}`} className="card p-5 hover:border-[var(--brand)] transition">
                <div className="flex items-start justify-between gap-3 mb-2">
                  <h2 className="font-semibold">{p.name}</h2>
                  <Chip tone={p.campaignStatus === "ready" ? "success" : "muted"}>
                    {p.campaignStatus === "ready" ? "Campaign ready" : "No campaign yet"}
                  </Chip>
                </div>
                <p className="text-sm text-[var(--muted)] mb-3">
                  {p.artistName || "—"} · {p.releaseType}
                  {p.releaseDate ? ` · ${new Date(p.releaseDate).toLocaleDateString()}` : ""}
                </p>
                {p._count.tasks > 0 ? (
                  <>
                    <ProgressBar pct={pct} />
                    <p className="text-xs text-[var(--muted)] mt-2">
                      {done} of {p._count.tasks} activities done
                    </p>
                  </>
                ) : null}
              </Link>
            );
          })}
        </div>
      )}
    </main>
  );
}
