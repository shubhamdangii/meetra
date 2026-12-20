"use client";

import { useId, useState, type ReactNode } from "react";

export function SettingsInfo({ title, heading: Heading, children, headingId }: {
  title: string;
  heading: "h2" | "h3";
  children: ReactNode;
  headingId?: string;
}) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  return <>
    <div className="settings-info-row">
      <Heading id={headingId}>{title}</Heading>
      <button type="button" className="settings-info" aria-label={`About ${title}`}
        aria-expanded={open} aria-controls={detailId} onClick={() => setOpen(value => !value)}>
        <span aria-hidden="true">i</span>
      </button>
    </div>
    <div id={detailId} className="settings-info-copy" hidden={!open}>{children}</div>
  </>;
}
