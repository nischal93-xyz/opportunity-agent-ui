import { ArrowLeft, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { opportunityCitation, universityCitation, type Citation } from "../../core/citations.ts";
import { longDate } from "../../core/dates.ts";
import { requiresUsStatus } from "../../core/opportunities.ts";
import { displayName, fmtPct, fmtUsd, STATES } from "../../core/text.ts";
import type { OpportunityType } from "../../core/types.ts";
import type { SortKey } from "../../core/universities.ts";
import type { LocalData } from "../lib/engine.ts";
import { EXPLORE_TABS, setParams, type ExploreTab } from "../lib/router.ts";
import ScopeBadge from "./ScopeBadge.tsx";
import StatusBadge from "./StatusBadge.tsx";

interface Props {
  data: LocalData | null;
  tab: ExploreTab;
  params: URLSearchParams;
  today: string;
  onTab: (t: ExploreTab) => void;
  onOpen: (c: Citation) => void;
  onBack: () => void;
}

const TAB_LABEL: Record<ExploreTab, string> = {
  universities: "Universities",
  scholarships: "Scholarships",
  internships: "Internships",
  research: "Research",
};
const TAB_TYPE: Record<Exclude<ExploreTab, "universities">, OpportunityType> = {
  scholarships: "scholarship",
  internships: "internship",
  research: "research",
};

const SORTS: { value: SortKey; label: string }[] = [
  { value: "size", label: "Largest" },
  { value: "tuition", label: "Lowest tuition" },
  { value: "net_price", label: "Lowest net price" },
  { value: "selectivity", label: "Most selective" },
  { value: "grad_rate", label: "Graduation rate" },
  { value: "earnings", label: "Earnings" },
  { value: "value", label: "Earnings per $ of net price" },
  { value: "intl_share", label: "Most international" },
];
const SORT_KEYS = SORTS.map((s) => s.value) as string[];

/**
 * Instant Explorer: read-only search over the whole snapshot, entirely in the browser.
 * Every filter lives in the URL, so a filtered view can be bookmarked and shared.
 */
export default function Explorer({ data, tab, params, today, onTab, onOpen, onBack }: Props) {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6" data-testid="explorer">
      <Button variant="ghost" size="sm" className="-ml-2 mb-3 text-muted-foreground" onClick={onBack}>
        <ArrowLeft /> Back to chat
      </Button>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Explorer</h1>
          <p className="mt-1 text-sm text-muted-foreground">Browse the data directly. Works without the chat, and without a connection once loaded.</p>
        </div>
      </div>
      <Tabs value={tab} onValueChange={(v) => onTab(v as ExploreTab)} className="mt-5">
        <TabsList className="grid w-full grid-cols-4 sm:inline-flex sm:w-fit" data-testid="explorer-tabs">
          {EXPLORE_TABS.map((t) => (
            <TabsTrigger key={t} value={t} className="min-w-0 px-1 text-xs sm:flex-none sm:px-2 sm:text-sm">{TAB_LABEL[t]}</TabsTrigger>
          ))}
        </TabsList>
        {EXPLORE_TABS.map((t) => (
          <TabsContent key={t} value={t}>
            {t !== tab ? null : !data ? (
              <div className="mt-4 space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
            ) : t === "universities" ? (
              <UniversityTable data={data} params={params} onOpen={onOpen} />
            ) : (
              <OpportunityList data={data} type={TAB_TYPE[t]} params={params} today={today} onOpen={onOpen} />
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function UniversityTable({ data, params, onOpen }: { data: LocalData; params: URLSearchParams; onOpen: (c: Citation) => void }) {
  const q = params.get("q") ?? "";
  const stateParam = (params.get("state") ?? "").toUpperCase();
  const state = stateParam in STATES ? stateParam : "";
  const control = ["public", "private_nonprofit"].includes(params.get("control") ?? "") ? (params.get("control") as "public" | "private_nonprofit") : "";
  const maxRaw = (params.get("maxTuition") ?? "").replace(/\D/g, "");
  const inState = params.get("inState") === "1";
  const sortParam = params.get("sort") ?? "size";
  const sort = (SORT_KEYS.includes(sortParam) ? sortParam : "size") as SortKey;
  const [limit, setLimit] = useState(50);

  const r = useMemo(
    () => data.unis.search({
      q: q || undefined, state: state || undefined, control: control || undefined,
      max_tuition: maxRaw ? Number(maxRaw) : undefined, in_state: inState, sort: q && sort === "size" ? "relevance" : sort, limit,
    }),
    [data, q, state, control, maxRaw, inState, sort, limit],
  );

  return (
    <div className="mt-4">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setParams({ q: e.target.value })}
            placeholder="Search by name, nickname or city"
            className="pl-8"
            aria-label="Search universities"
            data-testid="explorer-search"
          />
        </div>
        <Select value={state || "all"} onValueChange={(v) => setParams({ state: v === "all" ? null : v })}>
          <SelectTrigger className="w-full" aria-label="State" data-testid="filter-state"><SelectValue /></SelectTrigger>
          <SelectContent className="max-h-72">
            <SelectItem value="all">All states</SelectItem>
            {Object.entries(STATES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={control || "all"} onValueChange={(v) => setParams({ control: v === "all" ? null : v })}>
          <SelectTrigger className="w-full" aria-label="Public or private" data-testid="filter-control"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any type</SelectItem>
            <SelectItem value="public">Public</SelectItem>
            <SelectItem value="private_nonprofit">Private nonprofit</SelectItem>
          </SelectContent>
        </Select>
        <Input
          value={maxRaw}
          onChange={(e) => setParams({ maxTuition: e.target.value.replace(/\D/g, "") })}
          placeholder="Max tuition ($)"
          inputMode="numeric"
          aria-label="Maximum tuition in dollars"
          data-testid="filter-max-tuition"
        />
        <Select value={sort} onValueChange={(v) => setParams({ sort: v === "size" ? null : v })}>
          <SelectTrigger className="w-full" aria-label="Sort by" data-testid="filter-sort"><SelectValue /></SelectTrigger>
          <SelectContent>
            {SORTS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Switch id="in-state" checked={inState} onCheckedChange={(v) => setParams({ inState: v ? "1" : null })} data-testid="filter-in-state" />
          <Label htmlFor="in-state" className="font-normal text-muted-foreground">Use in-state tuition</Label>
        </div>
        <span className="text-xs text-muted-foreground" data-testid="explorer-count">{r.total.toLocaleString("en-US")} universities</span>
      </div>
      <div className="mt-3 overflow-hidden rounded-lg border">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="pl-4">University</TableHead>
              <TableHead className="hidden text-right sm:table-cell">{inState ? "In-state" : "Out-of-state"}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Net price</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Admit</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Grad</TableHead>
              <TableHead className="hidden pr-4 text-right sm:table-cell">Earnings</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {r.results.map((u) => {
              const t = inState ? u.tuition_in_state : u.tuition_out_state;
              const open = () => onOpen(universityCitation(u));
              return (
                <TableRow
                  key={u.id}
                  className="cursor-pointer"
                  onClick={open}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } }}
                  tabIndex={0}
                  aria-label={`Open ${displayName(u.name)}`}
                  data-testid="explorer-row"
                >
                  <TableCell className="pl-4">
                    <div className="font-medium">{displayName(u.name)}</div>
                    <div className="text-xs text-muted-foreground">{u.city}, {u.state} · {u.control === "public" ? "Public" : "Private"}</div>
                    <div className="mt-1 text-xs whitespace-normal text-muted-foreground tabular-nums sm:hidden">
                      {inState ? "In-state" : "Out-of-state"} {t === null ? "–" : fmtUsd(t)} · Net {u.net_price === null ? "–" : fmtUsd(u.net_price)} · Grad {u.grad_rate === null ? "–" : fmtPct(u.grad_rate)}
                    </div>
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{t === null ? "–" : fmtUsd(t)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{u.net_price === null ? "–" : fmtUsd(u.net_price)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{u.admission_rate === null ? "–" : fmtPct(u.admission_rate)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{u.grad_rate === null ? "–" : fmtPct(u.grad_rate)}</TableCell>
                  <TableCell className="hidden pr-4 text-right tabular-nums sm:table-cell">{u.median_earnings_10y === null ? "–" : fmtUsd(u.median_earnings_10y)}</TableCell>
                </TableRow>
              );
            })}
            {r.results.length === 0 && (
              <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">No universities match these filters.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {r.total > r.results.length && (
        <Button variant="outline" className="mt-4 w-full" onClick={() => setLimit((l) => l + 100)}>
          Show more ({(r.total - r.results.length).toLocaleString("en-US")} left)
        </Button>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        Source: U.S. Department of Education College Scorecard, release {longDate(data.unis.meta.data_release)}. A dash means the school didn't report it.
      </p>
    </div>
  );
}

function OpportunityList({ data, type, params, today, onOpen }: { data: LocalData; type: OpportunityType; params: URLSearchParams; today: string; onOpen: (c: Citation) => void }) {
  const intl = params.get("intl") === "1";
  const showClosed = params.get("closed") === "1";
  const list = data.opps.search({ type, include_expired: showClosed, international: intl, limit: 100 }, today).results;
  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <div className="flex items-center gap-2">
          <Switch id="intl" checked={intl} onCheckedChange={(v) => setParams({ intl: v ? "1" : null })} />
          <Label htmlFor="intl" className="font-normal text-muted-foreground">Open to international students</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="closed" checked={showClosed} onCheckedChange={(v) => setParams({ closed: v ? "1" : null })} />
          <Label htmlFor="closed" className="font-normal text-muted-foreground">Show closed</Label>
        </div>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {list.length === 0 && <p className="text-sm text-muted-foreground">Nothing verified matches these filters yet.</p>}
        {list.map((o) => (
          <Card
            key={o.id}
            role="button"
            tabIndex={0}
            onClick={() => onOpen(opportunityCitation(o))}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(opportunityCitation(o)); } }}
            className="cursor-pointer gap-3 py-4 transition-colors outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            data-testid="opportunity-card"
          >
            <CardHeader className="gap-2 px-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge o={o} />
                <ScopeBadge scope={o.scope} />
              </div>
              <CardTitle className="leading-snug">{o.title}</CardTitle>
              <CardDescription>{o.organization}</CardDescription>
            </CardHeader>
            {(o.amount || requiresUsStatus(o)) && (
              <CardContent className="space-y-1 px-4 text-sm">
                {o.amount && <div>{o.amount}</div>}
                {requiresUsStatus(o) && <Badge variant="outline" className="text-warning">{o.citizenship}</Badge>}
              </CardContent>
            )}
          </Card>
        ))}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Each record was checked against its official page. Open one to see the source and the date it was verified.</p>
    </div>
  );
}
