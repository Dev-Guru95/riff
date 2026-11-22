// ─────────────────────────────────────────────────────────────────────────────
// The RIFF logo, as approved in New-brand/RIFF Brand Guidelines.pdf.
//
// The geometry below is the vector data from the supplied artwork — the files
// in `New-brand/01 RIFF Logo/`, also shipped verbatim under `public/brand/logo/`
// for anything outside the app (email, social, press). Nothing here is redrawn:
// the paths are copied, and the only thing the components choose is which of
// the approved colour variations to paint them in.
//
// Brand rules this file enforces so callers cannot break them (p.8, "The Do"
// and "The Don't"):
//   • Proportions are locked. Every component takes a single size and derives
//     the other dimension from the artwork's own aspect ratio, so the mark can
//     never be stretched or skewed.
//   • Colour is limited to the approved variations — full colour, inverted,
//     pure white, pure black. There is no free-form fill prop.
//   • No shadows, strokes or outlines are applied anywhere.
//   • Clear space equal to 1× the mark's height is reserved as real padding
//     around every logo, by default on all four sides. See `clear` below.
//
// Variations (p.4, "Primary Variations"):
//   RiffLockup   — primary lockup, standard brand presence
//   RiffMark     — standalone pick, for avatars and confined UI
//   RiffWordmark — wordmark only, for horizontal spatial constraints
// ─────────────────────────────────────────────────────────────────────────────

const MAGENTA = "#d946ef"; // Neon Magenta
const PURPLE = "#7a5af8"; // Soft Purple
const WHITE = "#ffffff"; // Crisp White
const BLACK = "#050505"; // Ink Black

/**
 * The four approved colour variations (p.6, "Logo Color Variations").
 *   color    — standard full colour: magenta pick, purple wordmark. For light
 *              and neutral surfaces.
 *   inverted — magenta pick, white wordmark. The dark-surface variant, and the
 *              one the app shell uses since the shell sits on Ink Black.
 *   white    — pure white throughout. For Soft Purple, Neon Magenta and photo
 *              backgrounds.
 *   black    — pure Ink Black throughout. For Crisp White and light brand tints.
 */
export type LogoTone = "color" | "inverted" | "white" | "black";

/** Returns [pick fill, wordmark fill] for a tone. */
function fills(tone: LogoTone): [string, string] {
  switch (tone) {
    case "white":
      return [WHITE, WHITE];
    case "black":
      return [BLACK, BLACK];
    case "inverted":
      return [MAGENTA, WHITE];
    default:
      return [MAGENTA, PURPLE];
  }
}

// Artwork aspect ratios, measured from the supplied vectors. Used to derive
// width from height so nothing is ever distorted.
const LOCKUP_RATIO = 1201 / 442.6;
const MARK_RATIO = 1044 / 965;
const WORDMARK_RATIO = 439 / 159;

type LogoProps = {
  /** Rendered height in px. Width follows the artwork's own ratio. */
  height?: number;
  tone?: LogoTone;
  className?: string;
  /**
   * Accessible name. Logos are decorative wherever a text label sits beside
   * them, so this defaults to empty and the SVG is hidden from assistive
   * technology — pass a title only when the mark is the sole label.
   */
  title?: string;
  /**
   * Clear space, as a multiple of the artwork's own height (p.8: "Maintain
   * clear space equal to 1x height on all sides"). Reserved as real padding on
   * the logo's own box, so no sibling, flex gap or absolutely-positioned
   * neighbour can encroach on it.
   *
   * The rule is a *minimum distance*, not a mandatory extra inset, so space the
   * surrounding layout already provides counts toward it. Where a container's
   * own padding is at least 1x the logo height on a given side, set that side
   * to 0 — otherwise the zone stacks on the padding and the logo drifts out of
   * alignment with everything below it. Each call site that does this says
   * which padding it is relying on.
   *
   * Defaults to the full 1x on all four sides.
   */
  clear?: number | { t?: number; r?: number; b?: number; l?: number };
};

