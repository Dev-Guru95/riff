"use client";

// The shareable link to the public form, with a one-tap copy. The URL is built
// on the server from the request host, so it is right on localhost, on Render
// and on riff.soundrig.io without any configuration.

import { useState } from "react";

export function ShareLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    // Fire-and-forget: the clipboard API is unavailable on insecure origins,
    // and the link is selectable text either way.
    navigator.clipboard
      ?.writeText(url)
      .then(() => setCopied(true))
      .catch(() => {});
  }

  return (
    <div className="card p-4 mb-6 print-hide">
      <div className="text-sm font-medium">Share the form</div>
      <p className="text-xs text-[var(--muted)] mt-1">
        Send your team this link — it needs no Riff account.
      </p>
      <div className="flex items-center gap-2 mt-2 flex-wrap">
        <code className="flex-1 min-w-0 text-xs bg-[var(--surface-2)] border border-[var(--border)] rounded-lg px-3 py-2 break-all">
          {url}
        </code>
        <button type="button" className="btn btn-ghost shrink-0" onClick={copy}>
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
    </div>
  );
}
