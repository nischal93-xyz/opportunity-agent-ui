import { Menu, Moon, Search, Sun } from "lucide-react";
import { lazy, Suspense, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useTheme } from "@/components/theme-provider";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import type { ChatProfile, ChatTurn } from "./core/agent/events.ts";
import { opportunityCitation, universityCitation, type Citation } from "./core/citations.ts";
import { localIsoDate } from "./core/dates.ts";
import { withStatus } from "./core/opportunities.ts";
import Composer, { type ComposerHandle } from "./ui/components/Composer.tsx";
import EmptyState from "./ui/components/EmptyState.tsx";
import ErrorBoundary from "./ui/components/ErrorBoundary.tsx";
import Message from "./ui/components/Message.tsx";
import Shortcut from "./ui/components/Shortcut.tsx";
import Sidebar from "./ui/components/Sidebar.tsx";
import SourceDrawer from "./ui/components/SourceDrawer.tsx";
import type { PaletteItem } from "./ui/components/CommandPalette.tsx";
import { chatStream, detectBackend, loadLocal, parseResumeFile, type Backend, type LocalData } from "./ui/lib/engine.ts";
import { navigate, pathFor, setParams, useLocation, type ExploreTab } from "./ui/lib/router.ts";
import {
  loadConversations, loadProfile, saveConversations, saveProfile, titleFrom, uid, type Conversation, type UiMessage,
} from "./ui/lib/store.ts";

const CommandPalette = lazy(() => import("./ui/components/CommandPalette.tsx"));
const Explorer = lazy(() => import("./ui/components/Explorer.tsx"));
const ProfileDialog = lazy(() => import("./ui/components/ProfileDialog.tsx"));

function resolveRecord(id: string, data: LocalData | null, today: string): Citation | null {
  if (!data) return null;
  if (id.startsWith("O:")) {
    const o = data.opps.get(id);
    return o ? opportunityCitation(withStatus(o, today)) : null;
  }
  const u = data.unis.get(id);
  return u ? universityCitation(u) : null;
}