function a11y(title?: string) {
  return title
    ? { role: "img" as const, "aria-label": title }
    : { "aria-hidden": true as const, focusable: "false" as const };
}

/**
 * Wraps a logo in its clear-space zone. The padding is derived from the same
 * `height` the artwork is drawn at, so the two can never drift apart — resize
 * the logo and the zone resizes with it.
 */
function ClearSpace({
  height,
  clear,
  className,
  children,
}: {
  height: number;
  clear: NonNullable<LogoProps["clear"]>;
  className: string;
  children: React.ReactNode;
}) {
  const sides = typeof clear === "number" ? { t: clear, r: clear, b: clear, l: clear } : clear;
  return (
    <span
      className={`inline-flex ${className}`}
      style={{
        paddingTop: height * (sides.t ?? 0),
        paddingRight: height * (sides.r ?? 0),
        paddingBottom: height * (sides.b ?? 0),
        paddingLeft: height * (sides.l ?? 0),
      }}
    >
      {children}
    </span>
  );
}

/** The guitar-pick mark on its own — avatars, app icons, confined UI. */
export function RiffMark({
  height = 28,
  tone = "color",
  className = "",
  title,
  clear = 1,
}: LogoProps) {
  const [pick] = fills(tone);
  return (
    <ClearSpace height={height} clear={clear} className={className}>
      <svg
        viewBox="92 219 1044 965"
        height={height}
        width={height * MARK_RATIO}
        {...a11y(title)}
      >
        <path
          fill={pick}
          d="M1130.55,447.52c-26.83-64.4-219.44-141.43-285.96-163.73-214-71.74-583.71-133.04-717.8,104.54-71.96,127.6-17.39,352.86,37.57,479.24,53.97,124.35,164.03,299.03,312.04,314.76,282.1,29.86,541.68-338.42,628.38-571.08,14.51-38.85,41.73-125.33,25.78-163.73ZM404.12,374.05h72.72v178.39l-72.72,66.44v-244.84ZM606.25,935.08l-34.39-54.05-42.25-66.52,53.67-50.04,42.41,66.29,66.67,104.31h-86.1ZM826.6,643.15l-2.72,2.57v.45l-2.34,1.74-.15.23-117.16,109.3,122.38,177.64h-90.18l-86.17-127.22-43.92-64.93,56.24-52.46,88.37-82.54h.08l40.44-37.8,35.15-32.88v105.9ZM826.15,501.04l-464.96,434.04h-110.14v-135.23l21.54-19.35c79.98-73.93,159.42-148.38,239.24-222.46l80.43-78.99h86.1l-301.53,307.73-113.84,134.1,326.02-304.33,128.96-120.34,54.35-50.8,2.12-1.97-262.6,1.97v-71.36h199.41l63.19,69.39,52.16,57.15-.45.45Z"
        />
      </svg>
    </ClearSpace>
  );
}

/** The RIFF wordmark on its own — tight horizontal spaces. */
export function RiffWordmark({
  height = 20,
  tone = "color",
  className = "",
  title,
  clear = 1,
}: LogoProps) {
  const [, word] = fills(tone);
  return (
    <ClearSpace height={height} clear={clear} className={className}>
      <svg
        viewBox="480.5 129.5 439 159"
        height={height}
        width={height * WORDMARK_RATIO}
        {...a11y(title)}
      >
        <g fill={word}>
          <polygon points="797.96 288.34 836.28 288.34 836.28 231.99 876.64 231.99 891.19 200.05 797.96 200.05 797.96 288.34" />
          <rect x="635.34" y="129.8" width="38.33" height="158.54" />
          <path d="M586,236.34c18.08-8.06,31.08-23.86,32.54-44.1,2.83-39.3-21.95-60.52-59.51-62.46h-78.15v28.3c2.41,3.34,5.11,6.48,7.97,9.46,1.54,1.6,13.59,11.12,12.66,12.21-7.21,1.43-14.79,4.97-20.63,10.16v98.42h38.35v-45.87h28.75l30.77,45.87h42.11l-8.67-12.97-26.16-39.02ZM578.31,195.5c-3.31,8.37-10.89,15.02-21.64,15.02h-37.45v-47.33c.51-.84,1.15-.81,1.99-.9,5.22-.62,15.21-.7,24.14-.37,5.64.17,10.84.53,14.15,1.04,18.95,2.89,23.92,19.71,18.81,32.54Z" />
          <polygon points="692.83 129.8 692.83 288.33 731.16 288.33 731.16 232 764.04 232 778.2 200.13 730.51 200.13 731.16 167.92 904.61 167.92 919.13 129.8 692.83 129.8" />
        </g>
      </svg>
    </ClearSpace>
  );
}

