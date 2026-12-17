// Support — the web's /support page: raise a request, then see the ones you
// have already sent with their reference and status.
// Submit: POST /api/support { category, subject, message }
// List:   GET  /api/support -> { tickets }
//
// Not under /api/mobile/*: the web route already accepts the app's Bearer
// token, so both surfaces write the same rows and the team works one inbox.

import { useState } from "react";
import { View } from "react-native";
import { Stack } from "expo-router";

import { api } from "@/api/client";
import { ApiError, errorMessage } from "@/api/errors";
import { useAuth } from "@/auth/AuthProvider";
import { Button, Card, Chip, Field, PageHeader, Pill, Screen, Text } from "@/components/ui";
import { useApiQuery, useInvalidate } from "@/hooks/useApi";
import { colors } from "@/theme/tokens";

// Mirrors CATEGORIES in the web repo's src/lib/support.ts, which is where the
// server validates them. Re-copy when that list changes.
//
// `label` is the web's label shortened where a pill has less room than a
// <select> option; `hint` is the web's verbatim, shown under the row for
// whichever pill is selected, so the choice is as explained as it is on the web.
const CATEGORIES = [
  {
    value: "account",
    label: "Account & login",
    hint: "Signing in, your email address, two-factor, deleting your account.",
  },
  {
    value: "billing",
    label: "Billing",
    hint: "Payments, invoices, upgrading, cancelling, discount codes.",
  },
  {
    value: "courses",
    label: "Courses",
    hint: "Tracks, lessons, quizzes, assignments, certificates.",
  },
  {
    value: "studio",
    label: "Studio & projects",
    hint: "Studio tools, project boards, releases, fans, link in bio.",
  },
  {
    value: "bug",
    label: "Something is broken",
    hint: "A page that errors, data that looks wrong, something that will not load.",
  },
  {
    value: "feature",
    label: "Feature request",
    hint: "Something you want Riff to do that it does not do yet.",
  },
  { value: "other", label: "Something else", hint: "Anything that does not fit above." },
] as const;

const STATUS_LABELS: Record<string, string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
};

const SUBJECT_MIN = 3;
const SUBJECT_MAX = 140;
const MESSAGE_MIN = 20;
const MESSAGE_MAX = 4000;

type Ticket = {
  id: string;
  reference: string;
  category: string;
  subject: string;
  status: string;
  createdAt: string;
};

export default function Support() {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  const tickets = useApiQuery<{ tickets: Ticket[] }>("/api/support");

  const [category, setCategory] = useState<string>(CATEGORIES[0].value);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);

  const categoryHint = CATEGORIES.find((c) => c.value === category)?.hint;
  const email = user?.user.email ?? "";
  const displayName = user?.profile?.stageName ?? "";
  const ready = subject.trim().length >= SUBJECT_MIN && message.trim().length >= MESSAGE_MIN;

  async function submit() {
    // The disabled button is not enough on its own: a double tap can fire twice
    // before the first render with `sending` lands.
    if (sending || !ready) return;
    setSending(true);
    setError(null);
    try {
      const res = await api<{ reference: string }>("/api/support", {
        method: "POST",
        body: { category, subject: subject.trim(), message: message.trim() },
      });
      setReference(res.reference);
      setSubject("");
      setMessage("");
      setCategory(CATEGORIES[0].value);
      await invalidate("/api/support");
    } catch (e) {
      setError(
        e instanceof ApiError && (e.kind === "network" || e.kind === "timeout")
          ? "Could not reach the server. Check your connection and try again."
          : e instanceof ApiError
            ? e.message || "Could not send that. Please try again."
            : errorMessage(e),
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <Screen onRefresh={tickets.refetch}>
      <Stack.Screen options={{ title: "Support" }} />

      <PageHeader
        title="Support"
        subtitle="Stuck on something? Tell us what is going on and we will pick it up."
      />

      {reference ? (
        <Card style={{ gap: 8, marginBottom: 16 }}>
          <Text weight="semibold">Your request is in.</Text>
          <Text variant="small">
            The team has it and will reply to {email}. Your reference is {reference} — it is saved
            below with your other requests.
          </Text>
          <View style={{ alignSelf: "flex-start", paddingTop: 4 }}>
            <Button title="Raise another" variant="ghost" size="sm" onPress={() => setReference(null)} />
          </View>
        </Card>
      ) : (
        <Card style={{ gap: 14, marginBottom: 16 }}>
          {/* Shown, not asked for: the account already holds both. */}
          <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="label">Replying to</Text>
              <Text variant="small" numberOfLines={1}>
                {displayName ? `${displayName} · ` : ""}
                {email}
              </Text>
            </View>
            <Chip label="From your account" />
          </View>

          <View style={{ gap: 8 }}>
            <Text variant="label">What is this about?</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {CATEGORIES.map((c) => (
                <Pill
                  key={c.value}
                  label={c.label}
                  active={category === c.value}
                  onPress={() => setCategory(c.value)}
                />
              ))}
            </View>
            {categoryHint ? <Text variant="caption">{categoryHint}</Text> : null}
          </View>

          <Field
            label="Subject"
            value={subject}
            onChangeText={setSubject}
            maxLength={SUBJECT_MAX}
            editable={!sending}
            placeholder="One line on what is happening"
          />

          <Field
            label="Tell us what is going on"
            value={message}
            onChangeText={setMessage}
            maxLength={MESSAGE_MAX}
            editable={!sending}
            multiline
            numberOfLines={6}
            textAlignVertical="top"
            placeholder="What you were doing, what you expected, and what happened instead."
            hint={
              message.trim().length >= MESSAGE_MIN
                ? "Thanks — that is enough to work with."
                : `A little more detail, please (${MESSAGE_MIN - message.trim().length} characters to go).`
            }
            error={error}
          />

          <Button title="Send request" onPress={submit} loading={sending} disabled={!ready} />
          <Text variant="caption">We aim to reply within two working days.</Text>
        </Card>
      )}

      <Text variant="label" style={{ marginBottom: 8 }}>
        Your requests
      </Text>
      {tickets.data?.tickets.length ? (
        <View style={{ gap: 8 }}>
          {tickets.data.tickets.map((t) => (
            <Card key={t.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                <Text weight="semibold" numberOfLines={2} style={{ flex: 1 }}>
                  {t.subject}
                </Text>
                <Chip
                  label={STATUS_LABELS[t.status] ?? t.status}
                  tone={t.status === "resolved" ? "success" : t.status === "open" ? "brand" : "muted"}
                />
              </View>
              <Text variant="caption">
                {t.reference} · {new Date(t.createdAt).toLocaleDateString()}
              </Text>
            </Card>
          ))}
        </View>
      ) : (
        <Text variant="small" color={colors.muted}>
          {tickets.isLoading
            ? "Loading your requests…"
            : "You have not raised anything yet. Anything you send will appear here with its reference."}
        </Text>
      )}
    </Screen>
  );
}
