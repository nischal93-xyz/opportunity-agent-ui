import { Fragment, type ReactNode } from "react";
import type { Citation } from "../../core/citations.ts";
import { citationOrder, parseBlocks } from "./md-parse.ts";

/**
 * A small markdown renderer for agent answers: paragraphs, **bold**, *italic*, `code`,
 * links, bullet and numbered lists (with indented continuation lines), pipe tables, and
 * [[ID]] citation markers. No HTML is ever injected.
 */
export interface MdProps {
  text: string;
  citations: Citation[];
  onCite: (c: Citation) => void;
  streaming?: boolean;
}

const INLINE = /(\[\[(?:U\d+|O:[a-z0-9-]+)\]\]|\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s)|]+|\*[^*\s][^*]*\*)/g;

function Inline({ text, cites, onCite }: { text: string; cites: Map<string, { n: number; c?: Citation }>; onCite: (c: Citation) => void }) {
  const parts = text.split(INLINE);
  return (
    <>
      {parts.map((p, i) => {
        if (!p) return null;
        const m = p.match(/^\[\[(.+)\]\]$/);
        if (m) {
          const entry = cites.get(m[1]);
          if (!entry?.c) return <sup key={i} className="text-[var(--faint)]">[?]</sup>;
          const c = entry.c;
          return (
            <button
              key={i}
              type="button"
              data-testid="citation-chip"
              onClick={() => onCite(c)}
              title={`${c.title} · ${c.source_label}`}
              className="mx-0.5 inline-flex h-[1.35rem] min-w-[1.35rem] -translate-y-[1px] items-center justify-center rounded-full border border-[var(--line)] bg-[var(--chip)] px-1.5 align-middle font-mono text-[0.68rem] font-medium text-[var(--fg)] transition hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              {entry.n}
            </button>
          );
        }
        if (p.startsWith("**")) return <strong key={i}>{p.slice(2, -2)}</strong>;
        if (p.startsWith("`")) return <code key={i}>{p.slice(1, -1)}</code>;
        const link = p.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
        if (link) return <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a>;
        if (/^https?:\/\//.test(p)) {
          const clean = p.replace(/[.,]$/, "");
          return <Fragment key={i}><a href={clean} target="_blank" rel="noopener noreferrer">{clean.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a>{p.slice(clean.length)}</Fragment>;
        }
        if (/^\*[^*]/.test(p) && p.endsWith("*")) return <em key={i}>{p.slice(1, -1)}</em>;
        return <Fragment key={i}>{p.split("\n").map((s, j, arr) => <Fragment key={j}>{s}{j < arr.length - 1 && <br />}</Fragment>)}</Fragment>;
      })}
    </>
  );
}

export function Markdown({ text, citations, onCite, streaming }: MdProps) {
  // Hide a half-streamed marker such as "[[U2068" until it is complete.
  const safe = streaming ? text.replace(/\[\[[^\]]*$/, "").replace(/\[$/, "") : text;
  const cites = citationOrder(safe, citations);
  const blocks = parseBlocks(safe);
  const nodes: ReactNode[] = blocks.map((b, i) => {
    const last = i === blocks.length - 1 && streaming;
    if (b.kind === "table") {
      const [head, ...body] = b.rows;
      return (
        <div key={i} className="table-wrap scroll-thin">
          <table>
            {head && <thead><tr>{head.map((h, j) => <th key={j}><Inline text={h} cites={cites} onCite={onCite} /></th>)}</tr></thead>}
            <tbody>{body.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}><Inline text={c} cites={cites} onCite={onCite} /></td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    }
    if (b.kind === "ul" || b.kind === "ol") {
      const Tag = b.kind;
      return (
        <Tag key={i} className={last ? "caret-list" : undefined}>
          {b.items.map((it, j) => <li key={j} className={last && j === b.items.length - 1 ? "caret" : undefined}><Inline text={it} cites={cites} onCite={onCite} /></li>)}
        </Tag>
      );
    }
    return <p key={i} className={last ? "caret" : undefined}><Inline text={(b as { text: string }).text} cites={cites} onCite={onCite} /></p>;
  });
  return <div className="prose-oa">{nodes.length ? nodes : streaming ? <p className="caret" /> : null}</div>;
}
