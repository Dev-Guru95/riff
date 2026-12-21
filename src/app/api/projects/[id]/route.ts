import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { ok, fail, parseBody, withRoute } from "@/lib/api";
import { canUseProjects, ownedProject, jsonList, RELEASE_TYPES } from "@/lib/release-projects";

// GET    /api/projects/[id] — the project and its saved 60-day plan.
//                             Reads stored rows; never regenerates.
// PATCH  /api/projects/[id] — edit details or notes.
// DELETE /api/projects/[id] — remove it and its tasks (cascade).

const patchSchema = z.object({
  name: z.string().trim().min(1).max(140).optional(),
  artistName: z.string().trim().max(140).optional(),
  releaseType: z.enum(RELEASE_TYPES).optional(),
  genre: z.string().trim().max(80).optional(),
  releaseDate: z.string().datetime().nullable().optional(),
  artworkPath: z.string().max(400).nullable().optional(),
  trackTitles: z.array(z.string().trim().max(200)).max(50).optional(),
  platforms: z.array(z.string().trim().max(40)).max(20).optional(),
  streamingLinks: z.array(z.string().trim().max(400)).max(20).optional(),
  description: z.string().max(4000).optional(),
  targetAudience: z.string().max(2000).optional(),
  objectives: z.string().max(2000).optional(),
  tone: z.string().max(500).optional(),
  extraNotes: z.string().max(4000).optional(),
  notes: z.string().max(8000).optional(),
});

export const GET = withRoute(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);
  const { id } = await params;

  const project = await ownedProject(id, session.id);
  if (!project) return fail("Project not found", 404);

  const tasks = await prisma.campaignTask.findMany({
    where: { projectId: id },
    orderBy: [{ day: "asc" }, { orderIndex: "asc" }],
  });

  return ok({
    project: {
      ...project,
      releaseDate: project.releaseDate?.toISOString() ?? null,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
      campaignGeneratedAt: project.campaignGeneratedAt?.toISOString() ?? null,
      trackTitles: jsonList(project.trackTitles),
      platforms: jsonList(project.platforms),
      streamingLinks: jsonList(project.streamingLinks),
    },
    tasks: tasks.map((t) => ({
      ...t,
      hashtags: jsonList(t.hashtags),
      completedAt: t.completedAt?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
  });
});

export const PATCH = withRoute(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);
  if (!(await canUseProjects(session.id))) return fail("Release Projects are a Riff Pro feature.", 403);

  const { id } = await params;
  const project = await ownedProject(id, session.id);
  if (!project) return fail("Project not found", 404);

  const body = await parseBody(req, patchSchema);
  if (body.error) return body.error;
  const d = body.data;

  const updated = await prisma.releaseProject.update({
    where: { id },
    data: {
      ...(d.name !== undefined ? { name: d.name } : {}),
      ...(d.artistName !== undefined ? { artistName: d.artistName } : {}),
      ...(d.releaseType !== undefined ? { releaseType: d.releaseType } : {}),
      ...(d.genre !== undefined ? { genre: d.genre } : {}),
      ...(d.releaseDate !== undefined ? { releaseDate: d.releaseDate ? new Date(d.releaseDate) : null } : {}),
      ...(d.artworkPath !== undefined ? { artworkPath: d.artworkPath } : {}),
      ...(d.trackTitles !== undefined ? { trackTitles: JSON.stringify(d.trackTitles) } : {}),
      ...(d.platforms !== undefined ? { platforms: JSON.stringify(d.platforms) } : {}),
      ...(d.streamingLinks !== undefined ? { streamingLinks: JSON.stringify(d.streamingLinks) } : {}),
      ...(d.description !== undefined ? { description: d.description } : {}),
      ...(d.targetAudience !== undefined ? { targetAudience: d.targetAudience } : {}),
      ...(d.objectives !== undefined ? { objectives: d.objectives } : {}),
      ...(d.tone !== undefined ? { tone: d.tone } : {}),
      ...(d.extraNotes !== undefined ? { extraNotes: d.extraNotes } : {}),
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
    },
    select: { id: true, name: true, updatedAt: true },
  });
  return ok({ ...updated, updatedAt: updated.updatedAt.toISOString() });
});

export const DELETE = withRoute(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);
  const { id } = await params;

  const project = await ownedProject(id, session.id);
  if (!project) return fail("Project not found", 404);

  await prisma.releaseProject.delete({ where: { id } });
  return ok({ deleted: true });
});
