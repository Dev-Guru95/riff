// Builds a standalone copy of the team feedback form for hosting somewhere that
// cannot run Next.js — specifically the Namecheap shared hosting behind
// tekaida.consulting (LiteSpeed + PHP; no Node, no PostgreSQL).
//
//   pnpm exec tsx scripts/build-static-feedback.ts [submit-endpoint]
//
// Everything is generated from src/lib/feedback-form.ts, the same definition the
// Next.js form at /feedback renders, so the hosted copy and the in-app copy
// cannot drift apart. Regenerate after editing a question.
//
// The output is one self-contained folder:
//
//   feedback/
//     index.html      the form. No build step, no dependencies, no external requests
//     submit.php      validates a submission and appends it to the data file
//     responses.php   password-protected viewer + CSV download
//     config.php      the viewer password hash (the one file to edit by hand)
//     .htaccess       refuses web access to the data file
//     data/           created on first submission; .htaccess denies it too
//
// Deliberately no database: shared hosting has no PostgreSQL, and creating a
// MySQL database would mean changing something on the server outside this
// folder. A flat JSONL file needs nothing provisioned, and the whole feature
// can be removed again by deleting one directory.

import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import {
  SECTIONS,
  QUESTIONS,
  RATING_SCALE,
  LONG_ANSWER_MAX,
  type Question,
} from "../src/lib/feedback-form";

const ENDPOINT = process.argv[2] ?? "submit.php";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "dist-static", "feedback");

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ------------------------------------------------------------------ form -- */

function questionHtml(q: Question): string {
  const req = q.required ? ' <span class="req">*</span>' : "";
  const label = `<div class="q-label">${esc(q.label)}${req}</div>${
    q.hint ? `<p class="q-hint">${esc(q.hint)}</p>` : ""
  }`;

  if (q.type === "long") {
    return `<label class="q" data-qtype="long" data-key="${esc(q.key)}">
  ${label}
  <textarea rows="3" maxlength="${LONG_ANSWER_MAX}"></textarea>
</label>`;
  }

  if (q.type === "rating") {
    const buttons = RATING_SCALE.map(
      (n) =>
        `<label class="dot"><input type="radio" name="${esc(q.key)}" value="${n}"${
          q.required ? " required" : ""
        }><span>${n}</span></label>`,
    ).join("");
    return `<fieldset class="q" data-qtype="rating" data-key="${esc(q.key)}">
  <legend>${label}</legend>
  <div class="scale">
    ${q.scaleLow ? `<span class="cap">${esc(q.scaleLow)}</span>` : ""}
    <div class="dots">${buttons}</div>
    ${q.scaleHigh ? `<span class="cap">${esc(q.scaleHigh)}</span>` : ""}
  </div>
</fieldset>`;
  }

  const multi = q.type === "multi";
  const options = (q.options ?? [])
    .map(
      (o) =>
        `<label class="opt"><input type="${multi ? "checkbox" : "radio"}" name="${esc(
          q.key,
        )}" value="${esc(o)}"${q.required && !multi ? " required" : ""}><span>${esc(o)}</span></label>`,
    )
    .join("\n    ");
  return `<fieldset class="q" data-qtype="${multi ? "multi" : "choice"}" data-key="${esc(q.key)}">
  <legend>${label}</legend>
  <div class="opts" data-optiongrid${(q.options?.length ?? 0) > 5 ? ' data-wide=""' : ""}>
    ${options}
  </div>
</fieldset>`;
}

const sectionsHtml = SECTIONS.map(
  (s) => `<section class="card">
  <h2>${esc(s.title)}</h2>
  ${s.blurb ? `<p class="blurb">${esc(s.blurb)}</p>` : ""}
  <div class="qs">
${s.questions.map(questionHtml).join("\n")}
  </div>
</section>`,
).join("\n\n");

