import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parseBody, ok, fail, tooMany, withRoute } from "@/lib/api";
import { rateLimit, clientIp } from "@/lib/ratelimit";
import { QUESTIONS, LONG_ANSWER_MAX, type Answers } from "@/lib/feedback-form";

// POST /api/feedback — a teammate submits the review form at /feedback.
//
// Deliberately unauthenticated: the point is a link you can paste to people who
// do not have a Riff account. That makes it the one open write endpoint, so it
// is rate limited per IP and every answer is checked against the question
// definition — an unknown key, an out-of-range rating or an option that is not
// on the list is rejected rather than stored.
const answerSchema = z.union([z.string(), z.number(), z.array(z.string())]);

const schema = z.object({
  name: z.string().trim().min(1, "Tell us who you are").max(80),
  // Optional, but a malformed one is a typo worth catching rather than storing:
  // it is how we would reply with a follow-up question.
  email: z.string().trim().email().max(160).or(z.literal("")).optional().default(""),
  answers: z.record(z.string(), answerSchema),
});

// 20 accepted submissions per IP per hour: enough for a whole team behind one
// office NAT, useless to anyone scripting it. Checked after validation rather
// than before, so a reviewer who trips the validator a few times does not burn
// their own quota — what the limit protects is the row written at the end.
const FEEDBACK_LIMIT = { limit: 20, windowMs: 60 * 60_000 };

function validateAnswers(raw: Record<string, unknown>): { answers: Answers } | { error: string } {
  const clean: Answers = {};

  for (const [key, value] of Object.entries(raw)) {
    const q = QUESTIONS.find((x) => x.key === key);
    if (!q) return { error: `Unknown question: ${key}` };

    if (q.type === "rating") {
      if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5) {
        return { error: `${q.label} must be a rating from 1 to 5` };
      }
      clean[key] = value;
    } else if (q.type === "choice") {
      if (typeof value !== "string" || !q.options?.includes(value)) {
        return { error: `${q.label} is not one of the available options` };
      }
      clean[key] = value;
    } else if (q.type === "multi") {
      if (!Array.isArray(value) || value.some((v) => !q.options?.includes(v))) {
        return { error: `${q.label} is not one of the available options` };
      }
      // Empty means "ticked nothing", which is the same as not answering.
      if (value.length > 0) clean[key] = [...new Set(value)];
    } else {
      if (typeof value !== "string") return { error: `${q.label} must be text` };
      const text = value.trim();
      if (text.length > LONG_ANSWER_MAX) {
        return { error: `${q.label} is too long (max ${LONG_ANSWER_MAX} characters)` };
      }
      if (text) clean[key] = text;
    }
  }

  for (const q of QUESTIONS) {
    if (q.required && clean[q.key] === undefined) return { error: `${q.label} is required` };
  }

  return { answers: clean };
}

export const POST = withRoute(async (req: Request) => {
  const body = await parseBody(req, schema);
  if (body.error) return body.error;

  const result = validateAnswers(body.data.answers);
  if ("error" in result) return fail(result.error, 422);

  const rl = rateLimit(`feedback:${clientIp(req)}`, FEEDBACK_LIMIT.limit, FEEDBACK_LIMIT.windowMs);
  if (!rl.ok) return tooMany(rl.retryAfterSec);

  const saved = await prisma.projectFeedback.create({
    data: { name: body.data.name, email: body.data.email, answers: JSON.stringify(result.answers) },
    select: { id: true },
  });

  return ok({ id: saved.id }, 201);
});
