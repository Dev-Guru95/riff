// Release Projects — the web's /releases. List of releases, and the form that
// creates one. Data: GET|POST /api/projects.
//
// Pro-only, decided by the server's `eligible` flag, not by the app.

import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { router, Stack, type Href } from "expo-router";

import {
  Button, Card, Chip, EmptyState, PageHeader, ProgressBar, QueryView, Screen, Text,
} from "@/components/ui";
import { useApiMutation, useApiQuery } from "@/hooks/useApi";
import { colors, fonts, radius } from "@/theme/tokens";
import type { ProjectsResponse, ReleaseProjectSummary } from "@/types/api";

const PATH = "/api/projects";

const TYPES = ["single", "ep", "album"] as const;

function Input({
  label, value, onChangeText, placeholder, multiline,
}: {
  label: string;
  value: string;
  onChangeText: (s: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption">{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        multiline={multiline}
        style={[styles.input, multiline && styles.inputTall]}
      />
    </View>
  );
}

function NewReleaseForm({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({
    name: "", artistName: "", releaseType: "single", genre: "",
    description: "", targetAudience: "", platforms: "", objectives: "", tone: "",
  });
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const create = useApiMutation<{ id: string }>({
    invalidates: [PATH],
    onSuccess: (d) => {
      onClose();
      router.push(`/releases/${d.id}` as Href);
    },
  });

  return (
    <Card>
      <View style={{ gap: 12 }}>
        <Input label="Release name *" value={f.name} onChangeText={set("name")} />
        <Input label="Artist name" value={f.artistName} onChangeText={set("artistName")} />

        <View style={{ gap: 6 }}>
          <Text variant="caption">Release type</Text>
          <View style={styles.types}>
            {TYPES.map((t) => (
              <Button
                key={t}
                title={t === "ep" ? "EP" : t[0].toUpperCase() + t.slice(1)}
                variant={f.releaseType === t ? "primary" : "ghost"}
                onPress={() => set("releaseType")(t)}
              />
            ))}
          </View>
        </View>

        <Input label="Genre" value={f.genre} onChangeText={set("genre")} />
        <Input label="About this release" value={f.description} onChangeText={set("description")} multiline />
        <Input label="Target audience" value={f.targetAudience} onChangeText={set("targetAudience")} multiline />
        <Input
          label="Main platforms"
          value={f.platforms}
          onChangeText={set("platforms")}
          placeholder="TikTok, Instagram, YouTube"
        />
        <Input label="Marketing objectives" value={f.objectives} onChangeText={set("objectives")} multiline />
        <Input label="Campaign tone / direction" value={f.tone} onChangeText={set("tone")} />

        <View style={styles.row}>
          <Button
            title="Create project"
            loading={create.isPending}
            disabled={!f.name.trim()}
            onPress={() =>
              create.mutate({
                path: PATH,
                method: "POST",
                body: {
                  name: f.name.trim(),
                  artistName: f.artistName.trim(),
                  releaseType: f.releaseType,
                  genre: f.genre.trim(),
                  description: f.description,
                  targetAudience: f.targetAudience,
                  objectives: f.objectives,
                  tone: f.tone,
                  platforms: f.platforms.split(",").map((s) => s.trim()).filter(Boolean),
                },
              })
            }
          />
          <Button title="Cancel" variant="ghost" onPress={onClose} />
        </View>
      </View>
    </Card>
  );
}

function ProjectCard({ p }: { p: ReleaseProjectSummary }) {
  const pct = p.taskCount ? Math.round((p.completedCount / p.taskCount) * 100) : 0;
  return (
    <Card onPress={() => router.push(`/releases/${p.id}` as Href)} accessibilityLabel={`Open ${p.name}`}>
      <View style={styles.between}>
        <Text variant="heading" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{p.name}</Text>
        <Chip
          label={p.campaignStatus === "ready" ? "Campaign ready" : "No campaign"}
          tone={p.campaignStatus === "ready" ? "success" : "muted"}
        />
      </View>
      <Text variant="caption" style={{ marginTop: 4 }}>
        {(p.artistName || "—") + " · " + p.releaseType}
        {p.releaseDate ? ` · ${new Date(p.releaseDate).toLocaleDateString()}` : ""}
      </Text>
      {p.taskCount > 0 ? (
        <View style={{ marginTop: 12, gap: 6 }}>
          <ProgressBar pct={pct} />
          <Text variant="caption">{p.completedCount} of {p.taskCount} activities done</Text>
        </View>
      ) : null}
    </Card>
  );
}

export default function ReleasesScreen() {
  const [adding, setAdding] = useState(false);
  const query = useApiQuery<ProjectsResponse>(PATH);

  return (
    <Screen onRefresh={query.refetch} bottomOffset={96}>
      <Stack.Screen options={{ title: "Releases" }} />
      <QueryView query={query}>
        {(d) =>
          !d.eligible ? (
            <EmptyState
              icon="music"
              title="Release Projects is a Pro feature"
              body="Plan a whole release — a 60-day campaign built around your record, your genre and your audience, with every activity written out and tracked."
              action={<Button title="See plans" onPress={() => router.push("/pricing")} />}
            />
          ) : (
            <View style={{ gap: 16 }}>
              <PageHeader
                title="Release Projects"
                subtitle="Plan a release end to end: a 60-day campaign, written for this record."
              />
              {adding ? (
                <NewReleaseForm onClose={() => setAdding(false)} />
              ) : (
                <Button title="Create new project" onPress={() => setAdding(true)} />
              )}
              {d.projects.length === 0 && !adding ? (
                <EmptyState
                  icon="music"
                  title="No releases yet"
                  body="Create your first release project and generate its campaign."
                />
              ) : (
                d.projects.map((p) => <ProjectCard key={p.id} p={p} />)
              )}
            </View>
          )
        }
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: colors.surface2,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.sm,
    color: colors.foreground,
    fontFamily: fonts.regular,
    fontSize: 14.4,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inputTall: { minHeight: 72, textAlignVertical: "top" },
  types: { flexDirection: "row", gap: 8 },
  row: { flexDirection: "row", gap: 10, marginTop: 4 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
});
