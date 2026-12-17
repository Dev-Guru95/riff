// The team feedback form, defined once and read by three places:
//   - src/app/feedback/FeedbackForm.tsx   renders it
//   - src/app/api/feedback/route.ts       validates the submission against it
//   - src/app/(admin)/admin/feedback/*    renders and exports the answers
// Adding or editing a question here is enough; nothing else needs to change.
//
// Questions are written from what Riff actually is — tracks + gated lessons,
// XP/levels/badges, the AI Coach, Roadmap and Social Audit, weekly missions,
// community, Studio tools, project boards, and the mobile app — so reviewers
// are asked about the product in front of them rather than a generic app.

export type QuestionType = "rating" | "choice" | "multi" | "long";

export type Question = {
  key: string;
  label: string;
  type: QuestionType;
  /** Shown under the label as a one-line prompt. */
  hint?: string;
  /** Choice / multi only. */
  options?: readonly string[];
  required?: boolean;
  /** Rating only: what 1 and 5 mean, so the scale is not guesswork. */
  scaleLow?: string;
  scaleHigh?: string;
};

export type Section = {
  title: string;
  blurb?: string;
  questions: Question[];
};

/**
 * PAGE BUDGET — the form prints to two pages, and that is a requirement.
 *
 * What it costs on paper is not what it costs on screen: an option list is
 * nearly all vertical space, so the four grids below are the expensive part,
 * not the four sections of prose. The current content is:
 *
 *   4 profile/choice questions over 8-option grids · 7 ratings · 6 text boxes
 *
 * There is roughly half a sheet of slack, so adding a rating or a text box is
 * safe; adding another 8-option grid is not. Either way, re-measure — the
 * compaction that buys the second page is print-only CSS in globals.css, not
 * something you can eyeball in the browser.
 *
 * To measure (needs no database):
 *   npx next build && npx next start -p 3133
 *   chrome --headless=new --no-pdf-header-footer \
 *     --print-to-pdf=out.pdf http://localhost:3133/feedback
 * then count the pages. Checked at both Letter and A4.
 */

/** The parts of Riff a reviewer can be asked to judge. Reused by 3 questions.
 *  Grouped rather than itemised to hold the option grids to four rows. */
export const AREAS = [
  "Courses, tracks & lessons",
  "XP, levels, streaks & badges",
  "AI Coach & Career Roadmap",
  "Social Media Audit",
  "Weekly Missions",
  "Community, forums & leaderboard",
  "Studio tools & project boards",
  "Admin dashboard",
] as const;

export const RATING_SCALE = [1, 2, 3, 4, 5] as const;

export const SECTIONS: Section[] = [
  {
    title: "About your review",
    blurb: "Two quick questions so we know whose eyes this is through.",
    questions: [
      {
        key: "role",
        label: "What is your role on the team?",
        type: "choice",
        options: [
          "Developer",
          "Designer",
          "Product / marketing",
          "Music industry or artist",
          "QA / tester",
          "Other",
        ],
      },
      {
        key: "surface",
        label: "Where did you try Riff?",
        type: "choice",
        options: [
          "Web on desktop",
          "Web on a phone browser",
          "Android app",
          "iOS app",
          "More than one of these",
        ],
      },
      {
        key: "areas",
        label: "Which parts did you actually use?",
        hint: "Tick everything you opened — it tells us how much weight your ratings carry.",
        type: "multi",
        options: AREAS,
      },
    ],
  },
  {
    title: "Ratings",
    blurb: "1 = poor, 5 = excellent. Skip any you did not see.",
    questions: [
      {
        key: "r_overall",
        label: "Overall impression of Riff",
        type: "rating",
        required: true,
        scaleLow: "Poor",
        scaleHigh: "Excellent",
      },
      { key: "r_design", label: "Design and visual polish", type: "rating" },
      { key: "r_usability", label: "Ease of use and navigation", type: "rating" },
      { key: "r_features", label: "Features and functionality", type: "rating" },
      { key: "r_content", label: "Quality of the course and lesson content", type: "rating" },
      { key: "r_ai", label: "Usefulness of the AI features (Coach, Roadmap, Audit)", type: "rating" },
      { key: "r_gamification", label: "Motivation from XP, streaks and badges", type: "rating" },
    ],
  },
  {
    title: "Your read on the product",
    questions: [
      {
        key: "most_valuable",
        label: "Which part delivers the most value right now?",
        type: "choice",
        options: AREAS,
      },
      {
        key: "weakest",
        label: "Which part needs the most work?",
        type: "choice",
        options: AREAS,
      },
      {
        key: "clarity",
        label: "Is it clear what Riff teaches and who it is for?",
        type: "choice",
        options: ["Very clear", "Mostly clear", "Somewhat unclear", "Not clear at all"],
      },
      {
        key: "ready",
        label: "Is Riff ready to put in front of real artists?",
        type: "choice",
        options: [
          "Yes — ship it",
          "Yes — after small fixes",
          "Not yet — needs more work",
          "No — there are major gaps",
        ],
      },
      {
        key: "recommend",
        label: "Would you recommend Riff to an independent artist?",
        type: "choice",
        options: ["Definitely", "Probably", "Not sure", "Probably not"],
      },
    ],
  },
  {
    title: "In your own words",
    blurb: "A couple of sentences each is plenty — specifics beat length.",
    questions: [
      {
        key: "works_well",
        label: "What works well?",
        hint: "What should we protect and build on?",
        type: "long",
      },
      {
        key: "improve",
        label: "What needs improvement?",
        hint: "Anything confusing, slow, ugly, or half-finished.",
        type: "long",
      },
      {
        key: "missing",
        label: "Missing features or suggestions",
        hint: "What did you expect to find and could not?",
        type: "long",
      },
      {
        key: "bugs",
        label: "Bugs or issues you ran into",
        hint: "What you did, what happened, and on which page or screen.",
        type: "long",
      },
      {
        key: "recommendations",
        label: "Overall recommendations",
        hint: "If you had the next two weeks, what would you change first?",
        type: "long",
      },
      // Lives here rather than in a section of its own: a heading over one
      // optional box cost a third printed sheet and bought nothing.
      {
        key: "comments",
        label: "Anything else?",
        hint: "Optional — whatever did not fit above.",
        type: "long",
      },
    ],
  },
];

export const QUESTIONS: Question[] = SECTIONS.flatMap((s) => s.questions);

export function findQuestion(key: string): Question | undefined {
  return QUESTIONS.find((q) => q.key === key);
}

/** One submitted answer. `string[]` only for `multi`, `number` only for `rating`. */
export type Answer = string | number | string[];
export type Answers = Record<string, Answer>;

/** Flatten an answer to one cell of text — used by the admin table and the CSV. */
export function answerToText(value: Answer | undefined): string {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) return value.join("; ");
  return String(value);
}

/** Average of every rating answered, or null when none were. Shown in /admin. */
export function averageRating(answers: Answers): number | null {
  const scores = QUESTIONS.filter((q) => q.type === "rating")
    .map((q) => answers[q.key])
    .filter((v): v is number => typeof v === "number" && v >= 1 && v <= 5);
  if (scores.length === 0) return null;
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

export const LONG_ANSWER_MAX = 2000;
