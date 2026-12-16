// A legal document NexBoard sent, shown as Markdown with raw HTML switched off: the text is
// only ever rendered as React text nodes (headings, paragraphs, lists, bold, links), never
// as HTML. When no version is live, a short "being prepared" note instead.
import * as React from "react";

export interface ShownDocument {
  title: string;
  version: number;
  effective_from: string;
  body: string;
}

/** **bold** and [text](url) inside one line. A link goes only to http(s), mailto or a site path. */
function inline(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<strong key={m.index}>{m[1]}</strong>);
    else if (/^(https?:\/\/|mailto:|\/)/i.test(m[3])) {
      out.push(
        <a key={m.index} href={m[3]} className="text-accent underline" rel="noopener noreferrer">
          {m[2]}
        </a>,
      );
    } else out.push(m[2]);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function blocks(body: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (para.length) out.push(<p key={out.length}>{inline(para.join(" "))}</p>);
    para = [];
    if (list) {
      const items = list.items.map((item, i) => <li key={i}>{inline(item)}</li>);
      out.push(list.ordered ? <ol key={out.length} className="list-decimal pl-6">{items}</ol> : <ul key={out.length} className="list-disc pl-6">{items}</ul>);
    }
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trim();
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (!line) flush();
    else if (heading) {
      flush();
      const level = heading[1].length;
      const Tag = (level === 1 ? "h1" : level === 2 ? "h2" : "h3") as "h1" | "h2" | "h3";
      const size = level === 1 ? "nx-wide font-display text-4xl leading-tight sm:text-5xl" : level === 2 ? "font-display text-xl pt-4" : "text-base";
      out.push(<Tag key={out.length} className={`${size} mt-6 font-semibold text-fg`}>{inline(heading[2])}</Tag>);
    } else if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (para.length || (list && list.ordered !== ordered)) flush();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
    } else {
      if (list) flush();
      para.push(line);
    }
  }
  flush();
  return out;
}

export function LegalDocument({ doc, fallbackTitle }: { doc: ShownDocument | null; fallbackTitle: string }) {
  if (!doc) {
    return (
      <div className="mx-auto max-w-3xl px-4 pb-24 pt-14 sm:px-6 lg:pt-20">
        <h1 className="nx-wide font-display text-4xl font-bold leading-tight text-fg sm:text-5xl">{fallbackTitle}</h1>
        <p className="mt-5 text-lg text-fg-muted">This document is being prepared and will be published here soon.</p>
      </div>
    );
  }
  const date = new Date(doc.effective_from).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Sydney" });
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 pb-24 pt-14 text-base leading-relaxed text-fg-muted sm:px-6 lg:pt-20">
      <p className="text-sm text-fg-subtle">
        Version {doc.version}, in effect from {date}
      </p>
      {blocks(doc.body)}
    </article>
  );
}