// Kept close to the Riff design system (src/app/globals.css): same palette
// tokens, pill buttons, card and field treatment, and the same print rules that
// hold the sheet count to two.
const CSS = `:root{
  --background:#0a0a0f; --surface:#14141c; --surface-2:#1c1c28; --border:#2a2a3a;
  --foreground:#ededf2; --muted:#9a9ab0; --brand:#8b5cf6; --brand-2:#ec4899; --accent:#22d3ee;
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{
  margin:0; background:var(--background); color:var(--foreground);
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
  line-height:1.5; overflow-wrap:break-word;
}
main{max-width:42rem;margin:0 auto;padding:2.5rem 1rem}
h1{font-size:1.5rem;line-height:1.2;margin:0}
h2{font-size:1rem;margin:0}
p{margin:.5rem 0 0}
.lede{font-size:.875rem;color:var(--muted)}
.card{background:var(--surface);border:1px solid var(--border);border-radius:.75rem;padding:1.25rem;margin-top:1.25rem}
.blurb{font-size:.75rem;color:var(--muted);margin-top:.25rem}
.qs{margin-top:1rem;display:flex;flex-direction:column;gap:1.25rem}
.q{border:0;padding:0;margin:0;min-width:0;display:block}
.q legend{padding:0;display:contents}
.q-label{font-size:.875rem;font-weight:500}
.q-hint{font-size:.75rem;color:var(--muted);margin-top:.125rem}
.req{color:var(--brand-2)}
.grid2{display:grid;gap:1rem}
@media(min-width:40rem){.grid2{grid-template-columns:1fr 1fr}}
label.block{display:block}
.fname{font-size:.875rem;font-weight:500}
input[type=text],input[type=email],input[type=password],textarea{
  width:100%;margin-top:.375rem;background:var(--surface-2);border:1px solid var(--border);
  border-radius:.625rem;padding:.5rem .75rem;font:inherit;font-size:.875rem;color:var(--foreground);
  outline:0;transition:border-color .15s ease;
}
textarea{resize:vertical}
input:focus,textarea:focus{border-color:var(--brand)}
::placeholder{color:var(--muted)}
.scale{display:flex;align-items:center;gap:.5rem;margin-top:.5rem;flex-wrap:wrap}
.cap{font-size:.75rem;color:var(--muted);flex-shrink:0}
.dots{display:flex;gap:.375rem}
.dot{position:relative;width:2.5rem;height:2.5rem;border-radius:999px;border:1px solid var(--border);
  background:var(--surface-2);color:var(--muted);font-size:.875rem;font-weight:600;
  display:flex;align-items:center;justify-content:center;cursor:pointer;transition:all .15s ease}
.dot:hover{border-color:var(--brand)}
.dot input{position:absolute;opacity:0;width:0;height:0}
.dot:has(input:checked){background:var(--brand);border-color:var(--brand);color:#fff}
.dot:focus-within{outline:2px solid var(--accent);outline-offset:2px}
.opts{margin-top:.5rem;display:grid;gap:.375rem}
@media(min-width:40rem){.opts[data-wide]{grid-template-columns:1fr 1fr}}
.opt{display:flex;align-items:flex-start;gap:.625rem;font-size:.875rem;border:1px solid var(--border);
  border-radius:.5rem;padding:.5rem .75rem;cursor:pointer;transition:border-color .15s ease}
.opt:hover{border-color:var(--brand)}
.opt:has(input:checked){border-color:var(--brand);background:var(--surface-2)}
.opt input{margin:.2rem 0 0;accent-color:var(--brand);flex-shrink:0}
.actions{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;margin-top:1.25rem}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;border-radius:999px;
  padding:.625rem 1.25rem;font:inherit;font-weight:600;font-size:.9rem;border:0;cursor:pointer;
  text-decoration:none;transition:all .15s ease}
.btn-primary{background:linear-gradient(135deg,var(--brand),var(--brand-2));color:#fff}
.btn-primary:hover{opacity:.9}
.btn-ghost{background:var(--surface-2);color:var(--foreground);border:1px solid var(--border)}
.btn-ghost:hover{background:var(--border)}
.btn:disabled{opacity:.45;cursor:not-allowed}
.note{font-size:.75rem;color:var(--muted)}
.err{font-size:.875rem;color:var(--brand-2);margin-top:1rem}
.done{text-align:center;padding:2rem 1rem}
.done .tick{font-size:2rem}
#thanks{display:none}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
@media(pointer:coarse){
  .btn{min-height:44px}
  input[type=text],input[type=email],input[type=password],textarea{font-size:16px}
}
/* Print / Save as PDF — holds the form to two sheets. The type stays legible;
   what shrinks is the space around it. Mirrors the rules in globals.css. */
@media print{
  @page{margin:10mm}
  html{font-size:12px}
  .print-hide,.actions{display:none!important}
  :root{--background:#fff;--surface:#fff;--surface-2:#fff;--border:#ccc;--foreground:#111;--muted:#555}
  body{background:#fff;color:#111}
  main{max-width:none;padding:0}
  .card{padding:.5rem .65rem;margin-top:.25rem;break-inside:auto}
  .card>.blurb{display:none}
  .qs{margin-top:.4rem;gap:.25rem}
  .q{break-inside:avoid}
  textarea{min-height:1.45rem}
  .opts{grid-template-columns:1fr 1fr!important;gap:.15rem}
  .opt{padding-top:.05rem;padding-bottom:.05rem}
  .q[data-qtype=rating] .q-label{display:inline}
  .q[data-qtype=rating] .scale{display:inline-flex;margin-top:0;vertical-align:middle}
  .q[data-qtype=rating] .dot{width:1.75rem;height:1.75rem}
  .q[data-qtype=long] .q-label,.q[data-qtype=long] .q-hint{display:inline}
}`;

