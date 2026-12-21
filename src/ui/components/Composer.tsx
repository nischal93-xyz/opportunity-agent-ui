import { ArrowUp, Paperclip, Square } from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useMediaQuery } from "@/hooks/use-media-query";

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
  const wide = useMediaQuery("(min-width: 640px)");
  const ta = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({ focus: () => ta.current?.focus(), set: (t) => { setText(t); ta.current?.focus(); } }));
  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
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
      <div className="flex items-end gap-1.5 rounded-xl border bg-background p-1.5 shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="relative text-muted-foreground" onClick={onUpload} aria-label="Upload resume (PDF or TXT)">
              <Paperclip />
              {resumeLoaded && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-success" aria-hidden />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{resumeLoaded ? "Resume loaded. Upload another" : "Upload resume (PDF or TXT)"}</TooltipContent>
        </Tooltip>
        <Textarea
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
          placeholder={wide ? "Ask about a university, a scholarship, a deadline…" : "Ask about a school or deadline…"}
          aria-label="Message"
          data-testid="composer"
          className="max-h-[200px] min-h-9 flex-1 resize-none border-0 bg-transparent px-1 py-2 shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
        {busy ? (
          <Button size="icon" onClick={onStop} aria-label="Stop generating">
            <Square className="fill-current" />
          </Button>
        ) : (
          <Button size="icon" onClick={send} disabled={!text.trim()} data-testid="send" aria-label="Send message">
            <ArrowUp />
          </Button>
        )}
      </div>
      <p className="mt-2 text-center text-xs text-muted-foreground">
        Answers come only from College Scorecard data and hand-verified opportunity records. Always confirm deadlines on the official page.
      </p>
    </div>
  );
});

export default Composer;
