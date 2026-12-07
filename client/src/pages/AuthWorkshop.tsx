import { ArrowRight, Check, CircleAlert, Hexagon, KeyRound, LoaderCircle, LockKeyhole, Mail, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useIdentity } from "@/contexts/IdentityContext";
import { identityApi } from "@/features/identity/identityApi";
import "./AuthWorkshop.css";

export default function AuthWorkshop() {
  const { login, register } = useIdentity();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [oidcEnabled, setOidcEnabled] = useState(false);
  const [recoveryAvailable, setRecoveryAvailable] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [resetNotice, setResetNotice] = useState<string>();
  const [resetPreviewUrl, setResetPreviewUrl] = useState<string>();
  const [lightOn, setLightOn] = useState(false);
  const [lampSwitching, setLampSwitching] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const pullStartY = useRef<number | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => { void identityApi.authConfig().then(config => { setOidcEnabled(config.oidcEnabled); setRecoveryAvailable(config.passwordRecoveryAvailable); }).catch(() => undefined); }, []);

  const switchOnLamp = () => {
    if (lightOn || lampSwitching) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLightOn(true);
      return;
    }
    setLampSwitching(true);
    window.setTimeout(() => setLightOn(true), 420);
    window.setTimeout(() => setLampSwitching(false), 920);
  };

  const beginPull = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (lightOn || lampSwitching) return;
    event.preventDefault();
    pullStartY.current = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const movePull = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (pullStartY.current === null) return;
    setPullDistance(Math.max(0, Math.min(72, event.clientY - pullStartY.current)));
  };

  const endPull = (event: React.PointerEvent<HTMLButtonElement>, cancelled = false) => {
    if (pullStartY.current === null) return;
    const distance = Math.max(0, event.clientY - pullStartY.current);
    pullStartY.current = null;
    setPullDistance(0);
    if (!cancelled && distance >= 24) switchOnLamp();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    setResetNotice(undefined);
    setResetPreviewUrl(undefined);
    try {
      if (forgotMode) { const result = await identityApi.requestPasswordReset(email); setResetNotice(result.message); setResetPreviewUrl(result.previewUrl); }
      else if (mode === "login") await login(email, password, mfaCode || undefined);
      else await register(name, email, password);
    } catch (reason) {
      const typed = reason as { issues?: string[]; code?: string };
      if (typed.code === "MFA_REQUIRED" || typed.code === "MFA_INVALID") setMfaRequired(true);
      const issues = typed.issues;
      setError(issues?.join(" · ") || (reason instanceof Error ? reason.message : "The workshop door remained closed."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className={`lamp-auth ${lightOn ? "is-on" : "is-off"}`}>
      <div className="lamp-auth-noise" aria-hidden="true" />
      <div className="lamp-glow" aria-hidden="true" />

      <section className="lamp-scene" aria-label="FlowForge welcome">
        <div className="lamp-brand">
          <span className="lamp-brand-mark"><Hexagon size={19} strokeWidth={2.2} /></span>
          <span><strong>FlowForge</strong><small>THE WORKFLOW WORKSHOP</small></span>
        </div>

        <div className={`lamp-stage ${lampSwitching ? "is-switching" : ""} ${lightOn ? "is-on" : ""}`} onClick={switchOnLamp}>
          <div className="lamp-aura" aria-hidden="true" />
          <svg className="lamp-illustration" viewBox="0 0 320 390" aria-hidden="true">
              <defs>
                <linearGradient id="lamp-metal" x1="0" x2="1" y1="0" y2="0"><stop stopColor="#70502f" /><stop offset=".18" stopColor="#f4dfa9" /><stop offset=".36" stopColor="#9b7040" /><stop offset=".7" stopColor="#edd08f" /><stop offset="1" stopColor="#714b2c" /></linearGradient>
                <linearGradient id="lamp-fabric" x1="0" x2="1" y1="0" y2=".3"><stop stopColor="#c6a77b" /><stop offset=".16" stopColor="#fff1d3" /><stop offset=".52" stopColor="#ead8b8" /><stop offset=".83" stopColor="#fff4dd" /><stop offset="1" stopColor="#b99b71" /></linearGradient>
                <linearGradient id="lamp-lit-fabric" x1="0" x2="1" y1="0" y2=".3"><stop stopColor="#eccb92" /><stop offset=".18" stopColor="#fff8df" /><stop offset=".52" stopColor="#ffe4af" /><stop offset=".83" stopColor="#fff3d2" /><stop offset="1" stopColor="#d4ad72" /></linearGradient>
                <linearGradient id="lamp-glass" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#fff9e9" stopOpacity=".28" /><stop offset=".45" stopColor="#f5dba5" stopOpacity=".08" /><stop offset="1" stopColor="#fff3d6" stopOpacity=".32" /></linearGradient>
                <linearGradient id="lamp-bulb" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#fffdeb" /><stop offset=".42" stopColor="#ffe2a1" /><stop offset="1" stopColor="#df9b48" /></linearGradient>
                <linearGradient id="lamp-cone" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#ffd995" stopOpacity=".8" /><stop offset=".72" stopColor="#ffc976" stopOpacity=".24" /><stop offset="1" stopColor="#ffc976" stopOpacity=".04" /></linearGradient>
                <radialGradient id="lamp-bulb-glow"><stop stopColor="#fff8df" stopOpacity="1" /><stop offset=".35" stopColor="#ffd27d" stopOpacity=".58" /><stop offset="1" stopColor="#ffd17c" stopOpacity="0" /></radialGradient>
                <pattern id="lamp-weave" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 2h8M0 6h8" stroke="#fff9e9" strokeOpacity=".2" strokeWidth=".7" /><path d="M2 0v8M6 0v8" stroke="#9a7950" strokeOpacity=".08" strokeWidth=".6" /></pattern>
              </defs>
              <path className="lamp-cone" d="m107 183-55 164h216l-55-164z" fill="url(#lamp-cone)" />
              <ellipse className="lamp-pool" cx="160" cy="344" rx="112" ry="18" />
              <ellipse className="lamp-base-shadow" cx="160" cy="319" rx="49" ry="8" />
              <ellipse className="lamp-base" cx="158" cy="312" rx="43" ry="9" />
              <path className="lamp-stem" d="m153 310 4-117h11l6 117z" fill="url(#lamp-metal)" />
              <ellipse className="lamp-base-top" cx="162" cy="307" rx="36" ry="6" />
              <path className="lamp-cone-inner" d="m120 180-27 110h137l-27-110z" />
              <path className="lamp-bulb-glow" d="M141 145c0-12 8-20 19-20s19 8 19 20v40h-38z" fill="url(#lamp-bulb-glow)" />
              <path className="lamp-bulb" d="M151 145c0-6 4-10 9-10s9 4 9 10v38h-18z" fill="url(#lamp-bulb)" />
              <path className="lamp-filament" d="M155 148v24l5 6 5-6v-24" />
              <path className="lamp-shade" d="M111 103c4-17 24-26 49-26s45 9 49 26l30 78c-39 18-119 18-158 0z" fill="url(#lamp-fabric)" />
              <path className="lamp-shade-texture" d="M111 103c4-17 24-26 49-26s45 9 49 26l30 78c-39 18-119 18-158 0z" fill="url(#lamp-weave)" />
              <path className="lamp-shade-illumination" d="M111 103c4-17 24-26 49-26s45 9 49 26l30 78c-39 18-119 18-158 0z" fill="url(#lamp-lit-fabric)" />
              <path className="lamp-shade-seam" d="m160 79v102m-47-70 21 68m73-68-21 68" />
              <ellipse className="lamp-shade-top" cx="160" cy="103" rx="49" ry="13" />
              <path className="lamp-shade-trim" d="M81 179c44 19 115 19 158 0l-3 8c-44 19-109 19-152 0z" />
              <path className="lamp-finial" d="m154 76 2-10h8l2 10z" />
              <circle className="lamp-finial-tip" cx="160" cy="63" r="4" />
              <g className="lamp-chain" style={{ transform: `scaleY(${1 + pullDistance / 48})`, transformOrigin: "212px 164px" }}>
                <path d="M212 163v48" />
                <circle cx="212" cy="168" r="2" /><circle cx="212" cy="176" r="2" /><circle cx="212" cy="184" r="2" /><circle cx="212" cy="192" r="2" /><circle cx="212" cy="200" r="2" /><circle cx="212" cy="208" r="2" />
                <path className="lamp-pull" d="M208 212h8l-1 17-3 4-3-4z" />
                <ellipse className="lamp-pull-tip" cx="212" cy="235" rx="4" ry="3" />
              </g>
              <ellipse className="lamp-floor-glow" cx="160" cy="337" rx="126" ry="17" />
            </svg>
          <button
            type="button"
            className="lamp-pull-target"
            onPointerDown={beginPull}
            onPointerMove={movePull}
            onPointerUp={event => endPull(event)}
            onPointerCancel={event => endPull(event, true)}
            onClick={switchOnLamp}
            disabled={lightOn || lampSwitching}
            aria-label={lightOn ? "Bedside lamp is on" : "Pull down on the bedside lamp chain, or click the lamp, to reveal sign in."}
          />
          <span className="lamp-control-label">{lightOn ? "A WARM LIGHT, A FRESH START" : lampSwitching ? "WARMING THE WORKSPACE…" : "PULL THE CHAIN"}</span>
          <div className="lamp-dust" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>
        </div>

        <div className="lamp-welcome">
          <div className="lamp-eyebrow"><Sparkles size={14} /> A CLEARER WAY FORWARD</div>
          <h1>Bring your<br /><em>ideas to light.</em></h1>
          <p>Build, connect, and run AI workflows with a little more clarity.</p>
        </div>

        <div className="lamp-scene-foot"><span><LockKeyhole size={14} /> Private by design</span><span><KeyRound size={14} /> Your workspace, your rules</span></div>
      </section>

      <section className={`lamp-auth-side ${lightOn ? "form-revealed" : ""}`} aria-label="Sign in or create an account">
        <div className="lamp-auth-card">
          <div className="lamp-auth-heading">
            <span className="lamp-step">{lightOn ? <Check size={14} /> : <span />}</span>
            <p>{lightOn ? "WELCOME TO YOUR WORKSPACE" : "A QUIETER WAY TO SIGN IN"}</p>
            <h2>{forgotMode ? "Let’s get you back." : mode === "login" ? "Welcome back." : "Make yourself at home."}</h2>
            <span>{forgotMode ? "We’ll send a one-time password reset link if the account exists." : mode === "login" ? "Sign in and pick up where your ideas left off." : "Create your account and start building."}</span>
          </div>

          {!lightOn ? (
            <div className="lamp-invitation">
              <span className="lamp-invitation-icon"><Sparkles size={19} /></span>
              <strong>Your workspace, in a better light.</strong>
              <p>Give the chain a gentle pull, or tap the lamp, to turn on the light.</p>
              <button type="button" onClick={switchOnLamp}>Turn on the light <ArrowRight size={15} /></button>
              <button type="button" className="lamp-skip" onClick={() => setLightOn(true)}>Go straight to sign in</button>
            </div>
          ) : (
            <div className="lamp-form-content">
              {!forgotMode && <div className="lamp-auth-mode" role="tablist" aria-label="Account access">
                <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(undefined); }}>Sign in</button>
                <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setError(undefined); }}>Create account</button>
              </div>}
              {!forgotMode && oidcEnabled && mode === "login" && <a className="lamp-sso" href="/api/v1/auth/oidc/start"><ShieldCheck size={15} /> Continue with single sign-on</a>}
              <form onSubmit={submit}>
                {mode === "register" && !forgotMode && <label><span><UserRound size={14} /> Name</span><input value={name} onChange={event => setName(event.target.value)} autoComplete="name" placeholder="Workshop operator" required /></label>}
                <label><span><Mail size={14} /> Email address</span><input value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" type="email" placeholder="you@example.com" required /></label>
                {!forgotMode && <label><span><KeyRound size={14} /> Password</span><input value={password} onChange={event => setPassword(event.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} type="password" minLength={12} placeholder="At least 12 characters" required /></label>}
                {mfaRequired && mode === "login" && !forgotMode && <label><span><ShieldCheck size={14} /> Verification code</span><input value={mfaCode} onChange={event => setMfaCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit or recovery code" required /></label>}
                {busy && <div className="lamp-verifying" role="status" aria-live="polite"><span className="lamp-verify-orbit" aria-hidden="true"><i /><i /><b /></span><span><strong>{mfaCode ? "Verifying your code" : "Checking your credentials"}</strong><small>Establishing a secure connection…</small></span></div>}
                {resetNotice && <div className="lamp-auth-note" role="status">{resetNotice}{resetPreviewUrl && <a href={resetPreviewUrl}> Open the local reset link.</a>}</div>}
                {error && <div className="lamp-auth-error" role="alert"><CircleAlert size={15} /> {error}</div>}
                <button className="lamp-submit" disabled={busy || (forgotMode && !recoveryAvailable)}>{busy ? <LoaderCircle className="lamp-submit-spinner" size={16} /> : <ArrowRight size={16} />}{busy ? "Verifying securely…" : forgotMode ? "Send reset instructions" : mode === "login" ? "Sign in to FlowForge" : "Create my account"}</button>
              </form>
              {!forgotMode && mode === "login" && <button type="button" className="lamp-forgot-password" disabled={!recoveryAvailable} onClick={() => { setForgotMode(true); setError(undefined); setResetNotice(undefined); }}>{recoveryAvailable ? "Forgot your password?" : "Password recovery unavailable until email delivery is configured"}</button>}
              {forgotMode && <button type="button" className="lamp-forgot-password" onClick={() => { setForgotMode(false); setError(undefined); setResetNotice(undefined); }}>Back to sign in</button>}
              <p className="lamp-auth-note"><LockKeyhole size={13} /> Your password is protected. Every workspace request is verified by the server.</p>
            </div>
          )}
        </div>
        <span className="lamp-corner-note">FLOWFORGE <i /> BUILT FOR WHAT’S NEXT</span>
      </section>
    </main>
  );
}