const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Riff — team feedback</title>
<meta name="description" content="Review Riff and tell us what works, what doesn't, and what's missing.">
<style>
${CSS}
</style>
</head>
<body>
<main>
  <form id="form">
    <header>
      <h1>Riff — team feedback</h1>
      <p class="lede">Riff is a gamified platform that teaches independent artists the business of music —
      structured tracks and lessons, XP and badges, an AI Artist Coach, a career roadmap, a social-media
      audit, weekly missions, community and a creator Studio. Have a look around, then tell us what you think.</p>
      <p class="lede print-hide">It takes about five minutes. Skip anything you did not try —
      <span style="color:var(--foreground)">only your name and the first rating are required.</span></p>
    </header>

    <section class="card">
      <div class="grid2">
        <label class="block"><span class="fname">Your name <span class="req">*</span></span>
          <input type="text" id="name" maxlength="80" placeholder="Jordan Ellis" required></label>
        <label class="block"><span class="fname">Email</span>
          <input type="email" id="email" maxlength="160" placeholder="Optional — only if you want a reply"></label>
      </div>
    </section>

${sectionsHtml}

    <p class="err" id="error" hidden></p>

    <div class="actions">
      <button type="submit" class="btn btn-primary" id="submit">Submit feedback</button>
      <button type="button" class="btn btn-ghost" onclick="window.print()">Save as PDF</button>
      <span class="note">Your answers go only to the Riff team.</span>
    </div>
  </form>

  <div class="card done" id="thanks">
    <div class="tick">&#9989;</div>
    <h1>Thank you — that is in.</h1>
    <p class="lede">Your feedback went straight to the team. Nothing else to do.</p>
    <div class="actions" style="justify-content:center">
      <button type="button" class="btn btn-ghost" onclick="location.reload()">Send another response</button>
    </div>
  </div>
</main>

