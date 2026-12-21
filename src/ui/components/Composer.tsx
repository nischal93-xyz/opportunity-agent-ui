import { ArrowUp, Paperclip, Square } from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

export interface ComposerHandle {
  focus: () => void;
  set: (text: string) => void;
}

interface Props {
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  onUpload: () => void;
  resumeLoaded: boolean;
}

const Composer = forwardRef<ComposerHandle, Props>(function Composer({ busy, onSend, onStop, onUpload, resumeLoaded }, ref) {
  const [text, setText] = useState("");
  const ta = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({ focus: () => ta.current?.focus(), set: (t) => { setText(t); ta.current?.focus(); } }));
  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(200, el.scrollHeight)}px`;
  }, [text]);
  const send = () => {
    const t = text.trim();
    if (!t || busy) return;
    onSend(t);
    setText("");
  };
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-4 sm:px-6">
      <div className="flex items-end gap-2 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-[0_1px_0_rgba(15,31,46,0.04)] transition focus-within:border-[var(--accent)]">
        <button
          type="button"
          onClick={onUpload}
          className="relative rounded-full p-2.5 text-[var(--muted)] transition hover:bg-[var(--surface-2)] hover:text-[var(--fg)]"
          aria-label="Upload resume (PDF or TXT)"
          title="Upload resume (PDF or TXT)"
        >
          <Paperclip size={18} />
          {resumeLoaded && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--ok)]" />}
        </button>
        <textarea
          ref={ta}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          rows={1}
          placeholder="Ask about a university, a scholarship, a deadline…"
          aria-label="Message"
          data-testid="composer"
          className="max-h-[200px] min-h-[2.5rem] flex-1 resize-none bg-transparent py-2 text-[0.97rem] leading-relaxed text-[var(--fg-strong)] outline-none placeholder:text-[var(--faint)]"
        />
        {busy ? (
          <button onClick={onStop} className="rounded-full bg-[var(--fg)] p-2.5 text-[var(--bg)] transition hover:opacity-85" aria-label="Stop generating">
            <Square size={16} fill="currentColor" />
          </button>
        ) : (
          <button
            onClick={send}
            disabled={!text.trim()}
            data-testid="send"
            className="rounded-full bg-[var(--accent)] p-2.5 text-[var(--accent-fg)] transition hover:opacity-90 disabled:opacity-30"
            aria-label="Send message"
          >
            <ArrowUp size={18} />
          </button>
        )}
      </div>
      <p className="mt-2 text-center text-[0.7rem] text-[var(--faint)]">
        Answers come only from College Scorecard data and hand-verified opportunity records. Always confirm deadlines on the official page.
      </p>
    </div>
  );
});

export default Composer;
