import type { ReactNode } from "react";

/** A button, tab, column or field name, styled so staff can spot it on screen. */
export function Ui({ children }: { children: ReactNode }) {
  return <span className="rounded bg-slate-100 px-1 font-medium text-slate-900">{children}</span>;
}

export function Steps({ children }: { children: ReactNode }) {
  return <ol className="list-decimal space-y-1.5 pl-5">{children}</ol>;
}

export function Bullets({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-5">{children}</ul>;
}

export function Tip({ children }: { children: ReactNode }) {
  return <p className="rounded-control bg-brand-50 p-3 text-slate-700">{children}</p>;
}