<script>
(function () {
  "use strict";
  var ENDPOINT = ${JSON.stringify(ENDPOINT)};
  var form = document.getElementById("form");
  var errorEl = document.getElementById("error");
  var submitBtn = document.getElementById("submit");

  // Reads every question back out of the DOM in the shape submit.php validates:
  // a number for a rating, an array for a checkbox group, trimmed text for the
  // rest. Unanswered questions are left out rather than sent empty.
  function collect() {
    var answers = {};
    var nodes = form.querySelectorAll("[data-key]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var key = el.getAttribute("data-key");
      var type = el.getAttribute("data-qtype");
      if (type === "long") {
        var text = el.querySelector("textarea").value.trim();
        if (text) answers[key] = text;
      } else if (type === "rating") {
        var picked = el.querySelector("input:checked");
        if (picked) answers[key] = Number(picked.value);
      } else if (type === "multi") {
        var boxes = el.querySelectorAll("input:checked");
        if (boxes.length) {
          var list = [];
          for (var j = 0; j < boxes.length; j++) list.push(boxes[j].value);
          answers[key] = list;
        }
      } else {
        var one = el.querySelector("input:checked");
        if (one) answers[key] = one.value;
      }
    }
    return answers;
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (submitBtn.disabled) return;
    errorEl.hidden = true;
    submitBtn.disabled = true;
    submitBtn.textContent = "Sending\\u2026";

    fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: document.getElementById("name").value.trim(),
        email: document.getElementById("email").value.trim(),
        answers: collect()
      })
    })
      .then(function (res) {
        return res.json().catch(function () { return null; }).then(function (data) {
          if (!res.ok) throw new Error((data && data.error) || "We couldn't send that. Please try again.");
        });
      })
      .then(function () {
        form.style.display = "none";
        document.getElementById("thanks").style.display = "block";
        window.scrollTo({ top: 0, behavior: "smooth" });
      })
      .catch(function (err) {
        errorEl.textContent = err && err.message
          ? err.message
          : "We couldn't reach the server. Check your connection and try again.";
        errorEl.hidden = false;
      })
      .finally(function () {
        submitBtn.disabled = false;
        submitBtn.textContent = "Submit feedback";
      });
  });
})();
</script>
</body>
</html>
`;

/* ------------------------------------------------------------------- php -- */

/** The question spec, as a PHP array literal. submit.php validates against it. */
function phpSpec(): string {
  const rows = QUESTIONS.map((q) => {
    const parts = [`'type' => '${q.type}'`, `'label' => ${phpStr(q.label)}`];
    if (q.required) parts.push("'required' => true");
    if (q.options) parts.push(`'options' => [${q.options.map(phpStr).join(", ")}]`);
    return `  ${phpStr(q.key)} => [${parts.join(", ")}],`;
  });
  return `[\n${rows.join("\n")}\n]`;
}

function phpStr(s: string): string {
  return `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

