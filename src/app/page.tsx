import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { RiffLockup, RiffMark } from "@/components/Logo";
import { Icon, type IconName } from "@/components/icons";

const FEATURES: { icon: IconName; title: string; body: string }[] = [
  { icon: "book", title: "Structured courses", body: "Modules → lessons → quizzes → assignments. Unlock as you grow." },
  { icon: "flame", title: "Gamified progress", body: "XP, badges, streaks, levels from Beginner Artist to Music Entrepreneur." },
  { icon: "sparkles", title: "AI assignment review", body: "Submit work, get a 0–100 score with strengths, gaps, and next actions." },
  { icon: "layers", title: "Social audits", body: "Connect your platforms and track marketing, branding & growth scores." },
  { icon: "route", title: "AI career roadmap", body: "Personalized 30/90-day & 6/12-month growth plans." },
  { icon: "trophy", title: "Leaderboards", body: "Compete globally, by country, and by genre. Top ranks earn rewards." },
];

export default async function Home() {
  const session = await getSession();
  if (session) redirect("/dashboard");

  return (
    <main className="flex-1">
      <nav className="border-b border-[var(--border)]">
        <div className="max-w-5xl mx-auto px-6 h-[72px] flex items-center justify-between">
          <RiffLockup height={24} tone="inverted" title="Riff" clear={{ r: 1 }} />
          <div className="flex gap-2">
            <Link href="/login" className="btn btn-ghost">Log in</Link>
            <Link href="/signup" className="btn btn-primary">Get started</Link>
          </div>
        </div>
      </nav>

      {/* The hero carries the brand's signature glow: the magenta→purple
          gradient bled out behind the headline rather than painted as a block,
          so the page still reads as Ink Black. */}
      <section className="relative max-w-3xl mx-auto px-4 pt-24 pb-16 text-center">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-24 h-96 opacity-25 blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse at 50% 0%, var(--brand-2) 0%, var(--brand) 45%, transparent 70%)",
          }}
        />
        <div className="relative">
          <div className="flex justify-center">
            <RiffMark height={72} tone="color" title="Riff" />
          </div>
          <div className="eyebrow mb-4">AI-powered artist education</div>
          {/* Exo 2 sets wider than the face it replaced, so the headline steps
              down one size on the narrowest screens to keep "behind the music."
              on a single line. */}
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-extrabold tracking-tight leading-[1.05]">
            Learn the <span className="text-gradient-brand">business</span> behind the music.
          </h1>
          <p className="text-lg text-[var(--muted)] mt-6 max-w-xl mx-auto">
            Master marketing, branding, fan growth, and release strategy through gamified courses,
            AI-graded assignments, and a personal AI coach that tracks your real growth.
          </p>
          <div className="flex gap-3 justify-center mt-8">
            <Link href="/signup" className="btn btn-primary px-6 py-3 text-base">Start free</Link>
            <Link href="/login" className="btn btn-ghost px-6 py-3 text-base">I have an account</Link>
          </div>
          <p className="text-sm text-[var(--muted)] mt-6">
            Riff is the learning app from SoundRig. Learn here, then connect with the SoundRig community on Skool.
          </p>
        </div>
      </section>

      {/* Feature grid. The icons are the app's own line set rather than emoji,
          so the landing page speaks the same visual language as the product
          behind the signup button. */}
      <section className="max-w-5xl mx-auto px-4 pb-24 grid sm:grid-cols-3 gap-4">
        {FEATURES.map((f) => (
          <div key={f.title} className="card p-5">
            <div
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl mb-3 text-[var(--white)]"
              style={{ background: "var(--gradient-brand)" }}
            >
              <Icon name={f.icon} size={20} />
            </div>
            <h3 className="font-semibold mb-1">{f.title}</h3>
            <p className="text-sm text-[var(--muted)]">{f.body}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
