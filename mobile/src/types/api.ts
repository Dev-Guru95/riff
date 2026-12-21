// COPIED VERBATIM from the web repo's src/lib/mobile/types.ts — the server's response
// contract. Re-copy when that file changes; don't edit here.

// Response types for the read-only native-client endpoints under /api/mobile/*.
//
// Plain TypeScript with NO imports, so the Expo app can copy this file verbatim.
// Every Date is serialized by JSON as an ISO-8601 string (`ISODate`). JSON-string
// database columns (genres, goals, options, sourceUrls, plans…) are already
// parsed into arrays/objects here.
//
// Errors from every endpoint have the shape `ApiError` with an HTTP status:
// 401 (no/invalid session), 403 (forbidden / locked), 404 (not found), 500.

export type ISODate = string;

export type ApiError = { error: string; [extra: string]: unknown };

// ───────────────────────── shared ─────────────────────────

export type PlanKey = "free" | "pro" | "premium";
export type CommunityStatus = "member" | "pending" | "none";
export type LessonStatus = "locked" | "available" | "in_progress" | "completed";

/** Prefilled "Share to Skool" card. Copy `caption`, then open `url`. Never auto-posts. */
export type SharePayload = { headline: string; emoji: string; caption: string; url: string };

/** Where finishing a track sends the learner (normally the next Skool track). */
export type TrackReturnLink = { url: string; label: string; isFallback: boolean };

/** resolveLevel(totalXp) plus the raw XP total. */
export type LevelInfo = {
  totalXp: number;
  levelIndex: number;
  /** 1-based level number as the web shows it ("Level 3"). */
  levelNumber: number;
  levelKey: string;
  levelName: string;
  nextLevelName: string | null;
  xpIntoLevel: number;
  xpForNextLevel: number;
  /** xpForNextLevel - xpIntoLevel (0 at max level). */
  xpToNextLevel: number;
  progressPct: number;
  isMax: boolean;
};

export type StreakInfo = { currentLen: number; longestLen: number };

/**
 * Site-relative paths (e.g. "/badges/track.svg") are served by the web origin —
 * prefix them with the API base URL.
 */
export type SitePath = string;

export type ArtistProfileInfo = {
  stageName: string | null;
  genres: string[];
  careerStage: string;
  audienceSize: number;
  goals: string[];
  timezone: string;
};

export type ProgramProgress = {
  total: number;
  completed: number;
  complete: boolean;
  tracks: { slug: string; title: string; done: boolean }[];
};

export type CertificateInfo = {
  serial: string;
  title: string;
  programKey: string;
  issuedAt: ISODate;
};

export type ReviewResult = {
  score: number;
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
  nextActions: string[];
  confidence: number;
};

// ───────────────────────── GET /api/mobile/me ─────────────────────────

export type MeResponse = {
  user: {
    id: string;
    email: string;
    /** Re-read from the database, not the token. */
    role: "artist" | "admin" | "reviewer" | "moderator" | string;
    status: string;
    countryCode: string | null;
    createdAt: ISODate;
    mfaEnabled: boolean;
    /** admin | reviewer | moderator — shows the Admin entry in the nav. */
    isStaff: boolean;
  };
  skool: {
    member: boolean;
    requestedAt: ISODate | null;
    joinedAt: ISODate | null;
    handle: string | null;
    status: CommunityStatus;
  };
  profile: ArtistProfileInfo | null;
  /** subscription?.plan ?? "free" — what the nav footer and Settings show. */
  plan: string;
  subscription: { plan: string; status: string } | null;
};

// ───────────────────────── GET /api/mobile/profile ─────────────────────────

/**
 * The artist profile form plus the fixed choices it offers. Country names are
 * localised server-side, so the app never needs Intl region data.
 * Saved with PATCH /api/profile { stageName?, countryCode?, genres? }.
 */
export type ProfileOptionsResponse = {
  stageName: string;
  /** ISO 3166-1 alpha-2, or null when unset. */
  countryCode: string | null;
  /** Stored genre values; genres[0] is the one that ranks. */
  genres: string[];
  maxGenres: number;
  countries: { code: string; name: string }[];
  genreOptions: { value: string; label: string }[];
};

