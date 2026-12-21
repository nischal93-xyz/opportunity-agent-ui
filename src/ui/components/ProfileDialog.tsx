import { X } from "lucide-react";
import { useState } from "react";
import type { ChatProfile } from "../../core/agent/events.ts";
import { STATES } from "../../core/text.ts";

interface Props {
  profile: ChatProfile;
  onSave: (p: ChatProfile) => void;
  onClose: () => void;
}

export default function ProfileDialog({ profile, onSave, onClose }: Props) {
  const [p, setP] = useState<ChatProfile>(profile);
  const field = "w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/30 p-4" onClick={onClose}>
      <div role="dialog" aria-label="About you" className="fade-up w-full max-w-md rounded-3xl border border-[var(--line)] bg-[var(--bg)] p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <div className="label">Optional</div>
            <h2 className="mt-1 font-display text-3xl tracking-tight">About you</h2>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-[var(--surface-2)]" aria-label="Close"><X size={16} /></button>
        </div>
        <p className="mt-2 text-sm text-[var(--muted)]">This only tailors answers (in-state tuition, citizenship rules). It's saved in this browser, nowhere else.</p>
        <div className="mt-5 space-y-3">
          <label className="block text-sm">First name
            <input className={`${field} mt-1`} value={p.name ?? ""} onChange={(e) => setP({ ...p, name: e.target.value || undefined })} placeholder="Optional" maxLength={40} />
          </label>
          <label className="block text-sm">Home state
            <select className={`${field} mt-1`} value={p.state ?? ""} onChange={(e) => setP({ ...p, state: e.target.value || undefined })}>
              <option value="">Not set</option>
              {Object.entries(STATES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="block text-sm">Your school (if enrolled)
            <input className={`${field} mt-1`} value={p.school ?? ""} onChange={(e) => setP({ ...p, school: e.target.value || undefined })} placeholder="e.g. University of Toledo" maxLength={80} />
          </label>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" checked={Boolean(p.international)} onChange={(e) => setP({ ...p, international: e.target.checked || undefined })} className="h-4 w-4 accent-[var(--accent)]" />
            I'm an international student (hide citizen-only programs)
          </label>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" checked={Boolean(p.first_gen)} onChange={(e) => setP({ ...p, first_gen: e.target.checked || undefined })} className="h-4 w-4 accent-[var(--accent)]" />
            I'm a first generation college student
          </label>
        </div>
        <div className="mt-6 flex justify-between gap-2">
          {profile.resume ? (
            <button onClick={() => { onSave({ ...p, resume: undefined }); }} className="rounded-full px-4 py-2 text-sm text-[var(--muted)] hover:bg-[var(--surface-2)]">Forget my resume</button>
          ) : <span />}
          <button onClick={() => onSave(p)} className="rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-medium text-[var(--accent-fg)]">Save</button>
        </div>
      </div>
    </div>
  );
}
