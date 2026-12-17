// Support — the web's /admin/support (page.tsx + SupportTicketActions.tsx):
// the team's inbox of requests raised from /support on the web or the Support
// screen in the app, newest first, worked in place.
//
// Data:    GET /api/mobile/admin/support?status=open|in_progress|resolved|all (latest 200)
// Actions: PATCH /api/admin/support/:id { status?, staffNotes? } (reviewer or admin)
//
// The row is the record — email is a notification on top of it — so this screen
// is the whole feature on a phone, not a preview of the web one.

import { useState } from "react";
import { Linking, View } from "react-native";
import { Stack } from "expo-router";

import { useStaffAccess } from "@/components/admin/access";
import { AdminList } from "@/components/admin/AdminList";
import { AdminEmpty, MONO, Quote, ViewOnlyNote } from "@/components/admin/controls";
import { useAdminCall } from "@/components/admin/useAdminAction";
import { Button, Card, Chip, Field, PageHeader, Pill, StatCard, Text, useToast } from "@/components/ui";
import { useApiQuery } from "@/hooks/useApi";
import { mailtoHref } from "@/lib/safe-url";
import { colors } from "@/theme/tokens";
import type { AdminSupportResponse, AdminSupportTicket } from "@/types/api";

const PATH = "/api/mobile/admin/support";

// "All" first, then the statuses in queue order — the web's tab row.
const TABS = [
  { key: "all", label: "All" },
  { key: "open", label: "Open" },
  { key: "in_progress", label: "In progress" },
  { key: "resolved", label: "Resolved" },
] as const;

const STATUSES = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "resolved", label: "Resolved" },
] as const;

// Same ceiling as STAFF_NOTES_MAX in the web's src/lib/support.ts, which is
// where the server enforces it.
const STAFF_NOTES_MAX = 4000;

function statusTone(status: string) {
  return status === "resolved" ? "success" : status === "open" ? "brand" : "muted";
}

function statusLabel(status: string) {
  return STATUSES.find((s) => s.value === status)?.label ?? status;
}