export default function App() {
  const loc = useLocation();
  const { route, params } = loc;
  const desktop = useMediaQuery("(min-width: 768px)");
  const { resolved, toggle: toggleTheme } = useTheme();
  const dark = resolved === "dark";
  const today = localIsoDate();

  const [backend, setBackend] = useState<Backend | null>(null);
  const [data, setData] = useState<LocalData | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [streamingId, setStreamingId] = useState<string | null>(null);
  /** Citation objects seen in answers, so a chip opens instantly even before data loads. */
  const [seen, setSeen] = useState<Record<string, Citation>>({});
  const [palette, setPalette] = useState(false);
  const [paletteLoaded, setPaletteLoaded] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sidebarDesktop, setSidebarDesktop] = useState(true);
  const [sidebarMobile, setSidebarMobile] = useState(false);
  const [profile, setProfile] = useState<ChatProfile>(() => loadProfile());
  const [banner, setBanner] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const composer = useRef<ComposerHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const asked = useRef<string | null>(null);

  const sidebarOpen = desktop ? sidebarDesktop : sidebarMobile;
  const setSidebarOpen = (o: boolean) => (desktop ? setSidebarDesktop(o) : setSidebarMobile(o));

  useEffect(() => {
    detectBackend().then(setBackend);
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 300));
    idle(() => loadLocal().then(setData));
  }, []);

  useEffect(() => saveConversations(conversations), [conversations]);

  const activeId = route.view === "chat" ? route.conversation : null;
  const active = conversations.find((c) => c.id === activeId) ?? null;
  const missingChat = route.view === "chat" && activeId !== null && !active;
  const messages = useMemo(() => active?.messages ?? [], [active]);

  // Source record from the URL (?record=U206084), so a record view can be shared.
  const recordId = params.get("record");
  const citation = recordId ? (seen[recordId] ?? resolveRecord(recordId, data, today)) : null;
  const openCitation = (c: Citation) => {
    setSeen((s) => (s[c.id] ? s : { ...s, [c.id]: c }));
    setParams({ record: c.id }, { replace: false });
  };
  const closeCitation = () => setParams({ record: null });

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const patch = (convId: string, msgId: string, f: (m: UiMessage) => UiMessage) =>
    setConversations((list) => list.map((c) => (c.id !== convId ? c : { ...c, updatedAt: Date.now(), messages: c.messages.map((m) => (m.id === msgId ? f(m) : m)) })));

  const run = async (convId: string, history: UiMessage[], prof: ChatProfile) => {
    const b = backend ?? (await detectBackend());
    if (!backend) setBackend(b);
    const msgId = uid();
    setConversations((list) => list.map((c) => (c.id === convId ? { ...c, messages: [...history, { id: msgId, role: "assistant", content: "" }] } : c)));
    setStreamingId(msgId);
    stick.current = true;
    const ctrl = new AbortController();
    abort.current = ctrl;
    const turns: ChatTurn[] = history.filter((m) => !m.error && m.content).map((m) => ({ role: m.role, content: m.content })).slice(-20);
    try {
      for await (const e of chatStream(b, turns, prof, ctrl.signal)) {
        if (ctrl.signal.aborted) break;
        if (e.type === "meta") patch(convId, msgId, (m) => ({ ...m, mode: e.mode, model: e.model, notice: e.notice }));
        else if (e.type === "tool") patch(convId, msgId, (m) => ({ ...m, tools: [...(m.tools ?? []), { name: e.name, args: e.args }] }));
        else if (e.type === "citations") patch(convId, msgId, (m) => ({ ...m, citations: e.citations }));
        else if (e.type === "token") patch(convId, msgId, (m) => ({ ...m, content: m.content + e.text }));
        else if (e.type === "verify") patch(convId, msgId, (m) => ({ ...m, verify: { ok: e.ok, issues: e.issues, checked: e.checked } }));
        else if (e.type === "error") patch(convId, msgId, (m) => ({ ...m, error: e.message }));
      }
    } catch (err) {
      if (!ctrl.signal.aborted) patch(convId, msgId, (m) => ({ ...m, error: err instanceof Error ? err.message : "Something went wrong." }));
    } finally {
      setStreamingId(null);
      abort.current = null;
    }
  };

  const send = (text: string, prof: ChatProfile = profile) => {
    if (streamingId) return;
    const user: UiMessage = { id: uid(), role: "user", content: text };
    let convId = route.view === "chat" ? route.conversation : null;
    let history: UiMessage[];
    if (!convId || !conversations.some((c) => c.id === convId)) {
      convId = uid();
      history = [user];
      const conv: Conversation = { id: convId, title: titleFrom(text), messages: history, updatedAt: Date.now() };
      setConversations((l) => [conv, ...l]);
      navigate(pathFor({ view: "chat", conversation: convId }));
    } else {
      history = [...(conversations.find((c) => c.id === convId)?.messages ?? []), user];
      setConversations((l) => l.map((c) => (c.id === convId ? { ...c, messages: history } : c)));
      if (route.view !== "chat") navigate(pathFor({ view: "chat", conversation: convId }));
    }
    setSidebarMobile(false);
    void run(convId, history, prof);
  };

  // /?ask=... starts a chat with that question (shareable starting point).
  const sendAsk = useEffectEvent((ask: string) => send(ask));
  const askParam = route.view === "chat" && !route.conversation ? params.get("ask") : null;
  useEffect(() => {
    if (!askParam || asked.current === askParam) return;
    asked.current = askParam;
    navigate("/", { replace: true });
    sendAsk(askParam.slice(0, 4000));
  }, [askParam]);

  const regenerate = () => {
    if (!active || streamingId) return;
    const msgs = active.messages;
    const lastUser = msgs.map((m) => m.role).lastIndexOf("user");
    if (lastUser < 0) return;
    void run(active.id, msgs.slice(0, lastUser + 1), profile);
  };

  const newChat = () => {
    abort.current?.abort();
    navigate("/");
    setSidebarMobile(false);
    setTimeout(() => composer.current?.focus(), 0);
  };

  const explore = (tab: ExploreTab) => {
    navigate(pathFor({ view: "explore", tab }));
    setSidebarMobile(false);
  };

  const onUpload = () => fileInput.current?.click();
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBanner("Reading your resume…");
    try {
      const b = backend ?? (await detectBackend());
      const resume = await parseResumeFile(f, b);
      const next = { ...profile, resume, international: profile.international ?? resume.international ?? undefined };
      setProfile(next);
      saveProfile(next);
      setBanner(null);
      send("Match my resume to opportunities and rank the best programs for me", next);
    } catch (e) {
      setBanner(e instanceof Error ? e.message : "Could not read that file.");
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const openPalette = () => { setPaletteLoaded(true); setPalette(true); };
  const onPalette = (it: PaletteItem) => {
    setPalette(false);
    if (it.kind === "university") openCitation(universityCitation(it.u));
    else if (it.kind === "opportunity") openCitation(opportunityCitation(withStatus(it.o, today)));
    else if (it.kind === "chat") navigate(pathFor({ view: "chat", conversation: it.conv.id }));
    else if (it.id === "new") newChat();
    else if (it.id === "theme") toggleTheme();
    else if (it.id === "explore") explore("universities");
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if (mod && key === "k") { e.preventDefault(); setPaletteLoaded(true); setPalette((p) => !p); }
    else if (mod && e.shiftKey && key === "o") { e.preventDefault(); newChat(); }
    else if (mod && e.key === "\\") { e.preventDefault(); setSidebarOpen(!sidebarOpen); }
    else if (e.key === "/" && !mod && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || (e.target as HTMLElement | null)?.isContentEditable)) {
      e.preventDefault();
      composer.current?.focus();
    }
  });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const mode = !backend ? null : backend.kind === "local" ? "local" : backend.mode;
  const modeLabel = mode === null ? "Connecting" : mode === "local" ? "In-browser search" : mode === "llm" ? "Live AI" : "Grounded search";
  const modeTitle = mode === null ? "Checking the server…" : mode === "local"
    ? "No server here, so answers are built in your browser from the same verified data."
    : mode === "llm" && backend?.kind === "api" ? `Groq ${backend.model}, grounded by tools and a fact checker.` : "No AI key is configured on this server, so answers come from the built-in grounded search over the same data.";

  const title = route.view === "explore" ? "Explorer" : active?.title ?? null;

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <Sidebar
        open={sidebarOpen}
        onOpenChange={setSidebarOpen}
        conversations={conversations}
        activeId={activeId}
        activeTab={route.view === "explore" ? route.tab : null}
        onNew={newChat}
        onSelect={(id) => { navigate(pathFor({ view: "chat", conversation: id })); setSidebarMobile(false); }}
        onDelete={(id) => { setConversations((l) => l.filter((c) => c.id !== id)); if (id === activeId) navigate("/"); }}
        onExplore={explore}
        onResume={onUpload}
        onProfile={() => setProfileOpen(true)}
        resumeLoaded={Boolean(profile.resume)}
        dataRelease={data?.unis.meta.data_release ?? null}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3 sm:px-4">
          {!sidebarOpen && (
            <Button variant="ghost" size="icon" className="size-8" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar">
              <Menu />
            </Button>
          )}
          <div className="min-w-0 flex-1 truncate text-sm font-medium">
            {title ?? <span className="text-muted-foreground">OpportunityAgent</span>}
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="outline" className="hidden gap-1.5 font-normal text-muted-foreground sm:inline-flex" data-testid="mode-badge" tabIndex={0}>
                <span className={cn("size-1.5 rounded-full", mode === "llm" ? "bg-success" : "bg-muted-foreground")} aria-hidden />
                {modeLabel}
              </Badge>
            </TooltipTrigger>
            <TooltipContent className="max-w-64">{modeTitle}</TooltipContent>
          </Tooltip>
          <Button variant="outline" size="sm" className="gap-2 text-muted-foreground" onClick={openPalette} aria-label="Search (command palette)" data-testid="open-palette">
            <Search />
            <span className="hidden lg:inline">Search</span>
            <Shortcut keys={["mod", "K"]} />
          </Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8" onClick={toggleTheme} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} data-testid="theme-toggle">
                {dark ? <Sun /> : <Moon />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{dark ? "Light mode" : "Dark mode"}</TooltipContent>
          </Tooltip>
        </header>

        <ErrorBoundary label={route.view === "explore" ? "The explorer" : "The chat"}>
          {route.view === "explore" ? (
            <div className="flex-1 overflow-y-auto">
              <Suspense fallback={<div className="mx-auto max-w-5xl space-y-3 p-6"><Skeleton className="h-8 w-48" /><Skeleton className="h-9 w-full" /></div>}>
                <Explorer
                  data={data}
                  tab={route.tab}
                  params={params}
                  today={today}
                  onTab={explore}
                  onOpen={openCitation}
                  onBack={() => navigate("/")}
                />
              </Suspense>
            </div>
          ) : (
            <>
              <div
                ref={scroller}
                onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}
                className="flex flex-1 flex-col overflow-y-auto"
              >
                {messages.length === 0 ? (
                  <EmptyState
                    onPick={(p) => send(p)}
                    onUpload={onUpload}
                    name={profile.name}
                    missingChat={missingChat}
                    stats={data ? { universities: data.unis.size, opportunities: data.opps.all.length } : null}
                  />
                ) : (
                  <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8 sm:px-6" aria-live="polite">
                    {messages.map((m, i) => (
                      <Message key={m.id} m={m} streaming={m.id === streamingId} isLast={i === messages.length - 1 && m.role === "assistant"} onCite={openCitation} onRegenerate={regenerate} />
                    ))}
                  </div>
                )}
              </div>
              {banner && (
                <div className="mx-auto mb-2 w-full max-w-3xl px-4 sm:px-6">
                  <Alert role="status">
                    <AlertDescription className="flex items-center justify-between gap-3">
                      <span>{banner}</span>
                      <Button variant="ghost" size="sm" onClick={() => setBanner(null)}>Dismiss</Button>
                    </AlertDescription>
                  </Alert>
                </div>
              )}
              <Composer ref={composer} busy={Boolean(streamingId)} onSend={(t) => send(t)} onStop={() => abort.current?.abort()} onUpload={onUpload} resumeLoaded={Boolean(profile.resume)} />
            </>
          )}
        </ErrorBoundary>
      </main>

      <SourceDrawer
        citation={citation}
        onClose={closeCitation}
        onAsk={(c) => { setParams({ record: null }); send(c.kind === "university" ? `Tell me about ${c.title}` : `Tell me about the ${c.title}`); }}
      />
      {paletteLoaded && (
        <Suspense fallback={null}>
          <CommandPalette open={palette} onOpenChange={setPalette} data={data} conversations={conversations} onPick={onPalette} />
        </Suspense>
      )}
      {profileOpen && (
        <Suspense fallback={null}>
          <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} profile={profile} onSave={(p) => { setProfile(p); saveProfile(p); setProfileOpen(false); }} />
        </Suspense>
      )}
      <input ref={fileInput} type="file" accept=".pdf,.txt,.md,application/pdf,text/plain" className="hidden" data-testid="resume-input" onChange={(e) => onFile(e.target.files?.[0])} />
    </div>
  );
}
