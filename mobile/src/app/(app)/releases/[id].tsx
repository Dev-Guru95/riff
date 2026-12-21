// A release and its 60-day campaign — the web's /releases/[id].
// Data: GET /api/projects/:id. Generation is POST /api/projects/:id/campaign.
//
// The plan is generated once and stored. Opening this screen reads saved rows;
// it never regenerates, so ticked-off progress survives and an artist is not
// charged four model calls for revisiting their own project.

import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Stack, useLocalSearchParams } from "expo-router";

import {
  Button, Card, Chip, PageHeader, ProgressBar, QueryView, Screen, Section, Text, useToast,
} from "@/components/ui";
import { useApiMutation, useApiQuery } from "@/hooks/useApi";
import { colors } from "@/theme/tokens";
import type { CampaignTaskDTO, ProjectDetailResponse } from "@/types/api";

const PHASES = [
  { key: "awareness", label: "Phase 1 · Awareness & preparation" },
  { key: "pre_release", label: "Phase 2 · Pre-release promotion" },
  { key: "release_week", label: "Phase 3 · Release week" },
  { key: "post_release", label: "Phase 4 · Post-release promotion" },
] as const;

function TaskCard({
  task, onToggle, busy, onCopy,
}: {
  task: CampaignTaskDTO;
  onToggle: (next: boolean) => void;
  busy: boolean;
  onCopy: (text: string) => void;
}) {
  const tags = task.hashtags.map((h) => `#${h}`).join(" ");
  return (
    <Card>
      <View style={styles.taskHead}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: task.completed }}
          accessibilityLabel={`Mark "${task.title}" ${task.completed ? "not done" : "done"}`}
          disabled={busy}
          onPress={() => onToggle(!task.completed)}
          style={[styles.check, task.completed && styles.checkOn]}
        >
          {task.completed ? <Text variant="caption" color={colors.background}>✓</Text> : null}
        </Pressable>

        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <View style={styles.chips}>
            <Chip label={`Day ${task.day}`} tone="brand" />
            <Chip label={task.contentType} />
            {task.custom ? <Chip label="Yours" tone="success" /> : null}
          </View>

          <Text variant="body" style={task.completed ? styles.done : undefined}>{task.title}</Text>
          {task.body ? <Text variant="small">{task.body}</Text> : null}

          {task.caption ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Copy this caption"
              onPress={() => onCopy(tags ? `${task.caption}\n\n${tags}` : task.caption)}
              style={styles.caption}
            >
              <Text variant="small">{task.caption}</Text>
              {tags ? <Text variant="caption" style={{ marginTop: 6 }}>{tags}</Text> : null}
              <Text variant="caption" color={colors.brand} style={{ marginTop: 8 }}>
                Tap to copy
              </Text>
            </Pressable>
          ) : null}

          {task.notes ? <Text variant="caption">Note: {task.notes}</Text> : null}
        </View>
      </View>
    </Card>
  );
}

export default function ReleaseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const path = `/api/projects/${id}`;
  const query = useApiQuery<ProjectDetailResponse>(id ? path : null);
  const [busyTask, setBusyTask] = useState<string | null>(null);

  const generate = useApiMutation<{ generated: number }>({
    invalidates: [path],
    onSuccess: (d) => toast(`Campaign ready — ${d.generated} activities`),
  });
  const patch = useApiMutation({ invalidates: [path], onSuccess: () => setBusyTask(null) });

  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text);
    toast("Copied");
  };

  const data = query.data;
  const grouped = useMemo(() => {
    const map: Record<string, CampaignTaskDTO[]> = {};
    for (const t of data?.tasks ?? []) (map[t.phase] ??= []).push(t);
    for (const k of Object.keys(map)) map[k].sort((a, b) => a.day - b.day);
    return map;
  }, [data]);

  return (
    <Screen onRefresh={query.refetch} bottomOffset={96}>
      <Stack.Screen options={{ title: data?.project.name ?? "Release" }} />
      <QueryView query={query}>
        {(d) => {
          const done = d.tasks.filter((t) => t.completed).length;
          const pct = d.tasks.length ? Math.round((done / d.tasks.length) * 100) : 0;
          return (
            <View style={{ gap: 20 }}>
              <PageHeader
                title={d.project.name}
                subtitle={
                  (d.project.artistName || "—") +
                  " · " +
                  d.project.releaseType +
                  (d.project.releaseDate
                    ? ` · ${new Date(d.project.releaseDate).toLocaleDateString()}`
                    : "")
                }
              />

              {d.project.description ? (
                <Card><Text variant="small">{d.project.description}</Text></Card>
              ) : null}

              {d.tasks.length === 0 ? (
                <Card>
                  <Text variant="heading">No campaign yet</Text>
                  <Text variant="small" style={{ marginTop: 6, marginBottom: 14 }}>
                    Generate a 60-day plan built around this release. It is saved, so you can come
                    back and pick up where you left off.
                  </Text>
                  <Button
                    title="Generate 60-day campaign"
                    loading={generate.isPending}
                    onPress={() =>
                      generate.mutate({ path: `${path}/campaign`, method: "POST", body: {} })
                    }
                  />
                  {generate.isPending ? (
                    <Text variant="caption" style={{ marginTop: 10 }}>
                      This takes about a minute.
                    </Text>
                  ) : null}
                </Card>
              ) : (
                <>
                  <Card>
                    <View style={styles.between}>
                      <Text variant="label">Campaign progress</Text>
                      <Text variant="small">{done} / {d.tasks.length} done</Text>
                    </View>
                    <View style={{ marginTop: 10 }}><ProgressBar pct={pct} /></View>
                  </Card>

                  {PHASES.map((ph) => {
                    const list = grouped[ph.key] ?? [];
                    if (list.length === 0) return null;
                    return (
                      <Section key={ph.key} title={ph.label}>
                        {list.map((t) => (
                          <TaskCard
                            key={t.id}
                            task={t}
                            busy={busyTask === t.id}
                            onCopy={copy}
                            onToggle={(next) => {
                              setBusyTask(t.id);
                              patch.mutate({
                                path: `${path}/tasks/${t.id}`,
                                method: "PATCH",
                                body: { completed: next },
                              });
                            }}
                          />
                        ))}
                      </Section>
                    );
                  })}
                </>
              )}
            </View>
          );
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  taskHead: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  check: {
    width: 22, height: 22, borderRadius: 6, borderWidth: 1,
    borderColor: colors.border, alignItems: "center", justifyContent: "center", marginTop: 2,
  },
  checkOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  done: { textDecorationLine: "line-through", opacity: 0.6 },
  caption: {
    borderLeftWidth: 2, borderLeftColor: colors.border, paddingLeft: 10, paddingVertical: 2,
  },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
});