// ───────────────────────── GET /api/mobile/dashboard ─────────────────────────

export type Goal = {
  key: string;
  label: string;
  icon: string;
  progress: number;
  target: number;
  pct: number;
  done: boolean;
};

export type Milestone = {
  key: string;
  title: string;
  icon: string;
  achieved: boolean;
  progress: number;
  target: number;
};

export type BadgeWallItem = {
  key: string;
  name: string;
  description: string;
  icon: string;
  tier: string;
  orderIndex: number;
  earned: boolean;
  earnedAt: ISODate | null;
  /** Placeholder art path (badgeAsset(key)). */
  image: SitePath;
};

export type UserRanks = {
  globalRank: number;
  countryRank: number | null;
  genreRank: number | null;
  composite: number;
  /** False when no country is set, so a null countryRank means "unset", not "unplaced". */
  hasCountry?: boolean;
  /** False when no genre is set, so a null genreRank means "unset", not "unplaced". */
  hasGenre?: boolean;
};

export type DashboardResponse = {
  stageName: string | null;
  /**
   * The artist's current plan, so Home can show the same always-visible plan
   * marker the web dashboard shows. Optional on purpose: an app build running
   * against an older server simply renders no marker rather than guessing
   * "free" and telling a paying artist to upgrade.
   */
  plan?: PlanKey;
  level: LevelInfo;
  streak: StreakInfo;
  badgesEarned: number;
  ranks: UserRanks | null;
  /** First enrollment (oldest), drives "Your next move". */
  enrollment: { courseId: string; courseSlug: string; courseTitle: string } | null;
  nextLesson: { id: string; title: string; courseTitle: string } | null;
  courseProgress: number;
  /** enrollment exists but no lesson left → "Course complete!" state. */
  courseComplete: boolean;
  dailyGoal: Goal;
  weeklyGoals: Goal[];
  milestones: Milestone[];
  /** Every badge in wall order (orderIndex, key) with an `earned` flag. */
  badges: BadgeWallItem[];
  program: ProgramProgress;
  certificate: CertificateInfo | null;
  shares: {
    level: SharePayload;
    /** Only when the artist has a global rank. */
    leaderboard: SharePayload | null;
  };
};

// ───────────────────────── GET /api/mobile/courses ─────────────────────────

export type CourseCard = {
  id: string;
  slug: string;
  title: string;
  description: string;
  level: string;
  orderIndex: number;
  moduleCount: number;
  lessonCount: number;
  enrollment: { progressPct: number; startedAt: ISODate; completedAt: ISODate | null } | null;
  /**
   * The recommended track order (getCourseProgression). Advisory, never a lock:
   * Skool deep-links into any track's quiz, so the card says "Start here" or
   * "Recommended after X" and still lets you in.
   */
  progression?: {
    /** Position in the published order, starting at 1. */
    position: number;
    /** This track's quiz has been passed. */
    completed: boolean;
    /** Every earlier track is done, so this one is next. */
    unlocked: boolean;
    /** Title of the earliest unfinished earlier track, when out of order. */
    blockedBy: string | null;
  };
};

export type CoursesResponse = { courses: CourseCard[] };

// ───────────────────────── GET /api/mobile/courses/[slug] ─────────────────────────

export type CourseTreeLesson = {
  id: string;
  title: string;
  estMinutes: number;
  xpReward: number;
  hasQuiz: boolean;
  hasAssignment: boolean;
  status: LessonStatus;
};

export type CourseTreeModule = { id: string; title: string; lessons: CourseTreeLesson[] };

export type TrackBadgeInfo = {
  key: string;
  name: string;
  description: string;
  icon: string;
  tier: string;
  image: SitePath;
};