/** The web's SupportTicketActions: status buttons, then working notes. */
function TicketActions({ ticket }: { ticket: AdminSupportTicket }) {
  const toast = useToast();
  const { call, busy } = useAdminCall([PATH]);
  // Seeded from the row and then owned by this box, exactly as the web's
  // SupportTicketActions does it — a refetch mid-sentence must not rewrite what
  // someone is typing. TicketCard is keyed by ticket id, so scrolling (and
  // FlashList recycling the row) always gives a different ticket its own state.
  const [notes, setNotes] = useState(ticket.staffNotes);
  const [saved, setSaved] = useState(ticket.staffNotes);

  async function patch(body: { status?: string; staffNotes?: string }) {
    const res = await call(`/api/admin/support/${ticket.id}`, "PATCH", body);
    // `error: ""` means a call was already in flight — not something to toast.
    if (!res.ok && res.error) toast(res.error, "error");
    return res.ok;
  }

  async function saveNotes() {
    if (notes === saved) return;
    if (await patch({ staffNotes: notes })) setSaved(notes);
  }

  return (
    <View style={{ gap: 12, marginTop: 16 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {STATUSES.map((s) => (
          <Button
            key={s.value}
            title={s.label}
            size="sm"
            variant={s.value === ticket.status ? "primary" : "ghost"}
            disabled={busy || s.value === ticket.status}
            onPress={() => void patch({ status: s.value })}
          />
        ))}
      </View>

      <Field
        label="Internal notes — never shown to the artist"
        value={notes}
        onChangeText={setNotes}
        onBlur={() => void saveNotes()}
        maxLength={STAFF_NOTES_MAX}
        editable={!busy}
        multiline
        numberOfLines={3}
        textAlignVertical="top"
        placeholder="What you checked, what you replied, who is picking it up."
        hint={notes === saved ? "Saved" : "Unsaved — tap Save notes"}
      />
      {notes !== saved ? (
        <View style={{ alignSelf: "flex-start" }}>
          <Button title="Save notes" size="sm" variant="ghost" disabled={busy} onPress={() => void saveNotes()} />
        </View>
      ) : null}
    </View>
  );
}

function TicketCard({ t, canAct }: { t: AdminSupportTicket; canAct: boolean }) {
  // Opens the device mail app with the reference already in the subject, so a
  // reply threads against the row the same way the web's mailto does.
  // The address is someone else's input, so it is not interpolated raw: see
  // mailtoHref in src/lib/safe-url.ts.
  const replyTo = mailtoHref(t.email, `Re: [${t.reference}] ${t.subject}`);

  return (
    <Card style={{ padding: 20, marginBottom: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <View style={{ flex: 1, minWidth: 160 }}>
          <Text weight="semibold">{t.subject}</Text>
          <Text variant="caption" style={{ marginTop: 2 }}>
            {t.name ? `${t.name} · ` : ""}
            <Text
              variant="caption"
              color={colors.accent}
              accessibilityRole="link"
              onPress={replyTo ? () => void Linking.openURL(replyTo) : undefined}
            >
              {t.email}
            </Text>
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <Chip label={statusLabel(t.status)} tone={statusTone(t.status)} />
          <Chip label={t.categoryLabel} />
        </View>
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2, marginTop: 10 }}>
        <Text variant="caption" selectable style={{ fontFamily: MONO }}>{t.reference}</Text>
        <Text variant="caption">{new Date(t.createdAt).toLocaleString()}</Text>
        {t.context.map((c) => (
          <Text key={c} variant="caption">{c}</Text>
        ))}
        <Text variant="caption" selectable style={t.userId ? { fontFamily: MONO } : undefined}>
          {t.userId ? `user ${t.userId}` : "account deleted"}
        </Text>
      </View>

      <Quote style={{ marginTop: 12, paddingVertical: 10 }}>
        <Text variant="small" selectable>{t.message}</Text>
      </Quote>

      {canAct ? (
        <TicketActions ticket={t} />
      ) : t.staffNotes ? (
        <View style={{ marginTop: 12 }}>
          <Text variant="label">Internal notes</Text>
          <Text variant="small" selectable style={{ marginTop: 4 }}>{t.staffNotes}</Text>
        </View>
      ) : null}
    </Card>
  );
}

export default function AdminSupport() {
  // Opens on the queue that needs work rather than on everything ever sent.
  const [status, setStatus] = useState<(typeof TABS)[number]["key"]>("open");
  const query = useApiQuery<AdminSupportResponse>(PATH, { status });
  const { role, can } = useStaffAccess();
  // The server's floor for this route is "reviewer": the whole staff answers
  // support, exactly as they work the submission queue.
  const canAct = can("reviewer");
  const counts = query.data?.counts;

  const countFor = (key: string) =>
    !counts ? "" : key === "open" ? ` (${counts.open})` : key === "in_progress" ? ` (${counts.inProgress})` : ` (${counts.resolved})`;

  const header = (
    <View style={{ paddingBottom: 20 }}>
      <PageHeader title="Support" subtitle="Requests from artists, raised on the web or in the app." />
      {!canAct ? (
        <View style={{ marginTop: 8, marginBottom: 12 }}>
          <ViewOnlyNote role={role} needs="reviewer or admin" />
        </View>
      ) : null}

      <View style={{ gap: 12, marginTop: 16 }}>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <StatCard value={counts?.open ?? "—"} label="Open" icon="inbox" />
          </View>
          <View style={{ flex: 1 }}>
            <StatCard value={counts?.inProgress ?? "—"} label="In progress" icon="clipboard" />
          </View>
        </View>
        <StatCard value={counts?.total ?? "—"} label="All time" icon="chat" />
      </View>

      <View style={{ flexDirection: "row", gap: 4, flexWrap: "wrap", marginTop: 16 }} accessibilityRole="tablist">
        {TABS.map((t) => (
          <Pill
            key={t.key}
            label={t.key === "all" ? t.label : `${t.label}${countFor(t.key)}`}
            active={status === t.key}
            onPress={() => setStatus(t.key)}
          />
        ))}
      </View>
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: "Support" }} />
      <AdminList
        query={query}
        select={(d) => d.tickets}
        keyOf={(t) => t.id}
        extraData={canAct}
        renderItem={(t) => <TicketCard key={t.id} t={t} canAct={canAct} />}
        header={header}
        empty={
          <AdminEmpty
            icon="inbox"
            title="Nothing in this queue."
            hint={
              status === "open"
                ? "No open support requests. Switch to All to see everything that has come in."
                : "No requests match this filter."
            }
          />
        }
      />
    </>
  );
}
