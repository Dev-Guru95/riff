import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ownedProject, jsonList } from "@/lib/release-projects";
import { Breadcrumb } from "@/components/ui";
import { CampaignClient, type TaskDTO, type ProjectDTO } from "./CampaignClient";

export const dynamic = "force-dynamic";

export default async function ReleaseDetail({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;

  const project = await ownedProject(id, session.id);
  if (!project) notFound();

  // Read the stored plan. Generation happens only on an explicit request, so
  // revisiting a project never rebuilds it or loses ticked-off progress.
  const tasks = await prisma.campaignTask.findMany({
    where: { projectId: id },
    orderBy: [{ day: "asc" }, { orderIndex: "asc" }],
  });

  const dto: ProjectDTO = {
    id: project.id,
    name: project.name,
    artistName: project.artistName,
    releaseType: project.releaseType,
    genre: project.genre,
    releaseDate: project.releaseDate?.toISOString() ?? null,
    artworkPath: project.artworkPath,
    trackTitles: jsonList(project.trackTitles),
    platforms: jsonList(project.platforms),
    streamingLinks: jsonList(project.streamingLinks),
    description: project.description,
    campaignStatus: project.campaignStatus,
    notes: project.notes,
  };

  const taskDtos: TaskDTO[] = tasks.map((t) => ({
    id: t.id,
    day: t.day,
    phase: t.phase,
    title: t.title,
    body: t.body,
    contentType: t.contentType,
    caption: t.caption,
    hashtags: jsonList(t.hashtags),
    completed: t.completed,
    custom: t.custom,
    notes: t.notes,
  }));

  return (
    <main className="max-w-5xl mx-auto px-4 py-8">
      <Breadcrumb href="/releases" label="Release Projects" />
      <CampaignClient project={dto} initialTasks={taskDtos} />
    </main>
  );
}