export type CourseDetailResponse = {
  course: {
    id: string;
    slug: string;
    title: string;
    description: string;
    level: string;
    progressPct: number;
    lessonCount: number;
    completedCount: number;
  };
  modules: CourseTreeModule[];
  /** progressPct === 100 → show the "Track complete" card. */
  completed: boolean;
  badge: TrackBadgeInfo;
  /** Badge share — only when completed. */
  share: SharePayload | null;
  returnLink: TrackReturnLink;
  /** Lesson /courses/<slug>/quiz resolves to (first quiz-bearing lesson), or null. */
  quizLessonId: string | null;
  /** Lessons /courses/<slug>/step/<n> resolve to: stepLessonIds[n-1]. */
  stepLessonIds: string[];
};

/** GET /api/mobile/courses/[slug]/quiz and /step/[n] — deep-link resolution. */
export type TrackLinkResolveResponse = {
  lessonId: string | null;
  /** Web path the page would redirect to: "/learn/<id>" or "/courses/<slug>". */
  redirectTo: string;
};

// ───────────────────────── GET /api/mobile/lessons/[id] ─────────────────────────

export type LessonQuizQuestion = {
  id: string;
  /** single | multi | truefalse */
  type: string;
  prompt: string;
  options: { id: string; text: string }[];
};

export type LatestSubmission = {
  id: string;
  textContent: string;
  externalLink: string | null;
  artifactUrls: string[];
  status: string;
  aiScore: number | null;
  submittedAt: ISODate;
  review: {
    score: number;
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
    nextActions: string[];
  } | null;
};

export type LessonResponse = {
  lesson: {
    id: string;
    title: string;
    /** Markdown. Empty for Skool-taught tracks → skip the reading step. */
    content: string;
    xpReward: number;
    estMinutes: number;
    courseSlug: string;
    courseTitle: string;
    alreadyCompleted: boolean;
  };
  /** Correct answers are NOT included — POST /api/quizzes/[id]/attempts grades. */
  quiz: { id: string; passThreshold: number; questions: LessonQuizQuestion[] } | null;
  assignment: { id: string; title: string; instructions: string; acceptedTypes: string[] } | null;
  prevLessonId: string | null;
  nextLessonId: string | null;
  /** Set only on the last lesson of a track. */
  returnLink: TrackReturnLink | null;
  /** Same as GET /api/assignments/[id]/submissions; null when no assignment/none yet. */
  latestSubmission: LatestSubmission | null;
};

/** 403 body when a lesson is locked. */
export type LessonLockedError = { error: string; locked: true; courseSlug: string };

// ───────────────────────── GET /api/mobile/certificates ─────────────────────────

export type CertificatesResponse = {
  programTitle: string;
  certificate: CertificateInfo | null;
  /** stageName ?? "you" — the name printed on the certificate. */
  recipient: string;
  stageName: string | null;
  program: ProgramProgress;
  share: SharePayload | null;
};

// ───────────────────────── GET /api/mobile/roadmaps ─────────────────────────

export type RoadmapHorizon = "30d" | "90d" | "6m" | "12m";
export type RoadmapPlan = {
  summary: string;
  /** `why` is one sentence on what the stage buys the artist; may be absent on older plans. */
  milestones: { title: string; why?: string; tasks: string[] }[];
};

export type RoadmapsResponse = {
  /** Current plan per horizon; a missing key means "not generated yet". */
  plans: Partial<Record<RoadmapHorizon, RoadmapPlan>>;
};

// ───────────────────────── GET /api/mobile/leaderboard ─────────────────────────

export type LeaderboardRow = {
  userId: string;
  rank: number;
  stageName: string;
  countryCode: string | null;
  genres: string[];
  totalXp: number;
  avgQuiz: number;
  avgAssignment: number;
  streak: number;
  composite: number;
  isMe: boolean;
};

export type LeaderboardResponse = {
  page: number;
  pageSize: number;
  hasNext: boolean;
  total: number;
  rows: LeaderboardRow[];
  me: LeaderboardRow | null;
  /** "Share #N" — only when the artist is ranked. */
  share: SharePayload | null;
  /**
   * The artist has no stage name, so the board is showing their email prefix.
   * That is why an early board looked full of test accounts.
   */
  needsStageName?: boolean;
};

// ───────────────────────── GET /api/mobile/missions ─────────────────────────

