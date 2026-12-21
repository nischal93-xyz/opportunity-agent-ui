import { Command, Menu, Moon, Sun } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChatProfile, ChatTurn } from "./core/agent/events.ts";
import { universityCitation, opportunityCitation, type Citation } from "./core/citations.ts";
import { withStatus, isoToday } from "./core/opportunities.ts";
import Composer, { type ComposerHandle } from "./ui/components/Composer.tsx";
import EmptyState from "./ui/components/EmptyState.tsx";
import ErrorBoundary from "./ui/components/ErrorBoundary.tsx";
import Message from "./ui/components/Message.tsx";
import Sidebar, { type ExploreTab } from "./ui/components/Sidebar.tsx";
import SourceDrawer from "./ui/components/SourceDrawer.tsx";
import type { PaletteItem } from "./ui/components/CommandPalette.tsx";
import { chatStream, detectBackend, loadLocal, parseResumeFile, type Backend, type LocalData } from "./ui/lib/engine.ts";
import {
  loadConversations, loadProfile, saveConversations, saveProfile, titleFrom, uid, type Conversation, type UiMessage,
} from "./ui/lib/store.ts";

const CommandPalette = lazy(() => import("./ui/components/CommandPalette.tsx"));
const Explorer = lazy(() => import("./ui/components/Explorer.tsx"));
const ProfileDialog = lazy(() => import("./ui/components/ProfileDialog.tsx"));

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export default function App() {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [data, setData] = useState<LocalData | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [view, setView] = useState<"chat" | "explore">("chat");
  const [tab, setTab] = useState<ExploreTab>("universities");
  const [citation, setCitation] = useState<Citation | null>(null);
  const [palette, setPalette] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sidebar, setSidebar] = useState(() => typeof window !== "undefined" && window.innerWidth >= 768);
  const [profile, setProfile] = useState<ChatProfile>(() => loadProfile());
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const [banner, setBanner] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const composer = useRef<ComposerHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    detectBackend().then(setBackend);
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 300));
    idle(() => loadLocal().then(setData));
  }, []);

  useEffect(() => saveConversations(conversations), [conversations]);

  const active = conversations.find((c) => c.id === activeId) ?? null;
  const messages = useMemo(() => active?.messages ?? [], [active]);

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const toggleTheme = useCallback(() => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("oa-theme", next ? "dark" : "light");
    setDark(next);
  }, []);

  const patch = (convId: string, msgId: string, f: (m: UiMessage) => UiMessage) =>
    setConversations((list) => list.map((c) => (c.id !== convId ? c : { ...c, updatedAt: Date.now(), messages: c.messages.map((m) => (m.id === msgId ? f(m) : m)) })));

  const run = useCallback(async (convId: string, history: UiMessage[], prof: ChatProfile) => {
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
  }, [backend]);

  const send = useCallback((text: string, prof: ChatProfile = profile) => {
    if (streamingId) return;
    setView("chat");
    const user: UiMessage = { id: uid(), role: "user", content: text };
    let convId = activeId;
    let history: UiMessage[];
    if (!convId || !conversations.some((c) => c.id === convId)) {
      convId = uid();
      history = [user];
      const conv: Conversation = { id: convId, title: titleFrom(text), messages: history, updatedAt: Date.now() };
      setConversations((l) => [conv, ...l]);
      setActiveId(convId);
    } else {
      history = [...(conversations.find((c) => c.id === convId)?.messages ?? []), user];
      setConversations((l) => l.map((c) => (c.id === convId ? { ...c, messages: history } : c)));
    }
    if (window.innerWidth < 768) setSidebar(false);
    void run(convId, history, prof);
  }, [activeId, conversations, profile, run, streamingId]);

  const regenerate = () => {
    if (!active || streamingId) return;
    const msgs = active.messages;
    const lastUser = msgs.map((m) => m.role).lastIndexOf("user");
    if (lastUser < 0) return;
    void run(active.id, msgs.slice(0, lastUser + 1), profile);
  };

  const newChat = useCallback(() => {
    abort.current?.abort();
    setActiveId(null);
    setView("chat");
    setCitation(null);
    setTimeout(() => composer.current?.focus(), 0);
  }, []);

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

  const onPalette = (it: PaletteItem) => {
    setPalette(false);
    if (it.kind === "university") setCitation(universityCitation(it.u));
    else if (it.kind === "opportunity") setCitation(opportunityCitation(withStatus(it.o, isoToday())));
    else if (it.kind === "chat") { setActiveId(it.conv.id); setView("chat"); }
    else if (it.id === "new") newChat();
    else if (it.id === "theme") toggleTheme();
    else if (it.id === "explore") { setTab("universities"); setView("explore"); }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
      else if (mod && e.shiftKey && e.key.toLowerCase() === "o") { e.preventDefault(); newChat(); }
      else if (mod && e.key === "\\") { e.preventDefault(); setSidebar((s) => !s); }
      else if (e.key === "Escape") { setCitation(null); setPalette(false); setProfileOpen(false); }
      else if (e.key === "/" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) {
        e.preventDefault();
        composer.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newChat]);

  const modeLabel = !backend ? "Connecting" : backend.kind === "local" ? "In-browser search" : backend.mode === "llm" ? "Live AI" : "Grounded demo";
  const modeTitle = !backend ? "" : backend.kind === "local"
    ? "No server here, so answers are built in your browser from the same verified data."
    : backend.mode === "llm" ? `Groq ${backend.model}, grounded by tools and a fact checker.` : "No AI key is configured, so answers come from the built-in grounded search.";

  return (
    <div className="grain flex h-full overflow-hidden">
      <Sidebar
        open={sidebar}
        conversations={conversations}
        activeId={view === "chat" ? activeId : null}
        onNew={newChat}
        onSelect={(id) => { setActiveId(id); setView("chat"); if (window.innerWidth < 768) setSidebar(false); }}
        onDelete={(id) => { setConversations((l) => l.filter((c) => c.id !== id)); if (id === activeId) setActiveId(null); }}
        onExplore={(t) => { setTab(t); setView("explore"); if (window.innerWidth < 768) setSidebar(false); }}
        onResume={onUpload}
        onProfile={() => setProfileOpen(true)}
        onClose={() => setSidebar(false)}
        resumeLoaded={Boolean(profile.resume)}
        dataRelease={data?.unis.meta.data_release ?? null}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--line-soft)] px-3 sm:px-5">
          {!sidebar && (
            <button onClick={() => setSidebar(true)} className="rounded-md p-2 text-[var(--muted)] hover:bg-[var(--surface-2)]" aria-label="Open sidebar">
              <Menu size={18} />
            </button>
          )}
          <div className="min-w-0 flex-1 truncate text-sm text-[var(--muted)]">
            {view === "explore" ? "Explorer" : active?.title ?? <span className="font-display text-lg italic text-[var(--fg)]">OpportunityAgent</span>}
          </div>
          <span title={modeTitle} data-testid="mode-badge" className="hidden items-center gap-1.5 rounded-full border border-[var(--line)] px-2.5 py-1 font-mono text-[0.62rem] uppercase tracking-[0.14em] text-[var(--muted)] sm:inline-flex">
            <span className={`h-1.5 w-1.5 rounded-full ${backend?.kind === "api" && backend.mode === "llm" ? "bg-[var(--ok)]" : "bg-[var(--sky)]"}`} />
            {modeLabel}
          </span>
          <button onClick={() => setPalette(true)} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] px-2.5 py-1.5 text-xs text-[var(--muted)] hover:bg-[var(--surface-2)]" aria-label="Open command palette" data-testid="open-palette">
            <Command size={13} /> <span className="hidden sm:inline">{isMac ? "⌘K" : "Ctrl K"}</span>
          </button>
          <button onClick={toggleTheme} className="rounded-full p-2 text-[var(--muted)] hover:bg-[var(--surface-2)]" aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}>
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </header>

        <ErrorBoundary label={view === "explore" ? "The explorer" : "The chat"}>
          {view === "explore" ? (
            <div className="flex-1 overflow-y-auto scroll-thin">
              <Suspense fallback={<div className="p-8"><div className="skeleton h-10 w-1/2" /></div>}>
                <Explorer data={data} tab={tab} onTab={setTab} onOpen={setCitation} onBack={() => setView("chat")} international={Boolean(profile.international)} />
              </Suspense>
            </div>
          ) : (
            <>
              <div
                ref={scroller}
                onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}
                className="flex flex-1 flex-col overflow-y-auto scroll-thin"
              >
                {messages.length === 0 ? (
                  <EmptyState onPick={(p) => send(p)} onUpload={onUpload} name={profile.name} stats={data ? { universities: data.unis.size, opportunities: data.opps.all.length } : null} />
                ) : (
                  <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8 sm:px-6" aria-live="polite">
                    {messages.map((m, i) => (
                      <Message key={m.id} m={m} streaming={m.id === streamingId} isLast={i === messages.length - 1 && m.role === "assistant"} onCite={setCitation} onRegenerate={regenerate} />
                    ))}
                  </div>
                )}
              </div>
              {banner && (
                <div className="mx-auto mb-2 w-full max-w-3xl px-4 sm:px-6">
                  <div className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm" role="status">
                    {banner}
                    <button onClick={() => setBanner(null)} className="text-xs text-[var(--faint)]">Dismiss</button>
                  </div>
                </div>
              )}
              <Composer ref={composer} busy={Boolean(streamingId)} onSend={(t) => send(t)} onStop={() => abort.current?.abort()} onUpload={onUpload} resumeLoaded={Boolean(profile.resume)} />
            </>
          )}
        </ErrorBoundary>
      </main>

      <SourceDrawer
        citation={citation}
        onClose={() => setCitation(null)}
        onAsk={(c) => { setCitation(null); send(c.kind === "university" ? `Tell me about ${c.title}` : `Tell me about the ${c.title}`); }}
      />
      {palette && (
        <Suspense fallback={null}>
          <CommandPalette data={data} conversations={conversations} onPick={onPalette} onClose={() => setPalette(false)} />
        </Suspense>
      )}
      {profileOpen && (
        <Suspense fallback={null}>
          <ProfileDialog profile={profile} onClose={() => setProfileOpen(false)} onSave={(p) => { setProfile(p); saveProfile(p); setProfileOpen(false); }} />
        </Suspense>
      )}
      <input ref={fileInput} type="file" accept=".pdf,.txt,.md,application/pdf,text/plain" className="hidden" data-testid="resume-input" onChange={(e) => onFile(e.target.files?.[0])} />
    </div>
  );
}
