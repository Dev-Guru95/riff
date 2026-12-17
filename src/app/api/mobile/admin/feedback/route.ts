import { prisma } from "@/lib/prisma";
import { ok, withRoute } from "@/lib/api";
import { requireStaff } from "@/lib/mobile/staff";
import { SECTIONS, answerToText, averageRating, type Answers } from "@/lib/feedback-form";
import type { AdminFeedbackResponse } from "@/lib/mobile/types";

// GET /api/mobile/admin/feedback — src/app/(admin)/admin/feedback/page.tsx
// (newest 200 responses to the review form at /feedback). Read-only there too:
// this is a mailbox, not a reporting tool. CSV export and print stay on the web.
//
// Answers are flattened to label/text pairs here so the app needs no copy of
// the question list — adding a question on the server reaches the app with no
// release.
export const GET = withRoute(async () => {
  const gate = await requireStaff();
  if (gate.error) return gate.error;

  const rows = await prisma.projectFeedback.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  const questions = SECTIONS.flatMap((s) => s.questions);

  const responses = rows.map((r) => {
    // Our own route wrote this JSON, but a parse failure must not take the
    // response down — serve the row with no answers rather than a 500.
    let answers: Answers = {};
    try {
      const parsed = JSON.parse(r.answers) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) answers = parsed as Answers;
    } catch {
      answers = {};
    }
    return {
      id: r.id,
      name: r.name,
      email: r.email,
      avg: averageRating(answers),
      createdAt: r.createdAt.toISOString(),
      answers: questions
        .filter((q) => answers[q.key] !== undefined)
        .map((q) => ({
          label: q.label,
          value: q.type === "rating" ? `${answerToText(answers[q.key])} / 5` : answerToText(answers[q.key]),
        })),
    };
  });

  const rated = responses.map((r) => r.avg).filter((a): a is number => a !== null);

  const body: AdminFeedbackResponse = {
    overall: rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null,
    responses,
  };
  return ok(body);
});