export type MissionItem = {
  id: string;
  title: string;
  description: string;
  category: string;
  xpReward: number;
  /** "available" when the artist has no UserMission row yet. */
  status: string;
  /** The link or note submitted to complete it; null until completed. */
  proof?: string | null;
};

export type MissionsResponse = {
  missions: MissionItem[];
  completed: number;
  total: number;
  /**
   * False on Free. Missions are a Pro feature, so the list is shown but cannot
   * be completed — POST /api/missions/:id/complete answers 403 for Free.
   */
  weeklyMissions?: boolean;
};

// ───────────────────────── Studio ─────────────────────────

export type StudioBuilder = {
  kind: string;
  name: string;
  icon: string;
  track: number;
  tagline: string;
  placeholder: string;
  instructions: string;
  rubric: { criterion: string; weight: number }[];
};

export type StudioDraft = {
  id: string;
  kind: string;
  title: string;
  content: string;
  score: number | null;
  feedback: ReviewResult | null;
  scoredAt: ISODate | null;
  updatedAt: ISODate;
};

export type StudioGoal = {
  id: string;
  title: string;
  detail: string;
  targetDate: ISODate | null;
  progress: number;
  milestones: { text: string; done: boolean }[];
  status: string;
};

/** GET /api/mobile/studio — the AI builders (from src/lib/studio BUILDERS). */
export type StudioHubResponse = { builders: StudioBuilder[] };

/** GET /api/mobile/studio/[kind] */
export type StudioBuilderResponse = { builder: StudioBuilder; drafts: StudioDraft[] };

/** GET /api/mobile/studio/dashboard. Money is in cents. */
export type StudioDashboardResponse = {
  level: LevelInfo;
  streak: StreakInfo;
  badgeCount: number;
  finance: { income: number; expense: number; net: number };
  fanCount: number;
  boardCount: number;
  openTasks: number;
  gigCount: number;
  /** Active goals, first 5 (as the page shows). */
  activeGoals: StudioGoal[];
  activeGoalCount: number;
};

// ───────────────────────── GET /api/mobile/community ─────────────────────────

export type CommunityResponse = {
  status: CommunityStatus;
  skoolUrl: string;
  /** Members are sent straight to Skool (the web page redirects there). */
  redirectTo: string | null;
  alreadyRequested: boolean;
  skoolHandle: string | null;
};

// ───────────────────────── GET /api/mobile/coach ─────────────────────────

export type CoachMessageItem = {
  id: string;
  role: "user" | "assistant" | "system" | string;
  content: string;
  feedback: "up" | "down" | null | string;
  createdAt: ISODate;
};

export type CoachResponse =
  | {
      locked: true;
      status: Exclude<CommunityStatus, "member">;
      /** Membership requested, awaiting admin verification. */
      pending: boolean;
    }
  | {
      locked: false;
      status: "member";
      thread: { id: string; title: string; createdAt: ISODate };
      messages: CoachMessageItem[];
      stageName: string | null;
    };

// ───────────────────────── GET /api/mobile/audit ─────────────────────────

export type AuditResponse = {
  /** Platforms whose OAuth is configured server-side (else manual handle entry). */
  oauthProviders: string[];
  accounts: {
    id: string;
    platform: string;
    handle: string;
    connectVia: string;
    status: string;
    connectedAt: ISODate;
  }[];
  report: {
    marketingScore: number;
    brandingScore: number;
    growthScore: number;
    consistencyScore: number;
    deltas: Record<string, number>;
    recommendations: string[];
    createdAt: ISODate;
  } | null;
  runCount: number;
};

// ───────────────────────── GET /api/mobile/billing ─────────────────────────

/** One plan on one billing interval, priced by the server. */
export type PlanIntervalPrice = {
  /** The undiscounted price in minor units. */
  listCents: number;
  /** What a new subscriber pays today — the promotional price while an offer runs. */
  payCents: number;
  /** True when `payCents` is a promotional price. */
  promo: boolean;
  /** payCents expressed per month, so annual can be shown as "$x/mo". */
  perMonthCents: number;
  /** What annual saves against twelve monthly charges, in minor units. */
  annualSavingCents: number;
};

