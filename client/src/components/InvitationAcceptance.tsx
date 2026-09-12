import { identityApi } from "@/features/identity/identityApi";
import { KeyRound, X } from "lucide-react";
import { useState } from "react";

export function InvitationAcceptance({ onAccepted }: { onAccepted: () => Promise<void> }) {
  const [open, setOpen] = useState(false); const [token, setToken] = useState(""); const [error, setError] = useState<string>(); const [submitting, setSubmitting] = useState(false);
  const accept = async (event: React.FormEvent) => { event.preventDefault(); setSubmitting(true); setError(undefined); try { await identityApi.acceptInvitation(token.trim()); await onAccepted(); setOpen(false); setToken(""); } catch (failure) { setError(failure instanceof Error ? failure.message : "Invitation could not be accepted"); } finally { setSubmitting(false); } };
  return <>{<button className="forge-accept-invitation" onClick={() => setOpen(true)}><KeyRound size={14} /> Join room</button>}{open && <div className="workspace-veil" role="dialog" aria-modal="true" aria-label="Accept workspace invitation"><form className="workspace-creator invitation-acceptance" onSubmit={accept}><button type="button" className="workspace-close" onClick={() => setOpen(false)} aria-label="Close invitation acceptance"><X size={16} /></button><p>JOIN A ROOM</p><h2>Accept an invitation.</h2><span>Paste the one-time development delivery token. The server verifies the invitation email, expiry, and token before membership is created.</span><input aria-label="Invitation token" value={token} onChange={event => setToken(event.target.value)} placeholder="Paste invitation token" required autoFocus />{error && <em>{error}</em>}<button disabled={submitting}>{submitting ? "Joining room…" : "Accept invitation"}</button></form></div>}</>;
}
