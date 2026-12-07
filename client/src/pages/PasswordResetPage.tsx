import { ArrowLeft, Check, CircleAlert, KeyRound, LoaderCircle, LockKeyhole } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { identityApi } from "@/features/identity/identityApi";
import "./PasswordResetPage.css";

export default function PasswordResetPage() {
  const token = new URLSearchParams(window.location.search).get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(undefined); setMessage(undefined);
    if (!token) { setError("This reset link is missing its one-time token."); return; }
    if (password !== confirmation) { setError("Your passwords do not match."); return; }
    setBusy(true);
    try { const result = await identityApi.confirmPasswordReset(token, password); setMessage(result.message); setComplete(true); }
    catch (reason) { const value = reason as { issues?: readonly string[] }; setError(value.issues?.join(" · ") || (reason instanceof Error ? reason.message : "The reset link could not be used.")); }
    finally { setBusy(false); }
  };
  return <main className="password-reset-page"><section className="password-reset-card"><div className="password-reset-mark"><LockKeyhole size={21} /></div><p>FLOWFORGE ACCOUNT</p><h1>{complete ? "You’re back in control." : "Choose a new password."}</h1><span>{complete ? message : "Use a strong password you have not used elsewhere."}</span>{!complete && <form onSubmit={submit}><label><span><KeyRound size={14} /> New password</span><input type="password" autoComplete="new-password" minLength={12} maxLength={200} value={password} onChange={event => setPassword(event.target.value)} required /></label><label><span><KeyRound size={14} /> Confirm password</span><input type="password" autoComplete="new-password" minLength={12} maxLength={200} value={confirmation} onChange={event => setConfirmation(event.target.value)} required /></label>{error && <div className="password-reset-error" role="alert"><CircleAlert size={15} />{error}</div>}<button disabled={busy || !token}>{busy ? <LoaderCircle className="is-spinning" size={15} /> : <Check size={15} />}{busy ? "Updating password…" : "Update password"}</button></form>}{complete && <div className="password-reset-success"><Check size={16} /> Your other sessions have been signed out.</div>}<Link href="/"><ArrowLeft size={14} /> Return to sign in</Link></section></main>;
}
