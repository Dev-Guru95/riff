import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { ok, fail, parseBody, withRoute } from "@/lib/api";
import { canUseProjects, ownedProject } from "@/lib/release-projects";

// POST /api/projects/[id]/tasks — add the artist's own activity to the plan.
const schema = z.object({
  day: z.number().int().min(1).max(60),
  phase: z.enum(["awareness", "pre_release", "release_week", "post_release"]),
  title: z.string().trim().min(1).max(200),
  body: z.string().max(2000).optional(),
  contentType: z.string().max(30).optional(),
  caption: z.string().max(1000).optional(),
  hashtags: z.array(z.string().max(40)).max(10).optional(),
});

export const POST = withRoute(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const session = await getSession();
  if (!session) return fail("Not authenticated", 401);
  if (!(await canUseProjects(session.id))) return fail("Release Projects are a Riff Pro feature.", 403);

  const { id } = await params;
  if (!(await ownedProject(id, session.id))) return fail("Project not found", 404);

  const body = await parseBody(req, schema);
  if (body.error) return body.error;
  const d = body.data;

  const task = await prisma.campaignTask.create({
    data: {
      projectId: id,
      day: d.day,
      phase: d.phase,
      title: d.title,
      body: d.body ?? "",
      contentType: d.contentType ?? "other",
      caption: d.caption ?? "",
      hashtags: JSON.stringify(d.hashtags ?? []),
      custom: true,
    },
    select: { id: true, day: true, title: true },
  });
  return ok(task, 201);
});
