// Team Feedback — the web's /admin/feedback: responses to the review form at
// /feedback, newest first. Data: GET /api/mobile/admin/feedback (latest 200).
//
// Read-only there and here: this is a mailbox, not a reporting tool. The two
// exports the web page offers have no native equivalent — a CSV is a download
// and "print" is a browser dialog — so this screen opens the web page for those
// instead of inventing a second way to do them.
//
// Questions arrive already flattened to label/answer pairs, so adding a
// question to the form reaches this screen with no app release.

import { View } from "react-native";
import { Stack } from "expo-router";

import { AdminList } from "@/components/admin/AdminList";
import { AdminEmpty } from "@/components/admin/controls";
import { Button, Card, Chip, PageHeader, StatCard, Text } from "@/components/ui";
import { useApiQuery } from "@/hooks/useApi";
import { openInBrowser } from "@/lib/links";
import { absoluteUrl } from "@/config/env";
import { colors } from "@/theme/tokens";
import type { AdminFeedbackResponse } from "@/types/api";

const PATH = "/api/mobile/admin/feedback";

type Response = AdminFeedbackResponse["responses"][number];

function ResponseCard({ r }: { r: Response }) {
  return (
    <Card style={{ padding: 20, marginBottom: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Text weight="semibold">{r.name}</Text>
          {r.email ? (
            <Text variant="caption" color={colors.accent} selectable style={{ marginTop: 2 }}>
              {r.email}
            </Text>
          ) : null}
        </View>
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          {r.avg !== null ? <Chip label={`${r.avg.toFixed(1)} / 5 avg`} tone="brand" /> : null}
          <Text variant="caption">{new Date(r.createdAt).toLocaleString()}</Text>
        </View>
      </View>

      <View style={{ gap: 12, marginTop: 16 }}>
        {r.answers.map((a) => (
          <View key={a.label}>
            <Text variant="caption">{a.label}</Text>
            <Text variant="small" selectable color={colors.foreground} style={{ marginTop: 2 }}>
              {a.value}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

export default function AdminFeedback() {
  const query = useApiQuery<AdminFeedbackResponse>(PATH);
  const responses = query.data?.responses;
  const overall = query.data?.overall ?? null;

  const header = (
    <View style={{ paddingBottom: 20 }}>
      <PageHeader title="Team feedback" subtitle="Responses to the review form at /feedback." />

      <View style={{ gap: 12, marginTop: 16 }}>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <StatCard value={responses?.length ?? "—"} label="Responses" icon="inbox" />
          </View>
          <View style={{ flex: 1 }}>
            <StatCard
              value={overall === null ? "—" : `${overall.toFixed(1)} / 5`}
              label="Average of all ratings"
              icon="trophy"
            />
          </View>
        </View>
        <StatCard
          value={responses?.[0] ? new Date(responses[0].createdAt).toLocaleDateString() : "—"}
          label="Most recent"
          icon="calendar"
        />
      </View>

      <Card style={{ padding: 16, marginTop: 16, gap: 10 }}>
        <Text variant="small">
          Share riffartists.com/feedback with the team — their responses land here. Exporting a CSV
          and printing the lot live on /admin/feedback in a desktop browser.
        </Text>
        {/* The form is public, so the in-app browser can open it. The admin page
            is not: the app signs in with a bearer token, not the web cookie, so
            sending someone there would only show them a login screen. */}
        <View style={{ alignSelf: "flex-start" }}>
          <Button
            title="Open the form"
            size="sm"
            variant="ghost"
            onPress={() => void openInBrowser(absoluteUrl("/feedback"))}
          />
        </View>
      </Card>
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: "Team Feedback" }} />
      <AdminList
        query={query}
        select={(d) => d.responses}
        keyOf={(r) => r.id}
        renderItem={(r) => <ResponseCard key={r.id} r={r} />}
        header={header}
        empty={
          <AdminEmpty
            icon="inbox"
            title="No feedback yet."
            hint="Share the /feedback link with your team and their responses will land here."
          />
        }
      />
    </>
  );
}
