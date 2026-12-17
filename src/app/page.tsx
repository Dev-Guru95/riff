import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { RiffLockup, RiffMark } from "@/components/Logo";
import { Icon, type IconName } from "@/components/icons";

// Public landing page (logged-out only). Rebuilt as a product-marketing site:
// real application screenshots framed in a minimal browser window carry the
// page, laid out as alternating image/text rows for visual variety. The brand
// gradient is used sparingly — logo, primary buttons, one hero glow, section
// eyebrows — rather than painted on every section, so the page reads as Ink
// Black with purple as an accent, matching the app itself.
//
// Every screenshot is a genuine capture of the running app (see
// public/marketing/shots). Nothing here claims a feature the product does not
// ship: the feature list mirrors src/lib/plan-features.ts and the live tracks.

type Shot = { src: string; alt: string; label: string };

/** A screenshot in a minimal browser-window frame, so it reads as the real app. */
function AppWindow({ shot, priority = false }: { shot: Shot; priority?: boolean }) {
  return (
    <figure className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-2xl shadow-black/40">
      <div className="flex items-center gap-1.5 px-3.5 h-9 border-b border-[var(--border)] bg-[var(--surface-2)]">
        <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" />
        <span className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" />
        <span className="w-2.5 h-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-3 text-[11px] text-[var(--muted)] truncate">{shot.label}</span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={shot.src}
        alt={shot.alt}
        width={1280}
        height={529}
        loading={priority ? "eager" : "lazy"}
        className="block w-full h-auto"
      />
    </figure>
  );
}

type Feature = {
  eyebrow: string;
  icon: IconName;
  title: string;
  body: string;
  points: string[];
  shot: Shot;
};

const FEATURES: Feature[] = [
  {
    eyebrow: "Learn & get certified",
    icon: "graduation",
    title: "The business behind the music, in a real curriculum",
    body: "Eight structured tracks take you from mindset to monetisation — rights, revenue, marketing, releases. Quizzes unlock the next step and assignments are scored by AI, so you prove you learned it instead of just watching.",
    points: ["8 tracks, quizzes & certificates", "AI-scored assignments with next steps", "Progress that unlocks as you go"],
    shot: { src: "/marketing/shots/lessons.jpg", alt: "A RIFF lesson with its assignment", label: "riffartists.com/courses" },
  },
  {
    eyebrow: "Run your business",
    icon: "disc",
    title: "The tools to run everything you just learned",
    body: "The Studio turns lessons into action: an AI bio and pitch writer, a brand kit, a fan database, a revenue tracker and a caption generator — the day-to-day of an independent career in one place.",
    points: ["AI bio, pitch & caption writers", "Brand kit, Fan CRM & broadcasts", "Revenue & budget tracker"],
    shot: { src: "/marketing/shots/studio.jpg", alt: "The RIFF Studio tools", label: "riffartists.com/studio" },
  },
  {
    eyebrow: "Plan & release",
    icon: "kanban",
    title: "Plan a release like a label, not a panic",
    body: "Full project boards built for music: a content calendar, a release planner and a playlist-pitch tracker, each opening with the right columns and labels already set up. Cards carry checklists, dates and files.",
    points: ["Content calendar & release planner", "Playlist-pitch pipeline", "Checklists, due dates, labels"],
    shot: { src: "/marketing/shots/boards.jpg", alt: "RIFF project boards", label: "riffartists.com/boards" },
  },
  {
    eyebrow: "Grow your fanbase",
    icon: "community",
    title: "Own your audience, not just your followers",
    body: "A public link-in-bio at your own handle, a fan CRM you can tag and segment, and broadcasts you can target — so your audience is a list you control, not one an algorithm rents to you.",
    points: ["Link-in-bio at your own handle", "Tag & segment your fans", "Targeted broadcasts"],
    shot: { src: "/marketing/shots/link-in-bio.jpg", alt: "The RIFF link-in-bio builder", label: "riffartists.com/studio/link-in-bio" },
  },
  {
    eyebrow: "Stay consistent",
    icon: "flame",
    title: "The momentum to actually keep going",
    body: "XP, levels, daily streaks and leaderboards turn progress into something you can feel. Weekly missions turn a lesson into a real task — reply to ten fans, pitch one playlist — and pay you for doing it.",
    points: ["XP, levels, badges & streaks", "Global, country & genre leaderboards", "Weekly real-world missions"],
    shot: { src: "/marketing/shots/missions.jpg", alt: "RIFF weekly missions", label: "riffartists.com/missions" },
  },
];

const GLANCE: { icon: IconName; label: string }[] = [
  { icon: "book", label: "Courses" },
  { icon: "chat", label: "AI Coach" },
  { icon: "disc", label: "Studio" },
  { icon: "kanban", label: "Projects" },
  { icon: "layers", label: "Social audit" },
  { icon: "route", label: "Roadmap" },
  { icon: "target", label: "Missions" },
  { icon: "trophy", label: "Leaderboards" },
];

