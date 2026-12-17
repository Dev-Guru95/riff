import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin";
import { withRoute } from "@/lib/api";
import { QUESTIONS, answerToText, type Answers } from "@/lib/feedback-form";

// GET /api/admin/feedback/export — every response as a CSV, one row per person
// and one column per question, so it opens straight into a spreadsheet.
// Staff only (the responses carry the reviewers' names and emails).

/** RFC 4180 quoting. Also neutralises leading =, +, - and @ so a spreadsheet
 *  treats a pasted answer as text rather than as a formula. */
function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const GET = withRoute(async () => {
  const guard = await requireAdmin("admin");
  if (guard.error) return guard.error;

  const rows = await prisma.projectFeedback.findMany({ orderBy: { createdAt: "desc" } });

  const header = ["Submitted", "Name", "Email", ...QUESTIONS.map((q) => q.label)];
  const lines = [header.map(csvCell).join(",")];

  for (const row of rows) {
    let answers: Answers = {};
    try {
      const parsed = JSON.parse(row.answers) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) answers = parsed as Answers;
    } catch {
      answers = {};
    }
    lines.push(
      [
        row.createdAt.toISOString(),
        row.name,
        row.email,
        ...QUESTIONS.map((q) => answerToText(answers[q.key])),
      ]
        .map(csvCell)
        .join(","),
    );
  }

  const date = new Date().toISOString().slice(0, 10);
  // The BOM is what makes Excel read the UTF-8 (em dashes, accented names).
  return new Response(`﻿${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="riff-team-feedback-${date}.csv"`,
      "cache-control": "no-store",
    },
  });
});
