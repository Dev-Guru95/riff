import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { ok, fail, parseBody, withRoute } from "@/lib/api";
import { canUseProjects, ownedProject, toBrief } from "@/lib/release-projects";
import { generateCampaign } from "@/lib/release-campaign";

// POST /api/projects/[id]/campaign — generate the 60-day plan.
//
// Refuses when a plan already exists unless { regenerate: true } is sent, so
// opening a project can never wipe an artist's ticked-off progress. A deliberate
// regenerate replaces generated tasks but KEEPS the artist's own custom ones.
const schema = z.object({ regenerate: z.boolean().optional() });

export const POST = withRoute(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);
  if (!(await canUseProjects(session.id))) {
    return fail("Release Projects are a Riff Pro feature.", 403, { reason: "not_pro" });
  }

  const { id } = await params;
  const project = await ownedProject(id, session.id);
  if (!project) return fail("Project not found", 404);

  const body = await parseBody(req, schema);
  if (body.error) return body.error;

  const existing = await prisma.campaignTask.count({ where: { projectId: id } });
  if (existing > 0 && !body.data.regenerate) {
    return fail("This project already has a campaign. Open it, or ask to regenerate.", 409, {
      reason: "already_generated",
    });
  }

  // Throws AiUnavailableError (-> 503) in production when DeepSeek is down,
  // rather than saving a placeholder plan and calling it generated.
  const { tasks, failedPhases } = await generateCampaign(toBrief(project));

  if (tasks.length === 0) {
    await prisma.releaseProject.update({ where: { id }, data: { campaignStatus: "failed" } });
    return fail("The campaign could not be generated. Please try again.", 503);
  }

  await prisma.$transaction(async (tx) => {
    if (body.data.regenerate) {
      // Custom tasks are the artist's own work — never discarded by a regenerate.
      await tx.campaignTask.deleteMany({ where: { projectId: id, custom: false } });
    }
    await tx.campaignTask.createMany({
      data: tasks.map((t, i) => ({
        projectId: id,
        day: t.day,
        phase: t.phase,
        title: t.title,
        body: t.body,
        contentType: t.contentType,
        caption: t.caption,
        hashtags: JSON.stringify(t.hashtags),
        orderIndex: i,
      })),
    });
    await tx.releaseProject.update({
      where: { id },
      data: { campaignStatus: "ready", campaignGeneratedAt: new Date() },
    });
  });

  return ok({ generated: tasks.length, failedPhases }, 201);
});
