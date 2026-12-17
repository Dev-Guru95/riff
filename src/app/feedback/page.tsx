import { PublicNav } from "@/components/PublicNav";
import { FeedbackForm } from "./FeedbackForm";

export const metadata = {
  title: "Team feedback — Riff",
  description: "Review Riff and tell us what works, what doesn't, and what's missing.",
};

/**
 * Public, unauthenticated. The URL is meant to be pasted to the team, some of
 * whom have no Riff account, so nothing here is gated. Submissions land at
 * /admin/feedback. "Save as PDF" is the browser's own print dialog — the print
 * rules in globals.css drop the nav and the buttons.
 */
export default function FeedbackPage() {
  return (
    <>
      <div className="print-hide">
        <PublicNav />
      </div>
      <main className="max-w-2xl mx-auto px-4 py-10">
        <FeedbackForm />
      </main>
    </>
  );
}
