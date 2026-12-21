import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { ChatProfile } from "../../core/agent/events.ts";
import { STATES } from "../../core/text.ts";

interface Props {
  open: boolean;
  profile: ChatProfile;
  onSave: (p: ChatProfile) => void;
  onOpenChange: (open: boolean) => void;
}

export default function ProfileDialog({ open, profile, onSave, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Re-mount the form each time it opens so it starts from the saved profile. */}
        {open && <ProfileForm profile={profile} onSave={onSave} />}
      </DialogContent>
    </Dialog>
  );
}

function ProfileForm({ profile, onSave }: { profile: ChatProfile; onSave: (p: ChatProfile) => void }) {
  const [p, setP] = useState<ChatProfile>(profile);
  return (
    <>
      <DialogHeader>
        <DialogTitle>About you</DialogTitle>
        <DialogDescription>Optional. This only tailors answers (in-state tuition, citizenship rules) and is saved in this browser, nowhere else.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="pf-name">First name</Label>
          <Input id="pf-name" value={p.name ?? ""} onChange={(e) => setP({ ...p, name: e.target.value || undefined })} placeholder="Optional" maxLength={40} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pf-state">Home state</Label>
          <Select value={p.state ?? "none"} onValueChange={(v) => setP({ ...p, state: v === "none" ? undefined : v })}>
            <SelectTrigger id="pf-state" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value="none">Not set</SelectItem>
              {Object.entries(STATES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pf-school">Your school (if enrolled)</Label>
          <Input id="pf-school" value={p.school ?? ""} onChange={(e) => setP({ ...p, school: e.target.value || undefined })} placeholder="e.g. University of Toledo" maxLength={80} />
        </div>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="pf-intl" className="font-normal">I'm an international student (hide citizen-only programs)</Label>
          <Switch id="pf-intl" checked={Boolean(p.international)} onCheckedChange={(v) => setP({ ...p, international: v || undefined })} />
        </div>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="pf-fg" className="font-normal">I'm a first-generation college student</Label>
          <Switch id="pf-fg" checked={Boolean(p.first_gen)} onCheckedChange={(v) => setP({ ...p, first_gen: v || undefined })} />
        </div>
      </div>
      <DialogFooter className="sm:justify-between">
        {profile.resume ? (
          <Button variant="ghost" onClick={() => onSave({ ...p, resume: undefined })}>Forget my resume</Button>
        ) : <span />}
        <Button onClick={() => onSave(p)}>Save</Button>
      </DialogFooter>
    </>
  );
}