export default async function Home() {
  const session = await getSession();
  if (session) redirect("/dashboard");

  return (
    <main className="flex-1">
      {/* ---- Nav ---- */}
      <nav className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--background)]/85 backdrop-blur">
        <div className="max-w-6xl mx-auto px-5 h-[68px] flex items-center justify-between">
          <RiffLockup height={22} tone="inverted" title="Riff" clear={{ r: 1 }} />
          <div className="flex items-center gap-2">
            <Link href="/login" className="btn btn-ghost">Log in</Link>
            <Link href="/signup" className="btn btn-primary">Get started</Link>
          </div>
        </div>
      </nav>

      {/* ---- Hero ---- */}
      <section className="relative overflow-hidden border-b border-[var(--border)]">
        {/* One purposeful brand glow, bled behind the hero rather than a flat
            gradient fill — the page stays Ink Black. */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[1100px] h-[560px] opacity-25 blur-[120px]"
          style={{ background: "radial-gradient(ellipse at center, var(--brand-2) 0%, var(--brand) 42%, transparent 70%)" }}
        />
        <div className="relative max-w-6xl mx-auto px-5 pt-16 pb-14 lg:pt-20 lg:pb-20 grid lg:grid-cols-[1.05fr_1.25fr] gap-12 lg:gap-10 items-center">
          <div>
            <div className="eyebrow mb-4">The all-in-one platform for independent artists</div>
            <h1 className="text-4xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight leading-[1.05]">
              Grow the <span className="text-gradient-brand">business</span> behind your music.
            </h1>
            <p className="text-lg text-[var(--muted)] mt-5 max-w-xl leading-relaxed">
              You can already make the music. RIFF teaches you how to run it — and hands you the tools to do it.
              Structured courses, AI-scored assignments, and a full business studio in one place.
            </p>
            <div className="flex flex-wrap gap-3 mt-8">
              <Link href="/signup" className="btn btn-primary px-6 py-3 text-base">Start free</Link>
              <Link href="/login" className="btn btn-ghost px-6 py-3 text-base">I have an account</Link>
            </div>
            <p className="text-sm text-[var(--muted)] mt-5">
              Free forever to learn every track. No card to start.
            </p>
          </div>
          <div className="lg:-mr-10">
            <AppWindow
              shot={{ src: "/marketing/shots/dashboard.jpg", alt: "The RIFF artist dashboard", label: "riffartists.com/dashboard" }}
              priority
            />
          </div>
        </div>
      </section>

      {/* ---- At a glance ---- */}
      <section className="border-b border-[var(--border)]">
        <div className="max-w-6xl mx-auto px-5 py-8">
          <p className="text-center text-xs uppercase tracking-[0.18em] text-[var(--muted)] mb-6">
            Everything an independent career needs, in one login
          </p>
          <ul className="flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
            {GLANCE.map((g) => (
              <li key={g.label} className="flex items-center gap-2 text-sm text-[var(--muted)]">
                <Icon name={g.icon} size={18} className="text-[var(--brand)]" />
                {g.label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---- Feature rows ---- */}
      <div className="max-w-6xl mx-auto px-5">
        {FEATURES.map((f, i) => {
          const reverse = i % 2 === 1;
          return (
            <section
              key={f.title}
              className="grid lg:grid-cols-2 gap-10 lg:gap-14 items-center py-16 lg:py-20 border-b border-[var(--border)]"
            >
              <div className={reverse ? "lg:order-2" : ""}>
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--brand)] mb-3">
                  <Icon name={f.icon} size={16} />
                  {f.eyebrow}
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold leading-tight">{f.title}</h2>
                <p className="text-[var(--muted)] mt-4 leading-relaxed">{f.body}</p>
                <ul className="mt-5 space-y-2">
                  {f.points.map((p) => (
                    <li key={p} className="flex items-start gap-2.5 text-sm">
                      <Icon name="check" size={18} className="text-[var(--success)] shrink-0 mt-0.5" />
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className={reverse ? "lg:order-1" : ""}>
                <AppWindow shot={f.shot} />
              </div>
            </section>
          );
        })}
      </div>

      {/* ---- Cross-device ---- */}
      <section className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="max-w-6xl mx-auto px-5 py-16 lg:py-20 grid lg:grid-cols-[1fr_1.1fr] gap-10 items-center">
          <div>
            <div className="eyebrow mb-3">Web today, mobile soon</div>
            <h2 className="text-2xl sm:text-3xl font-bold leading-tight">Your whole career, on every screen</h2>
            <p className="text-[var(--muted)] mt-4 leading-relaxed">
              RIFF runs beautifully in any browser — add it to your phone&rsquo;s home screen and it behaves like
              an app, with the same login and the same progress everywhere. Native apps for iOS and Android are
              in testing.
            </p>
            <div className="flex flex-wrap gap-2.5 mt-6">
              <span className="chip">iOS — coming soon</span>
              <span className="chip">Android — coming soon</span>
              <span className="chip">Works in your browser today</span>
            </div>
            <div className="mt-8">
              <Link href="/signup" className="btn btn-primary px-6 py-3 text-base">Start free in your browser</Link>
            </div>
          </div>
          <AppWindow shot={{ src: "/marketing/shots/courses.jpg", alt: "RIFF course tracks", label: "riffartists.com/courses" }} />
        </div>
      </section>

      {/* ---- Pricing teaser ---- */}
      <section className="border-b border-[var(--border)]">
        <div className="max-w-6xl mx-auto px-5 py-16 lg:py-20">
          <div className="max-w-2xl">
            <div className="eyebrow mb-3">Simple pricing</div>
            <h2 className="text-2xl sm:text-3xl font-bold leading-tight">Free to learn. Pro to run the business.</h2>
            <p className="text-[var(--muted)] mt-4 leading-relaxed">
              Every course, quiz and certificate is free, forever — RIFF never paywalls the learning. Pro unlocks
              the unlimited AI Coach, every social audit, the full career roadmap and weekly missions.
            </p>
          </div>
          <div className="grid lg:grid-cols-[1.3fr_1fr] gap-10 items-center mt-10">
            <AppWindow shot={{ src: "/marketing/shots/pricing.jpg", alt: "RIFF Free and Pro plans", label: "riffartists.com/pricing" }} />
            <div className="space-y-5">
              <div>
                <div className="text-sm font-semibold text-[var(--brand)]">Free</div>
                <p className="text-sm text-[var(--muted)] mt-1">
                  All 8 tracks, quizzes & certificates · AI-scored assignments · AI Coach · the full Studio · a
                  30-day career roadmap.
                </p>
              </div>
              <div>
                <div className="text-sm font-semibold text-[var(--brand)]">Pro</div>
                <p className="text-sm text-[var(--muted)] mt-1">
                  Everything in Free, plus the unlimited AI Coach, all social audits, the 12-month roadmap, and
                  weekly missions with XP & rewards.
                </p>
              </div>
              <Link href="/signup" className="btn btn-primary">Create your free account</Link>
            </div>
          </div>
        </div>
      </section>

      {/* ---- Final CTA ---- */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-full opacity-20 blur-[120px]"
          style={{ background: "radial-gradient(ellipse at 50% 0%, var(--brand-2) 0%, var(--brand) 45%, transparent 70%)" }}
        />
        <div className="relative max-w-3xl mx-auto px-5 py-20 text-center">
          <RiffMark height={52} tone="color" title="Riff" />
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-[1.08] mt-6">
            Build your music empire.
          </h2>
          <p className="text-lg text-[var(--muted)] mt-4 max-w-xl mx-auto">
            Learn. Grow. Expand your business, fanbase and revenue — all in one place.
          </p>
          <div className="flex flex-wrap gap-3 justify-center mt-8">
            <Link href="/signup" className="btn btn-primary px-7 py-3 text-base">Get started free</Link>
            <Link href="/login" className="btn btn-ghost px-7 py-3 text-base">Log in</Link>
          </div>
        </div>
      </section>

      {/* ---- Footer ---- */}
      <footer className="border-t border-[var(--border)]">
        <div className="max-w-6xl mx-auto px-5 py-12 flex flex-col sm:flex-row gap-8 sm:items-start sm:justify-between">
          <div className="max-w-xs">
            <RiffLockup height={22} tone="inverted" title="Riff" clear={{ r: 1 }} />
            <p className="text-sm text-[var(--muted)] mt-4 leading-relaxed">
              The learning and business platform for independent artists. From SoundRig.
            </p>
          </div>
          <div className="flex gap-12">
            <div>
              <div className="text-xs uppercase tracking-wider text-[var(--muted)] mb-3">Product</div>
              <ul className="space-y-2 text-sm">
                <li><Link href="/signup" className="text-[var(--muted)] hover:text-[var(--foreground)]">Get started</Link></li>
                <li><Link href="/login" className="text-[var(--muted)] hover:text-[var(--foreground)]">Log in</Link></li>
                <li><Link href="/pricing" className="text-[var(--muted)] hover:text-[var(--foreground)]">Plans</Link></li>
              </ul>
            </div>
            <div>
              <div className="text-xs uppercase tracking-wider text-[var(--muted)] mb-3">Company</div>
              <ul className="space-y-2 text-sm">
                <li><Link href="/privacy" className="text-[var(--muted)] hover:text-[var(--foreground)]">Privacy</Link></li>
                <li><Link href="/terms" className="text-[var(--muted)] hover:text-[var(--foreground)]">Terms</Link></li>
                <li><a href="mailto:support@soundrig.io" className="text-[var(--muted)] hover:text-[var(--foreground)]">Support</a></li>
              </ul>
            </div>
          </div>
        </div>
        <div className="border-t border-[var(--border)]">
          <div className="max-w-6xl mx-auto px-5 py-5 text-xs text-[var(--muted)]">
            © {new Date().getFullYear()} RIFF. Learn the business behind the music.
          </div>
        </div>
      </footer>
    </main>
  );
}
