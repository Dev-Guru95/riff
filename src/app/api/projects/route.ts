import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { ok, fail, parseBody, withRoute } from "@/lib/api";
import { canUseProjects, RELEASE_TYPES } from "@/lib/release-projects";

// GET  /api/projects — the caller's release projects.
// POST /api/projects — create one. Pro only.

const createSchema = z.object({
  name: z.string().trim().min(1).max(140),
  artistName: z.string().trim().max(140).optional(),
  releaseType: z.enum(RELEASE_TYPES).optional(),
  genre: z.string().trim().max(80).optional(),
  releaseDate: z.string().datetime().optional().nullable(),
  artworkPath: z.string().max(400).optional().nullable(),
  trackTitles: z.array(z.string().trim().max(200)).max(50).optional(),
  platforms: z.array(z.string().trim().max(40)).max(20).optional(),
  streamingLinks: z.array(z.string().trim().max(400)).max(20).optional(),
  description: z.string().max(4000).optional(),
  targetAudience: z.string().max(2000).optional(),
  objectives: z.string().max(2000).optional(),
  tone: z.string().max(500).optional(),
  extraNotes: z.string().max(4000).optional(),
});

export const GET = withRoute(async () => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);
  if (!(await canUseProjects(session.id))) {
    return ok({ eligible: false, projects: [] });
  }

  const projects = await prisma.releaseProject.findMany({
    where: { userId: session.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      artistName: true,
      releaseType: true,
      releaseDate: true,
      artworkPath: true,
      campaignStatus: true,
      createdAt: true,
      _count: { select: { tasks: true } },
    },
  });

  // Progress per project, in one grouped query rather than N.
  const done = await prisma.campaignTask.groupBy({
    by: ["projectId"],
    where: { projectId: { in: projects.map((p) => p.id) }, completed: true },
    _count: { _all: true },
  });

  return ok({
    eligible: true,
    projects: projects.map((p) => ({
      id: p.id,
      name: p.name,
      artistName: p.artistName,
      releaseType: p.releaseType,
      releaseDate: p.releaseDate?.toISOString() ?? null,
      artworkPath: p.artworkPath,
      campaignStatus: p.campaignStatus,
      createdAt: p.createdAt.toISOString(),
      taskCount: p._count.tasks,
      completedCount: done.find((d) => d.projectId === p.id)?._count._all ?? 0,
    })),
  });
});

export const POST = withRoute(async (req: Request) => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);
  if (!(await canUseProjects(session.id))) {
    return fail("Release Projects are a Riff Pro feature.", 403, { reason: "not_pro" });
  }

  const body = await parseBody(req, createSchema);
  if (body.error) return body.error;
  const d = body.data;

  const project = await prisma.releaseProject.create({
    data: {
      userId: session.id,
      name: d.name,
      artistName: d.artistName ?? "",
      releaseType: d.releaseType ?? "single",
      genre: d.genre ?? "",
      releaseDate: d.releaseDate ? new Date(d.releaseDate) : null,
      artworkPath: d.artworkPath ?? null,
      trackTitles: JSON.stringify(d.trackTitles ?? []),
      platforms: JSON.stringify(d.platforms ?? []),
      streamingLinks: JSON.stringify(d.streamingLinks ?? []),
      description: d.description ?? "",
      targetAudience: d.targetAudience ?? "",
      objectives: d.objectives ?? "",
      tone: d.tone ?? "",
      extraNotes: d.extraNotes ?? "",
    },
    select: { id: true, name: true, campaignStatus: true },
  });

  return ok(project, 201);
});
