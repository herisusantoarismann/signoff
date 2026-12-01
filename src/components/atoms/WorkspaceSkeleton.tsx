import React from "react";

/**
 * Loading state shaped like the review workspace (header, frame rail, canvas, thread list),
 * so the layout does not jump when data arrives. Pulses only when motion is allowed.
 */
export function WorkspaceSkeleton({ label }: { label: string }) {
  const block = "rounded bg-slate-800 motion-safe:animate-pulse";
  return (
    <div className="flex h-[100dvh] flex-col bg-[#0F172A]" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="flex items-center gap-3 border-b border-slate-800 bg-[#111827] px-4 py-3">
        <div className={`${block} h-6 w-6`} />
        <div className={`${block} h-4 w-40`} />
        <div className={`${block} h-7 w-10`} />
        <div className={`${block} h-7 w-10`} />
        <div className={`${block} ml-auto h-9 w-28`} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="flex gap-2 border-b border-slate-800 bg-[#131C2E] p-2.5 lg:w-44 lg:flex-col lg:border-r lg:border-b-0">
          {[0, 1].map((i) => (
            <div key={i} className={`${block} h-20 w-32 shrink-0 lg:w-full`} />
          ))}
        </div>
        <div className="canvas-grid-bg flex flex-1 items-start justify-center p-6 md:p-8">
          <div className={`${block} aspect-[16/10] w-full max-w-3xl`} />
        </div>
        <div className="hidden w-[340px] flex-col gap-3 border-l border-[#DFDFD8] bg-white p-3 md:flex">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-20 rounded border border-[#DFDFD8] bg-[#F3F3EF] motion-safe:animate-pulse"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