export type PlanInfo = {
  key: PlanKey;
  name: string;
  /** List price in whole currency units, as the Plans page prints it. */
  priceMonthly: number;
  /** The same price in minor units — what the checkout summary does maths on. */
  priceCents: number;
  features: string[];
  /** Both billing intervals. Absent on the free plan. */
  prices?: { monthly: PlanIntervalPrice; annual: PlanIntervalPrice };
};

/** A running promotional campaign, or null. Display only — the app sells nothing. */
export type PromoInfo = {
  id: string;
  name: string;
  badge: string;
  percentOff: number;
  /** ISO instant the offer closes. */
  endsAt: ISODate;
};

/**
 * What a discount code does to a plan, priced by the server.
 *
 * Every number here comes from POST /api/billing/discount. The client never
 * computes a total: it shows these, and sends the code (not the amount) back.
 */
export type DiscountQuote = {
  code: string;
  description: string;
  /** percent | fixed */
  type: string;
  value: number;
  plan: PlanKey;
  planName: string;
  /** ISO 4217, lowercase — format with it, never hardcode a symbol. */
  currency: string;
  originalCents: number;
  discountCents: number;
  finalCents: number;
  /** finalCents === 0: POST /api/billing/redeem activates the plan, no payment. */
  free: boolean;
  /** Months a free activation lasts. 0 = no end date. */
  durationMonths: number;
};

/** Why a code was refused — `reason` on the 4xx body from discount/redeem. */
export type DiscountRefusal =
  | "invalid"
  | "inactive"
  | "expired"
  | "exhausted"
  | "already_used"
  | "not_applicable"
  | "not_a_discount"
  | "payment_required"
  | "has_paid_subscription";

/** POST /api/billing/redeem, 200. */
export type RedeemResponse = {
  activated: true;
  plan: PlanKey;
  entitlements: {
    coachMessagesPerDay: number;
    socialConnections: number;
    allCourses: boolean;
    weeklyMissions: boolean;
  };
  currentPeriodEnd: ISODate | null;
  revenueCatSynced: boolean;
  discount: DiscountQuote;
};

export type BillingResponse = {
  /** free, pro, premium — display order. */
  plans: PlanInfo[];
  /** Effective plan (only active/trialing subscriptions count). */
  currentPlan: PlanKey;
  billingConfigured: boolean;
  /** ISO 4217, lowercase. Every amount in this response is in this currency. */
  currency: string;
  /** Whether discount codes can be applied at all (there is a coupon table). */
  discountsEnabled: boolean;
  /** The running launch offer, or null. The app shows it; the website sells it. */
  promo: PromoInfo | null;
  entitlements: {
    plan: PlanKey;
    coachMessagesPerDay: number;
    socialConnections: number;
    allCourses: boolean;
    weeklyMissions?: boolean;
    roadmapHorizons?: readonly string[];
  };
  subscription: {
    plan: string;
    status: string;
    currentPeriodEnd: ISODate | null;
    /** True once auto-renew is off; access still runs to currentPeriodEnd. */
    cancelAtPeriodEnd?: boolean;
    /** Which store owns the subscription: stripe | app_store | play_store | promo. */
    provider?: string;
    /** RevenueCat entitlement ids this plan grants. */
    entitlementIds?: string[];
  } | null;
  /** Whether /api/billing/restore is worth offering (it always is when signed in). */
  canRestore?: boolean;
};

// ───────────────────────── Admin (staff only) ─────────────────────────

export type AdminOverviewResponse = {
  counts: {
    artists: number;
    courses: number;
    lessons: number;
    submissions: number;
    flaggedSubmissions: number;
    quizAttempts: number;
    completedEnrollments: number;
    totalEnrollments: number;
    pendingContent: number;
  };
  completionRate: number;
  activationRate: number;
  kpis: {
    days: number;
    activeUsers: number;
    lessonCompletions: number;
    quizPasses: number;
    assignmentSubmits: number;
    coachMessages: number;
    auditRuns: number;
    missionCompletions: number;
    signups: number;
  };
  funnel: { label: string; value: number; pct: number }[];
  signupSources: { source: string | null; count: number }[];
};