const submitPhp = `<?php
declare(strict_types=1);

// Receives one submission from index.html and appends it to data/responses.jsonl.
//
// There is no database on purpose: this host has no PostgreSQL, and a MySQL
// database would be a change outside this folder. One append-only text file
// needs nothing provisioned and is trivial to back up or delete.
//
// This is the only publicly writable thing here, so it is strict: JSON only,
// a hard body-size cap, every answer checked against the question list below,
// and a per-IP hourly limit. Anything unexpected is refused, not stored.

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

const MAX_BODY       = 65536;  // bytes; the form sends roughly 2 KB
const MAX_LONG       = ${LONG_ANSWER_MAX};   // characters per written answer
const MAX_NAME       = 80;
const MAX_EMAIL      = 160;
const RATE_LIMIT     = 20;     // accepted submissions...
const RATE_WINDOW    = 3600;   // ...per IP per hour

\$DATA_DIR  = __DIR__ . '/data';
\$DATA_FILE = \$DATA_DIR . '/responses.jsonl';
\$RATE_FILE = \$DATA_DIR . '/ratelimit.json';

/** The questions, generated from src/lib/feedback-form.ts. Do not hand-edit. */
\$SPEC = ${phpSpec()};

function fail(string \$message, int \$status = 400): never {
    http_response_code(\$status);
    echo json_encode(['error' => \$message], JSON_UNESCAPED_UNICODE);
    exit;
}

if ((\$_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    fail('Method not allowed', 405);
}

\$raw = file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
if (\$raw === false || strlen(\$raw) > MAX_BODY) {
    fail('That submission is too large', 413);
}

\$body = json_decode(\$raw, true);
if (!is_array(\$body)) {
    fail('Invalid JSON body');
}

// --- who sent it ------------------------------------------------------------

\$name = trim((string)(\$body['name'] ?? ''));
if (\$name === '')                     fail('Tell us who you are', 422);
if (mb_strlen(\$name) > MAX_NAME)      fail('That name is too long', 422);

\$email = trim((string)(\$body['email'] ?? ''));
if (\$email !== '') {
    if (mb_strlen(\$email) > MAX_EMAIL || !filter_var(\$email, FILTER_VALIDATE_EMAIL)) {
        fail('That email address does not look right', 422);
    }
}

// --- the answers ------------------------------------------------------------

\$answers = \$body['answers'] ?? [];
if (!is_array(\$answers)) {
    fail('Invalid answers');
}

\$clean = [];
foreach (\$answers as \$key => \$value) {
    if (!is_string(\$key) || !isset(\$SPEC[\$key])) {
        fail('Unknown question: ' . htmlspecialchars((string)\$key, ENT_QUOTES, 'UTF-8'), 422);
    }
    \$q = \$SPEC[\$key];

    if (\$q['type'] === 'rating') {
        if (!is_int(\$value) || \$value < 1 || \$value > 5) {
            fail(\$q['label'] . ' must be a rating from 1 to 5', 422);
        }
        \$clean[\$key] = \$value;
    } elseif (\$q['type'] === 'choice') {
        if (!is_string(\$value) || !in_array(\$value, \$q['options'] ?? [], true)) {
            fail(\$q['label'] . ' is not one of the available options', 422);
        }
        \$clean[\$key] = \$value;
    } elseif (\$q['type'] === 'multi') {
        if (!is_array(\$value)) {
            fail(\$q['label'] . ' is not one of the available options', 422);
        }
        \$picked = [];
        foreach (\$value as \$one) {
            if (!is_string(\$one) || !in_array(\$one, \$q['options'] ?? [], true)) {
                fail(\$q['label'] . ' is not one of the available options', 422);
            }
            if (!in_array(\$one, \$picked, true)) \$picked[] = \$one;
        }
        if (\$picked !== []) \$clean[\$key] = \$picked;
    } else {
        if (!is_string(\$value)) fail(\$q['label'] . ' must be text', 422);
        \$text = trim(\$value);
        if (mb_strlen(\$text) > MAX_LONG) {
            fail(\$q['label'] . ' is too long (max ' . MAX_LONG . ' characters)', 422);
        }
        if (\$text !== '') \$clean[\$key] = \$text;
    }
}

foreach (\$SPEC as \$key => \$q) {
    if (!empty(\$q['required']) && !isset(\$clean[\$key])) {
        fail(\$q['label'] . ' is required', 422);
    }
}

// --- storage ----------------------------------------------------------------

if (!is_dir(\$DATA_DIR) && !mkdir(\$DATA_DIR, 0755, true) && !is_dir(\$DATA_DIR)) {
    fail('Could not save that. Please tell the Riff team.', 500);
}

// Belt and braces: the folder .htaccess refuses web access to the data, and
// this re-creates that rule if the directory is ever recreated by hand.
\$deny = \$DATA_DIR . '/.htaccess';
if (!file_exists(\$deny)) {
    @file_put_contents(\$deny, "Require all denied\\n<IfModule !mod_authz_core.c>\\nOrder allow,deny\\nDeny from all\\n</IfModule>\\n");
}

// Rate limit on accepted submissions only, so a reviewer who trips the
// validator a few times does not burn their own quota.
\$ip  = (string)(\$_SERVER['REMOTE_ADDR'] ?? 'unknown');
\$key = hash('sha256', \$ip);           // not stored in the clear
\$now = time();
\$fh  = @fopen(\$RATE_FILE, 'c+');
if (\$fh !== false) {
    flock(\$fh, LOCK_EX);
    \$buckets = json_decode((string)stream_get_contents(\$fh), true);
    if (!is_array(\$buckets)) \$buckets = [];
    foreach (\$buckets as \$k => \$b) {                       // drop expired
        if ((\$b['resetAt'] ?? 0) <= \$now) unset(\$buckets[\$k]);
    }
    \$bucket = \$buckets[\$key] ?? ['count' => 0, 'resetAt' => \$now + RATE_WINDOW];
    if (\$bucket['count'] >= RATE_LIMIT) {
        \$retry = max(1, \$bucket['resetAt'] - \$now);
        flock(\$fh, LOCK_UN);
        fclose(\$fh);
        header('Retry-After: ' . \$retry);
        fail('Too many requests — slow down.', 429);
    }
    \$bucket['count']++;
    \$buckets[\$key] = \$bucket;
    ftruncate(\$fh, 0);
    rewind(\$fh);
    fwrite(\$fh, json_encode(\$buckets));
    flock(\$fh, LOCK_UN);
    fclose(\$fh);
}

\$record = [
    'id'        => bin2hex(random_bytes(8)),
    'createdAt' => gmdate('c'),
    'name'      => \$name,
    'email'     => \$email,
    'answers'   => \$clean,
];

// JSON_UNESCAPED_* keeps the file readable; one line per response means an
// interrupted write can never corrupt the responses before it.
\$line = json_encode(\$record, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\\n";
if (@file_put_contents(\$DATA_FILE, \$line, FILE_APPEND | LOCK_EX) === false) {
    fail('Could not save that. Please tell the Riff team.', 500);
}

http_response_code(201);
echo json_encode(['id' => \$record['id']], JSON_UNESCAPED_UNICODE);
`;

