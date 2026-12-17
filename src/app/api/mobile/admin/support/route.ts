import { prisma } from "@/lib/prisma";
import { ok, withRoute } from "@/lib/api";
import { requireStaff } from "@/lib/mobile/staff";
import { categoryLabel } from "@/lib/support";
import type { AdminSupportResponse, AdminSupportTicket } from "@/lib/mobile/types";

// GET /api/mobile/admin/support?status=open|in_progress|resolved|all —
// src/app/(admin)/admin/support/page.tsx (newest 200, with the queue counts).
// Staff only. Act with PATCH /api/admin/support/[id] (reviewer or admin), the
// same write route the web page uses.
export const GET = withRoute(async (req: Request) => {
  const gate = await requireStaff();
  if (gate.error) return gate.error;

  // Opens on the queue that needs work, exactly like the web page.
  const filter = new URL(req.url).searchParams.get("status") ?? "open";

  const [tickets, counts] = await Promise.all([
    prisma.supportTicket.findMany({
      where: filter === "all" ? {} : { status: filter },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.supportTicket.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const countFor = (value: string) => counts.find((c) => c.status === value)?._count._all ?? 0;

  const rows: AdminSupportTicket[] = tickets.map((t) => {
    // Written by our own route as JSON, but a parse failure must not take the
    // response down — serve the ticket without its context instead.
    let meta: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(t.meta) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        meta = parsed as Record<string, unknown>;
      }
    } catch {
      meta = {};
    }
    // userAgent is dropped here as on the web: it is a wall of text that tells
    // triage nothing a phone screen has room for.
    const context = Object.entries(meta)
      .filter(([k, v]) => k !== "userAgent" && v !== undefined && v !== null && v !== "")
      .map(([k, v]) => `${k}: ${String(v)}`);

    return {
      id: t.id,
      reference: t.reference,
      userId: t.userId,
      name: t.name,
      email: t.email,
      category: t.category,
      categoryLabel: categoryLabel(t.category),
      subject: t.subject,
      message: t.message,
      status: t.status,
      staffNotes: t.staffNotes,
      context,
      createdAt: t.createdAt.toISOString(),
    };
  });

  const body: AdminSupportResponse = {
    status: filter,
    tickets: rows,
    counts: {
      open: countFor("open"),
      inProgress: countFor("in_progress"),
      resolved: countFor("resolved"),
      total: counts.reduce((sum, c) => sum + c._count._all, 0),
    },
  };
  return ok(body);
});