export type AdminUserRow = {
  id: string;
  email: string;
  /** stageName ?? email local-part */
  name: string;
  stageName: string | null;
  role: string;
  status: string;
  createdAt: ISODate;
  plan: string;
  subscriptionStatus: string | null;
  totalXp: number;
  tracksDone: number;
  badgeCount: number;
  streak: number;
  skoolMember: boolean;
  skoolRequestedAt: ISODate | null;
  skoolHandle: string | null;
};

export type AdminUsersResponse = {
  q: string | null;
  pendingOnly: boolean;
  page: number;
  pageSize: number;
  hasNext: boolean;
  users: AdminUserRow[];
  /** Community access requests awaiting verification (all pages). */
  pendingCount: number;
};

export type AdminCoursesResponse = {
  courses: {
    id: string;
    slug: string;
    title: string;
    level: string;
    version: number;
    orderIndex: number;
    isPublished: boolean;
    moduleCount: number;
    lessonCount: number;
  }[];
};

export type AdminQuizQuestion = {
  id: string;
  type: string;
  prompt: string;
  options: { id: string; text: string }[];
  /** Correct option ids — admin only. */
  correct: string[];
  explanation: string;
  orderIndex: number;
};

export type AdminLesson = {
  id: string;
  title: string;
  orderIndex: number;
  content: string;
  xpReward: number;
  estMinutes: number;
  quiz: { id: string; passThreshold: number; xpReward: number; questions: AdminQuizQuestion[] } | null;
  assignment: {
    id: string;
    title: string;
    instructions: string;
    acceptedTypes: string[];
    rubric: unknown[];
    xpReward: number;
    minPassingScore: number;
  } | null;
};

export type AdminCourseDetailResponse = {
  course: {
    id: string;
    slug: string;
    title: string;
    description: string;
    level: string;
    isPublished: boolean;
    orderIndex: number;
    version: number;
    returnUrl: string | null;
    returnLabel: string | null;
  };
  /** Shown when returnUrl is unset. */
  fallbackReturnUrl: string;
  modules: { id: string; title: string; orderIndex: number; lessons: AdminLesson[] }[];
};

export type AdminContentSuggestion = {
  id: string;
  targetType: string;
  targetId: string | null;
  title: string;
  rationale: string;
  suggested: unknown;
  sourceUrls: string[];
  status: string;
  reviewedById: string | null;
  createdAt: ISODate;
};

export type AdminContentResponse = {
  pending: AdminContentSuggestion[];
  resolved: AdminContentSuggestion[];
};

export type AdminCouponsResponse = {
  coupons: {
    id: string;
    code: string;
    type: string;
    value: number;
    description: string;
    maxRedemptions: number;
    redeemed: number;
    active: boolean;
    expiresAt: ISODate | null;
    createdAt: ISODate;
    /** Paid plans the code applies to. Empty = all of them. */
    plans?: string[];
    /** Months of access a 100% code grants. 0 = no end date. */
    durationMonths?: number;
  }[];
};

export type AdminModerationResponse = {
  /** open (default) | dismissed | resolved | all */
  status: string;
  reports: {
    id: string;
    reporterId: string;
    targetType: string;
    targetId: string;
    reason: string;
    status: string;
    reviewedById: string | null;
    createdAt: ISODate;
    /** Post body / thread title / user email, or "(deleted)". */
    preview: string;
  }[];
};

export type AdminSubmissionsResponse = {
  /** flagged (default) | reviewed | all — any other value filters by that literal status. */
  status: string;
  submissions: {
    id: string;
    status: string;
    artifactType: string;
    textContent: string | null;
    externalLink: string | null;
    artifactUrls: string[];
    aiScore: number | null;
    confidence: number | null;
    humanReviewed: boolean;
    createdAt: ISODate;
    assignment: { title: string; minPassingScore: number };
    user: { email: string };
  }[];
};