/** The primary horizontal lockup — pick + wordmark. Standard brand presence. */
export function RiffLockup({
  height = 26,
  tone = "inverted",
  className = "",
  title,
  clear = 1,
}: LogoProps) {
  const [pick, word] = fills(tone);
  return (
    <ClearSpace height={height} clear={clear} className={className}>
      <svg
        viewBox="99.5 23.5 1201 442.6"
        height={height}
        width={height * LOCKUP_RATIO}
        {...a11y(title)}
      >
        <g fill={word}>
          <polygon points="1131.96 231.59 1261.25 231.59 1241.08 275.89 1185.1 275.89 1185.1 354.02 1131.96 354.02 1131.96 231.59" />
          <rect x="906.44" y="134.16" width="53.15" height="219.85" />
          <path d="M874.3,336.03l-36.28-54.11c25.07-11.17,43.09-33.09,45.12-61.16,3.93-54.5-30.44-83.93-82.53-86.62h-108.38v39.24c3.35,4.63,7.09,8.99,11.06,13.12,2.14,2.22,18.84,15.42,17.56,16.93-10.01,1.99-20.52,6.89-28.61,14.09v136.49h53.18v-63.61h39.86l42.67,63.61h58.39l-12.03-17.99ZM745.41,246.1v-65.64c.7-1.17,1.6-1.13,2.76-1.25,7.24-.86,21.1-.97,33.48-.51,7.82.23,15.03.74,19.62,1.44,26.28,4.01,33.17,27.33,26.08,45.12-4.59,11.6-15.1,20.83-30.01,20.83h-51.93Z" />
          <polygon points="1039.32 187.02 1038.43 231.69 1104.56 231.69 1084.92 275.9 1039.32 275.9 1039.32 354.01 986.17 354.01 986.17 134.16 1300 134.16 1279.87 187.02 1039.32 187.02" />
        </g>
        <path
          fill={pick}
          d="M575.86,128.39c-12.3-29.52-100.58-64.82-131.06-75.04C346.71,20.47,177.26-7.63,115.8,101.26c-32.98,58.48-7.97,161.72,17.22,219.65,24.74,56.99,75.18,137.06,143.02,144.26,129.3,13.68,248.27-155.11,288.01-261.75,6.65-17.81,19.12-57.44,11.81-75.04ZM242.92,94.72h33.33v81.76l-33.33,30.45v-112.22ZM335.56,351.85l-15.76-24.77-19.37-30.49,24.6-22.94,19.44,30.38,30.56,47.81h-39.46ZM436.55,218.05l-1.25,1.18v.21l-1.07.8-.07.1-53.7,50.1,56.09,81.42h-41.33l-39.5-58.31-20.13-29.76,25.78-24.04,40.5-37.83h.03l18.53-17.32,16.11-15.07v48.54ZM436.34,152.92l-213.1,198.93h-50.48v-61.98l9.87-8.87c36.66-33.88,73.07-68.01,109.65-101.96l36.86-36.2h39.46l-138.2,141.04-52.18,61.46,149.43-139.48,59.11-55.16,24.91-23.28.97-.9-120.36.9v-32.71h91.4l28.96,31.8,23.91,26.19-.21.21Z"
        />
      </svg>
    </ClearSpace>
  );
}
