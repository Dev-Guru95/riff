// Shared helpers for Release Projects: Pro gating, ownership, and the
// JSON-array columns.

import { prisma } from "./prisma";
import { getPlan } from "./entitlements";
import type { ProjectBrief } from "./release-campaign";

export const RELEASE_TYPES = ["single", "ep", "album"] as const;
export type ReleaseType = (typeof RELEASE_TYPES)[number];

/** Release Projects are a Pro feature. Enforced in every route, not in the UI. */
export async function canUseProjects(userId: string): Promise<boolean> {
  return (await getPlan(userId)) !== "free";
}

/** Parse one of the JSON-array columns, tolerating anything malformed. */
export function jsonList(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

type ProjectRow = {
  name: string;
  artistName: string;
  releaseType: string;
  genre: string;
  releaseDate: Date | null;
  trackTitles: string;
  description: string;
  targetAudience: string;
  platforms: string;
  objectives: string;
  tone: string;
  streamingLinks: string;
  extraNotes: string;
};

/** Turn a stored row into the brief the generator takes. */
export function toBrief(p: ProjectRow): ProjectBrief {
  return {
    name: p.name,
    artistName: p.artistName,
    releaseType: p.releaseType,
    genre: p.genre,
    releaseDate: p.releaseDate,
    trackTitles: jsonList(p.trackTitles),
    description: p.description,
    targetAudience: p.targetAudience,
    platforms: jsonList(p.platforms),
    objectives: p.objectives,
    tone: p.tone,
    streamingLinks: jsonList(p.streamingLinks),
    extraNotes: p.extraNotes,
  };
}

/**
 * Fetch a project the caller owns, or null.
 *
 * Ownership is part of the WHERE clause rather than a check afterwards, so
 * there is no path where another artist's project is read and then rejected.
 */
export async function ownedProject(id: string, userId: string) {
  return prisma.releaseProject.findFirst({ where: { id, userId } });
}
