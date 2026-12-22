// Affiliate — the web's /affiliate. Referral link, performance and earnings.
// Data: GET /api/affiliate; joining is POST /api/affiliate.
//
// Pro-only, and the server says so: this screen reads `eligible` from the
// response rather than deciding for itself, so the app and the web can never
// disagree about who may earn.

import { useCallback } from "react";
import { Share, StyleSheet, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { router, Stack } from "expo-router";

import {
  Button, Card, Chip, EmptyState, PageHeader, QueryView, Screen, Section,
  StatCard, Text, useToast,
} from "@/components/ui";
import { useApiMutation, useApiQuery } from "@/hooks/useApi";
import { formatMoney } from "@/lib/money";
import { colors } from "@/theme/tokens";
import type {
  AffiliateCommissionDTO, AffiliatePayoutDTO, AffiliateResponse,
} from "@/types/api";

const PATH = "/api/affiliate";

const TONE: Record<string, "success" | "warning" | "danger" | "muted" | "brand"> = {
  paid: "success", approved: "brand", pending: "warning", rejected: "danger", reversed: "danger",
};

function Money({ cents, currency }: { cents: number; currency: string }) {
  return <Text variant="body">{formatMoney(cents, currency)}</Text>;
}

/** A free member sees the offer, not a locked door. */
function NotEligible({ commission, discount }: { commission: number; discount: number }) {
  return (
    <EmptyState
      icon="dollar"
      title="The affiliate programme is for Pro members"
      body={`Pro members earn ${commission}% on every subscription they refer, and the artist they refer gets ${discount}% off.`}
      action={<Button title="See plans" onPress={() => router.push("/pricing")} />}
    />
  );
}

function JoinCard({ onJoin, busy }: { onJoin: () => void; busy: boolean }) {
  return (
    <Card>
      <Text variant="heading">Join the affiliate programme</Text>
      <Text variant="small" style={{ marginTop: 6, marginBottom: 14 }}>
        You get a unique link. Anyone who signs up through it gets a discount, and you earn on what
        they pay.
      </Text>
      <Button title="Get my referral link" onPress={onJoin} loading={busy} />
    </Card>
  );
}

export default function AffiliateScreen() {
  const toast = useToast();
  const query = useApiQuery<AffiliateResponse>(PATH);
  const join = useApiMutation({ invalidates: [PATH], success: "You're in — here's your link." });

  const copy = useCallback(
    async (link: string) => {
      await Clipboard.setStringAsync(link);
      toast("Referral link copied");
    },
    [toast],
  );

  return (
    <Screen onRefresh={query.refetch}>
      <Stack.Screen options={{ title: "Affiliate" }} />
      <QueryView query={query}>
        {(d) => (
          <View style={{ gap: 20 }}>
            <PageHeader
              title="Affiliate"
              subtitle={`Earn ${d.commissionPercent}% on every subscription you refer. They get ${d.referralDiscountPercent}% off.`}
            />

            {!d.eligible && !d.joined ? (
              <NotEligible commission={d.commissionPercent} discount={d.referralDiscountPercent} />
            ) : !d.joined ? (
              <JoinCard
                busy={join.isPending}
                onJoin={() => join.mutate({ path: PATH, method: "POST", body: {} })}
              />
            ) : (
              <>
                {d.status === "suspended" ? (
                  <Card style={styles.warn}>
                    <Text variant="small">
                      Your affiliate account is suspended, so new referrals will not earn.
                      Commissions you have already earned are unaffected.
                    </Text>
                  </Card>
                ) : null}

                {d.link ? (
                  <Card>
                    <Text variant="label">Your referral link</Text>
                    <Text variant="small" style={styles.link} numberOfLines={2}>{d.link}</Text>
                    <View style={styles.row}>
                      <Button title="Copy link" onPress={() => copy(d.link!)} />
                      <Button
                        title="Share"
                        variant="ghost"
                        onPress={() => Share.share({ message: d.link! })}
                      />
                    </View>
                  </Card>
                ) : null}

                {d.stats ? (
                  <>
                    <Section title="Performance">
                      <View style={styles.grid}>
                        <View style={styles.tile}>
                          <StatCard value={d.stats.clicks} label="Unique clicks" />
                        </View>
                        <View style={styles.tile}>
                          <StatCard value={d.stats.registrations} label="Registrations" />
                        </View>
                        <View style={styles.tile}>
                          <StatCard value={d.stats.payingReferrals} label="Paying referrals" />
                        </View>
                        <View style={styles.tile}>
                          <StatCard
                            value={`${Math.round(d.stats.conversionRate * 100)}%`}
                            label="Conversion"
                          />
                        </View>
                      </View>
                    </Section>

                    <Section title="Earnings">
                      <View style={styles.grid}>
                        <View style={styles.tile}>
                          <StatCard
                            value={formatMoney(d.stats.totalEarnedCents, d.stats.currency)}
                            label="Total earned"
                          />
                        </View>
                        <View style={styles.tile}>
                          <StatCard
                            value={formatMoney(d.stats.pendingCents, d.stats.currency)}
                            label="Pending"
                          />
                        </View>
                        <View style={styles.tile}>
                          <StatCard
                            value={formatMoney(d.stats.approvedCents, d.stats.currency)}
                            label="Approved"
                          />
                        </View>
                        <View style={styles.tile}>
                          <StatCard
                            value={formatMoney(d.stats.paidCents, d.stats.currency)}
                            label="Paid"
                          />
                        </View>
                      </View>
                    </Section>
                  </>
                ) : null}

                <Section title="Commission history">
                  {d.commissions.length === 0 ? (
                    <Text variant="small">
                      Nothing yet. Commissions appear once a referral pays.
                    </Text>
                  ) : (
                    d.commissions.map((c: AffiliateCommissionDTO) => (
                      <Card key={c.id}>
                        <View style={styles.between}>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Money cents={c.amountCents} currency={c.currency} />
                            <Text variant="caption" style={{ marginTop: 2 }}>
                              {new Date(c.createdAt).toLocaleDateString()}
                            </Text>
                            {c.note ? (
                              <Text variant="caption" style={{ marginTop: 2 }}>{c.note}</Text>
                            ) : null}
                          </View>
                          <Chip label={c.status} tone={TONE[c.status] ?? "muted"} />
                        </View>
                      </Card>
                    ))
                  )}
                </Section>

                <Section title="Payouts">
                  {d.payouts.length === 0 ? (
                    <Text variant="small">
                      No payouts yet. Approved commissions are batched into a payout by the team.
                    </Text>
                  ) : (
                    d.payouts.map((p: AffiliatePayoutDTO) => (
                      <Card key={p.id}>
                        <View style={styles.between}>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Money cents={p.amountCents} currency={p.currency} />
                            <Text variant="caption" style={{ marginTop: 2 }}>
                              {p.paidAt
                                ? `Paid ${new Date(p.paidAt).toLocaleDateString()}`
                                : `Raised ${new Date(p.createdAt).toLocaleDateString()}`}
                            </Text>
                          </View>
                          <Chip label={p.status} tone={TONE[p.status] ?? "muted"} />
                        </View>
                      </Card>
                    ))
                  )}
                </Section>
              </>
            )}
          </View>
        )}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  // Two per row: four flex:1 cards collapse to ~75dp on a 360dp screen and
  // break their labels mid-word ("Regist/rations"). Matches the home grid.
  tile: { width: "47%", flexGrow: 1, maxWidth: "48.5%" },
  row: { flexDirection: "row", gap: 10, marginTop: 12 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  link: { marginTop: 6, marginBottom: 2, color: colors.foreground },
  warn: { borderColor: colors.warning },
});
