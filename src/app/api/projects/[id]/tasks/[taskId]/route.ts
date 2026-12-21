import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { ok, fail, parseBody, withRoute } from "@/lib/api";
import { canUseProjects, ownedProject } from "@/lib/release-projects";

// PATCH  /api/projects/[id]/tasks/[taskId] — complete, edit, reschedule, note.
// DELETE /api/projects/[id]/tasks/[taskId] — remove an activity.
const schema = z.object({
  completed: z.boolean().optional(),
  day: z.number().int().min(1).max(60).optional(),
  phase: z.enum(["awareness", "pre_release", "release_week", "post_release"]).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  body: z.string().max(2000).optional(),
  contentType: z.string().max(30).optional(),
  caption: z.string().max(1000).optional(),
  hashtags: z.array(z.string().max(40)).max(10).optional(),
  notes: z.string().max(4000).optional(),
});

async function ownedTask(projectId: string, taskId: string, userId: string) {
  if (!(await ownedProject(projectId, userId))) return null;
  return prisma.campaignTask.findFirst({ where: { id: taskId, projectId } });
}

export const PATCH = withRoute(
  async (req: Request, { params }: { params: Promise<{ id: string; taskId: string }> }) => {
    const session = await getSession();
    if (!session) return fail("Not authenticated", 401);
    if (!(await canUseProjects(session.id))) return fail("Release Projects are a Riff Pro feature.", 403);

    const { id, taskId } = await params;
    const task = await ownedTask(id, taskId, session.id);
    if (!task) return fail("Task not found", 404);

    const body = await parseBody(req, schema);
    if (body.error) return body.error;
    const d = body.data;

    const updated = await prisma.campaignTask.update({
      where: { id: taskId },
      data: {
        ...(d.completed !== undefined
          ? { completed: d.completed, completedAt: d.completed ? new Date() : null }
          : {}),
        ...(d.day !== undefined ? { day: d.day } : {}),
        ...(d.phase !== undefined ? { phase: d.phase } : {}),
        ...(d.title !== undefined ? { title: d.title } : {}),
        ...(d.body !== undefined ? { body: d.body } : {}),
        ...(d.contentType !== undefined ? { contentType: d.contentType } : {}),
        ...(d.caption !== undefined ? { caption: d.caption } : {}),
        ...(d.hashtags !== undefined ? { hashtags: JSON.stringify(d.hashtags) } : {}),
        ...(d.notes !== undefined ? { notes: d.notes } : {}),
      },
      select: { id: true, completed: true, day: true, title: true, updatedAt: true },
    });
    return ok({ ...updated, updatedAt: updated.updatedAt.toISOString() });
  },
);

export const DELETE = withRoute(
  async (_req: Request, { params }: { params: Promise<{ id: string; taskId: string }> }) => {
    const session = await getSession();
    if (!session) return fail("Not authenticated", 401);

    const { id, taskId } = await params;
    const task = await ownedTask(id, taskId, session.id);
    if (!task) return fail("Task not found", 404);

    await prisma.campaignTask.delete({ where: { id: taskId } });
    return ok({ deleted: true });
  },
);
