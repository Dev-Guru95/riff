import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { ok, fail, parseBody, withRoute } from "@/lib/api";
import { canUseProjects, ownedProject, toBrief } from "@/lib/release-projects";
import { regenerateTask } from "@/lib/release-campaign";
import type { Phase } from "@/lib/release-campaign";

// POST /api/projects/[id]/tasks/[taskId]/regenerate — one fresh idea for one day.
const schema = z.object({ direction: z.string().max(280).optional() });

export const POST = withRoute(
  async (req: Request, { params }: { params: Promise<{ id: string; taskId: string }> }) => {
    const session = await getSession();
    if (!session) return fail("Not authenticated", 401);
    if (!(await canUseProjects(session.id))) {
      return fail("Release Projects are a Riff Pro feature.", 403, { reason: "not_pro" });
    }

    const { id, taskId } = await params;
    const project = await ownedProject(id, session.id);
    if (!project) return fail("Project not found", 404);

    const task = await prisma.campaignTask.findFirst({ where: { id: taskId, projectId: id } });
    if (!task) return fail("Task not found", 404);

    const body = await parseBody(req, schema);
    if (body.error) return body.error;

    const fresh = await regenerateTask(
      toBrief(project),
      { day: task.day, phase: task.phase as Phase, title: task.title, contentType: task.contentType },
      body.data.direction,
    );
    if (!fresh) return fail("Could not regenerate this activity. Please try again.", 503);

    // Completion state and the artist's own notes survive a regenerate.
    const updated = await prisma.campaignTask.update({
      where: { id: taskId },
      data: {
        title: fresh.title,
        body: fresh.body,
        contentType: fresh.contentType,
        caption: fresh.caption,
        hashtags: JSON.stringify(fresh.hashtags),
      },
      select: { id: true, title: true, body: true, contentType: true, caption: true, hashtags: true },
    });
    return ok({ ...updated, hashtags: fresh.hashtags });
  },
);
