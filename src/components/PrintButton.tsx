"use client";

// "Save as PDF" = the browser's own print dialog, which every browser can write
// to a PDF. No PDF library, no server render, and what you get is exactly what
// the @media print rules in globals.css lay out.

export function PrintButton({ label = "Save as PDF" }: { label?: string }) {
  return (
    <button type="button" className="btn btn-ghost print-hide" onClick={() => window.print()}>
      {label}
    </button>
  );
}