export type AdminSecurityResponse = { email: string; mfaEnabled: boolean };

// ───────────────────── GET /api/mobile/admin/support ─────────────────────

export type AdminSupportTicket = {
  id: string;
  reference: string;
  /** Null once the artist deletes their account; name/email stay on the row. */
  userId: string | null;
  name: string;
  email: string;
  category: string;
  /** Already resolved to its label (categoryLabel), so the app ships no copy of the list. */
  categoryLabel: string;
  subject: string;
  message: string;
  /** open | in_progress | resolved */
  status: string;
  staffNotes: string;
  /** Triage context the artist never typed (platform, app version, plan), parsed and flattened. */
  context: string[];
  createdAt: ISODate;
};

export type AdminSupportResponse = {
  /** open (default) | in_progress | resolved | all */
  status: string;
  tickets: AdminSupportTicket[];
  counts: { open: number; inProgress: number; resolved: number; total: number };
};

// ───────────────────── GET /api/mobile/admin/feedback ────────────────────

export type AdminFeedbackResponse = {
  /** Mean of every rating answer across all responses, or null when none are rated. */
  overall: number | null;
  responses: {
    id: string;
    name: string;
    email: string;
    /** Mean of this response's rating answers, or null. */
    avg: number | null;
    createdAt: ISODate;
    /**
     * Answered questions in form order, already flattened to text (a rating
     * arrives as "4 / 5"), so the app ships no copy of the question list.
     */
    answers: { label: string; value: string }[];
  }[];
};

// ===== Affiliate programme (web: /affiliate, GET|POST /api/affiliate) =====
// The app calls the web endpoints directly rather than an /api/mobile mirror,
// the way the coach screen does: commission maths must have exactly one
// implementation, and a second copy is a second thing to get wrong.

export type AffiliateStatsDTO = {
  /** One per visitor per day — the server never stores a raw IP. */
  clicks: number;
  registrations: number;
  payingReferrals: number;
  conversionRate: number;
  pendingCents: number;
  approvedCents: number;
  paidCents: number;
  totalEarnedCents: number;
  currency: string;
};

export type AffiliateCommissionDTO = {
  id: string;
  amountCents: number;
  currency: string;
  status: "pending" | "approved" | "paid" | "rejected" | "reversed" | string;
  createdAt: ISODate;
  note: string;
};

export type AffiliatePayoutDTO = {
  id: string;
  amountCents: number;
  currency: string;
  status: string;
  createdAt: ISODate;
  paidAt: ISODate | null;
};

export type AffiliateResponse = {
  /** False for a free member: they see the offer, never an error. */
  eligible: boolean;
  joined: boolean;
  status: string | null;
  code: string | null;
  link: string | null;
  commissionPercent: number;
  referralDiscountPercent: number;
  stats: AffiliateStatsDTO | null;
  commissions: AffiliateCommissionDTO[];
  payouts: AffiliatePayoutDTO[];
};

// ===== Release Projects (web: /releases, /api/projects) =====

export type ReleaseProjectSummary = {
  id: string;
  name: string;
  artistName: string;
  releaseType: string;
  releaseDate: ISODate | null;
  artworkPath: string | null;
  campaignStatus: string;
  createdAt: ISODate;
  taskCount: number;
  completedCount: number;
};

export type ProjectsResponse = { eligible: boolean; projects: ReleaseProjectSummary[] };

export type CampaignTaskDTO = {
  id: string;
  day: number;
  phase: "awareness" | "pre_release" | "release_week" | "post_release" | string;
  title: string;
  body: string;
  contentType: string;
  caption: string;
  hashtags: string[];
  completed: boolean;
  custom: boolean;
  notes: string;
};

export type ProjectDetailResponse = {
  project: {
    id: string;
    name: string;
    artistName: string;
    releaseType: string;
    genre: string;
    releaseDate: ISODate | null;
    artworkPath: string | null;
    trackTitles: string[];
    platforms: string[];
    description: string;
    campaignStatus: string;
    notes: string;
  };
  tasks: CampaignTaskDTO[];
};