const responsesPhp = `<?php
declare(strict_types=1);

// Reads the responses. Password-protected: the hash lives in config.php.
// ?csv=1 downloads every response as a spreadsheet.
//
// Session-cookie login rather than HTTP basic auth, because shared hosting
// running PHP through CGI/LSAPI often does not populate PHP_AUTH_USER.

session_start();
\$config = require __DIR__ . '/config.php';

\$DATA_FILE = __DIR__ . '/data/responses.jsonl';
\$error = '';

if ((\$_SERVER['REQUEST_METHOD'] ?? '') === 'POST' && isset(\$_POST['password'])) {
    // Fixed small delay on every attempt: makes guessing slow without a store.
    usleep(300000);
    if (password_verify((string)\$_POST['password'], \$config['password_hash'])) {
        session_regenerate_id(true);
        \$_SESSION['feedback_admin'] = true;
        header('Location: ' . strtok(\$_SERVER['REQUEST_URI'] ?? 'responses.php', '?'));
        exit;
    }
    \$error = 'Wrong password.';
}

if (isset(\$_GET['logout'])) {
    session_destroy();
    header('Location: responses.php');
    exit;
}

\$authed = !empty(\$_SESSION['feedback_admin']);

/** The questions, generated from src/lib/feedback-form.ts. Do not hand-edit. */
\$SPEC = ${phpSpec()};

function load_responses(string \$file): array {
    if (!is_readable(\$file)) return [];
    \$out = [];
    foreach (file(\$file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as \$line) {
        \$row = json_decode(\$line, true);
        if (is_array(\$row)) \$out[] = \$row;
    }
    return array_reverse(\$out);   // newest first
}

function answer_text(mixed \$value): string {
    if (\$value === null) return '';
    if (is_array(\$value)) return implode('; ', array_map('strval', \$value));
    return (string)\$value;
}

function h(string \$s): string {
    return htmlspecialchars(\$s, ENT_QUOTES, 'UTF-8');
}

// --- CSV --------------------------------------------------------------------

if (\$authed && isset(\$_GET['csv'])) {
    \$rows = load_responses(\$DATA_FILE);
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="riff-team-feedback-' . gmdate('Y-m-d') . '.csv"');
    \$out = fopen('php://output', 'w');
    echo "\\xEF\\xBB\\xBF";   // BOM, so Excel reads the UTF-8
    \$header = ['Submitted', 'Name', 'Email'];
    foreach (\$SPEC as \$q) \$header[] = \$q['label'];
    fputcsv(\$out, \$header);
    foreach (\$rows as \$r) {
        \$line = [\$r['createdAt'] ?? '', \$r['name'] ?? '', \$r['email'] ?? ''];
        foreach (\$SPEC as \$key => \$q) {
            \$cell = answer_text(\$r['answers'][\$key] ?? null);
            // Stop a spreadsheet treating a pasted answer as a formula.
            if (\$cell !== '' && strpbrk(\$cell[0], '=+-@') !== false) \$cell = "'" . \$cell;
            \$line[] = \$cell;
        }
        fputcsv(\$out, \$line);
    }
    exit;
}

\$responses = \$authed ? load_responses(\$DATA_FILE) : [];

// Average of every rating given, across every response.
\$scores = [];
foreach (\$responses as \$r) {
    foreach (\$SPEC as \$key => \$q) {
        if (\$q['type'] === 'rating' && isset(\$r['answers'][\$key]) && is_int(\$r['answers'][\$key])) {
            \$scores[] = \$r['answers'][\$key];
        }
    }
}
\$average = \$scores ? array_sum(\$scores) / count(\$scores) : null;
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Team feedback — responses</title>
<style>
${CSS}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(8rem,1fr));gap:.75rem;margin-top:1.25rem}
.stat{background:var(--surface);border:1px solid var(--border);border-radius:.75rem;padding:1rem}
.stat b{display:block;font-size:1.25rem;line-height:1}
.stat span{display:block;font-size:.75rem;color:var(--muted);margin-top:.375rem}
.resp dt{font-size:.75rem;color:var(--muted)}
.resp dd{margin:.125rem 0 0;font-size:.875rem;white-space:pre-wrap}
.resp dl>div+div{margin-top:.75rem}
.rhead{display:flex;justify-content:space-between;gap:.75rem;flex-wrap:wrap;margin-bottom:1rem}
.chip{display:inline-flex;align-items:center;border-radius:999px;border:1px solid var(--brand);
  color:var(--brand);background:var(--surface-2);padding:.125rem .5rem;font-size:.6875rem;font-weight:500}
a{color:var(--accent)}
</style>
</head>
<body>
<main>
<?php if (!\$authed): ?>
  <h1>Team feedback</h1>
  <p class="lede">Enter the password to read the responses.</p>
  <form method="post" class="card">
    <label class="block"><span class="fname">Password</span>
      <input type="password" name="password" autocomplete="current-password" autofocus required></label>
    <?php if (\$error !== ''): ?><p class="err"><?= h(\$error) ?></p><?php endif; ?>
    <div class="actions"><button type="submit" class="btn btn-primary">Unlock</button></div>
  </form>
<?php else: ?>
  <div class="rhead">
    <div>
      <h1>Team feedback</h1>
      <p class="lede">Responses to the form at <a href="./">this address</a>.</p>
    </div>
    <div class="actions" style="margin:0">
      <a class="btn btn-ghost" href="?csv=1">Export CSV</a>
      <button type="button" class="btn btn-ghost" onclick="window.print()">Save as PDF</button>
      <a class="btn btn-ghost" href="?logout=1">Log out</a>
    </div>
  </div>

  <div class="stats">
    <div class="stat"><b><?= count(\$responses) ?></b><span>Responses</span></div>
    <div class="stat"><b><?= \$average === null ? '—' : number_format(\$average, 1) . ' / 5' ?></b><span>Average of all ratings</span></div>
    <div class="stat"><b><?= \$responses ? h(substr((string)(\$responses[0]['createdAt'] ?? ''), 0, 10)) : '—' ?></b><span>Most recent</span></div>
  </div>

  <?php if (!\$responses): ?>
    <div class="card done">
      <p class="lede">No feedback yet. Share the form link with your team and their responses will appear here.</p>
    </div>
  <?php endif; ?>

  <?php foreach (\$responses as \$r): ?>
    <?php
      \$rowScores = [];
      foreach (\$SPEC as \$key => \$q) {
          if (\$q['type'] === 'rating' && isset(\$r['answers'][\$key]) && is_int(\$r['answers'][\$key])) {
              \$rowScores[] = \$r['answers'][\$key];
          }
      }
      \$rowAvg = \$rowScores ? array_sum(\$rowScores) / count(\$rowScores) : null;
    ?>
    <article class="card resp">
      <header class="rhead">
        <div>
          <strong><?= h((string)(\$r['name'] ?? '')) ?></strong>
          <?php if (!empty(\$r['email'])): ?>
            <div><a href="mailto:<?= h((string)\$r['email']) ?>"><?= h((string)\$r['email']) ?></a></div>
          <?php endif; ?>
        </div>
        <div>
          <?php if (\$rowAvg !== null): ?><span class="chip"><?= number_format(\$rowAvg, 1) ?> / 5 avg</span><?php endif; ?>
          <span class="note"><?= h(str_replace('T', ' ', substr((string)(\$r['createdAt'] ?? ''), 0, 16))) ?> UTC</span>
        </div>
      </header>
      <dl>
        <?php foreach (\$SPEC as \$key => \$q): ?>
          <?php if (!isset(\$r['answers'][\$key])) continue; ?>
          <div>
            <dt><?= h(\$q['label']) ?></dt>
            <dd><?= h(answer_text(\$r['answers'][\$key])) . (\$q['type'] === 'rating' ? ' / 5' : '') ?></dd>
          </div>
        <?php endforeach; ?>
      </dl>
    </article>
  <?php endforeach; ?>
<?php endif; ?>
</main>
</body>
</html>
`;

