import { Fragment, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Citation } from "../../core/citations.ts";
import ScopeBadge from "../components/ScopeBadge.tsx";
import { citationOrder, parseBlocks } from "./md-parse.ts";

/**
 * A small markdown renderer for agent answers: paragraphs, **bold**, *italic*, `code`,
 * links, bullet and numbered lists (with indented continuation lines), pipe tables, and
 * [[ID]] citation markers. No HTML is ever injected. Tables and chips are shadcn
 * primitives.
 */
export interface MdProps {
  text: string;
  citations: Citation[];
  onCite: (c: Citation) => void;
  streaming?: boolean;
}

type Cites = Map<string, { n: number; c?: Citation }>;

const INLINE = /(\[\[(?:U\d+|O:[a-z0-9-]+)\]\]|\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|<(?:https?:\/\/|www\.)[^\s<>]+>|https?:\/\/[^\s)|<>]+|\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:edu|gov)(?:\/[^\s)|<>]*)?|\*[^*\s][^*]*\*)/g;

function CitationChip({ n, c, onCite }: { n: number; c: Citation; onCite: (c: Citation) => void }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          className="mx-0.5 h-5 w-auto min-w-5 -translate-y-px px-1 align-middle font-mono text-[0.6875rem] tabular-nums"
          onClick={() => onCite(c)}
          aria-label={`Source ${n}: ${c.title}`}
          data-testid="citation-chip"
        >
          {n}
        </Button>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        <div className="font-medium">{c.title}</div>
        <div className="opacity-80">{c.source_label}</div>
      </TooltipContent>
    </Tooltip>
  );
}

function Inline({ text, cites, onCite, badged }: { text: string; cites: Cites; onCite: (c: Citation) => void; badged: Set<string> }) {
  const parts = text.split(INLINE);
  return (
    <>
      {parts.map((p, i) => {
        if (!p) return null;
        const m = p.match(/^\[\[(.+)\]\]$/);
        if (m) {
          const entry = cites.get(m[1]);
          if (!entry?.c) return <sup key={i} className="text-muted-foreground">[?]</sup>;
          const c = entry.c;
          // Opportunities get their scope badge next to the first chip only.
          const showScope = c.kind === "opportunity" && c.scope && !badged.has(c.id);
          if (showScope) badged.add(c.id);
          return (
            <Fragment key={i}>
              <CitationChip n={entry.n} c={c} onCite={onCite} />
              {showScope && <span className="ml-1 inline-flex align-middle"><ScopeBadge scope={c.scope!} /></span>}
            </Fragment>
          );
        }
        // Bold and italic text can hold citation markers, so parse their contents too.
        if (p.startsWith("**")) return <strong key={i}><Inline text={p.slice(2, -2)} cites={cites} onCite={onCite} badged={badged} /></strong>;
        if (p.startsWith("`")) return <code key={i}>{p.slice(1, -1)}</code>;
        const link = p.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
        if (link) return <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a>;
        // Autolinks: <https://site.edu/> or <www.site.edu/>.
        const auto = p.match(/^<((?:https?:\/\/|www\.)[^\s<>]+)>$/);
        if (auto) {
          const href = auto[1].startsWith("www.") ? `https://${auto[1]}` : auto[1];
          return <a key={i} href={href} target="_blank" rel="noopener noreferrer">{auto[1].replace(/^https?:\/\//, "").replace(/\/$/, "")}</a>;
        }
        // Bare school domains such as "umich.edu" or "www.osu.edu/admissions".
        if (/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:edu|gov)(?:\/[^\s)|<>]*)?$/.test(p)) {
          const clean = p.replace(/[.,]$/, "");
          return <Fragment key={i}><a href={`https://${clean}`} target="_blank" rel="noopener noreferrer">{clean.replace(/\/$/, "")}</a>{p.slice(clean.length)}</Fragment>;
        }
        if (/^https?:\/\//.test(p)) {
          const clean = p.replace(/[.,]$/, "");
          return <Fragment key={i}><a href={clean} target="_blank" rel="noopener noreferrer">{clean.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a>{p.slice(clean.length)}</Fragment>;
        }
        if (/^\*[^*]/.test(p) && p.endsWith("*")) return <em key={i}><Inline text={p.slice(1, -1)} cites={cites} onCite={onCite} badged={badged} /></em>;
        return <Fragment key={i}>{p.split("\n").map((s, j, arr) => <Fragment key={j}>{s}{j < arr.length - 1 && <br />}</Fragment>)}</Fragment>;
      })}
    </>
  );
}

export function Markdown({ text, citations, onCite, streaming }: MdProps) {
  // Hide a half-streamed marker such as "[[U2068" until it is complete.
  const cut = streaming ? text.replace(/\[\[[^\]]*$/, "").replace(/\[$/, "") : text;
  // Drop bracket notes that aren't citation markers, e.g. "[[search result shows 0]]".
  const safe = cut.replace(/\s?\[\[(?!(?:U\d+|O:[a-z0-9-]+)\]\])[^\]]*\]\]/g, "");
  const cites = citationOrder(safe, citations);
  const blocks = parseBlocks(safe);
  const badged = new Set<string>();
  const inline = (t: string) => <Inline text={t} cites={cites} onCite={onCite} badged={badged} />;
  const nodes: ReactNode[] = blocks.map((b, i) => {
    const last = i === blocks.length - 1 && streaming;
    if (b.kind === "table") {
      const [head, ...body] = b.rows;
      return (
        <div key={i} className="my-3 overflow-hidden rounded-lg border" data-testid="answer-table">
          <Table>
            {head && (
              <TableHeader className="bg-muted/50">
                <TableRow>{head.map((h, j) => <TableHead key={j} className={j === 0 ? "pl-3" : undefined}>{inline(h)}</TableHead>)}</TableRow>
              </TableHeader>
            )}
            <TableBody>
              {body.map((r, j) => (
                <TableRow key={j}>
                  {r.map((c, k) => (
                    <TableCell key={k} className={k === 0 ? "pl-3 whitespace-normal text-muted-foreground" : "tabular-nums"}>{inline(c)}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      );
    }
    if (b.kind === "ul" || b.kind === "ol") {
      const Tag = b.kind;
      return (
        <Tag key={i}>
          {b.items.map((it, j) => <li key={j} className={last && j === b.items.length - 1 ? "caret" : undefined}>{inline(it)}</li>)}
        </Tag>
      );
    }
    return <p key={i} className={last ? "caret" : undefined}>{inline((b as { text: string }).text)}</p>;
  });
  return <div className="answer">{nodes.length ? nodes : streaming ? <p className="caret" /> : null}</div>;
}