// A random password per build. Printed once by this script; only the hash is
// written to disk, so the password cannot be recovered from the server.
const viewerPassword = randomBytes(9).toString("base64url");

const htaccess = `# This folder is self-contained: it serves the feedback form and nothing else.
# Nothing here affects any other directory on the account.

# The responses must never be fetchable over the web.
<FilesMatch "\\.(jsonl|json)$">
  Require all denied
  <IfModule !mod_authz_core.c>
    Order allow,deny
    Deny from all
  </IfModule>
</FilesMatch>

# The viewer password hash is not a secret URL away from being public.
<Files "config.php">
  Require all denied
  <IfModule !mod_authz_core.c>
    Order allow,deny
    Deny from all
  </IfModule>
</Files>

# Keep the form out of search results — it is for the team, not the public.
<IfModule mod_headers.c>
  Header set X-Robots-Tag "noindex, nofollow"
</IfModule>
`;

const dataHtaccess = `Require all denied
<IfModule !mod_authz_core.c>
  Order allow,deny
  Deny from all
</IfModule>
`;

/* ----------------------------------------------------------------- write -- */

mkdirSync(join(ROOT, "data"), { recursive: true });
writeFileSync(join(ROOT, "index.html"), indexHtml, "utf8");
writeFileSync(join(ROOT, "submit.php"), submitPhp, "utf8");
writeFileSync(join(ROOT, "responses.php"), responsesPhp, "utf8");
writeFileSync(join(ROOT, ".htaccess"), htaccess, "utf8");
writeFileSync(join(ROOT, "data", ".htaccess"), dataHtaccess, "utf8");

// config.php is written only if missing, so regenerating never silently
// changes the password of a folder that is already deployed.
const configPath = join(ROOT, "config.php");
let passwordNote = "unchanged (config.php already existed)";
if (!existsSync(configPath)) {
  // bcrypt, so PHP's password_verify() accepts it. bcryptjs emits the $2a$
  // prefix and PHP writes $2y$; the two are the same algorithm and the same
  // output, and relabelling the prefix is the standard way to hand a hash
  // between the two runtimes.
  const hash = bcrypt.hashSync(viewerPassword, 12).replace(/^\$2[ab]\$/, "$2y$");
  writeFileSync(
    configPath,
    `<?php
// Viewer password for responses.php — this is a bcrypt hash, not the password,
// so nothing on the server can reveal it. To change the password, replace the
// hash with the output of:
//   php -r 'echo password_hash("your new password", PASSWORD_DEFAULT), "\\n";'
// Generated ${new Date().toISOString().slice(0, 10)}.
return [
    'password_hash' => ${phpStr(hash)},
];
`,
    "utf8",
  );
  passwordNote = viewerPassword;
}

console.log(`Wrote ${ROOT}`);
console.log(`  form posts to: ${ENDPOINT}`);
console.log(`  viewer password: ${passwordNote}`);
