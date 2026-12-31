import { useEffect, useState } from "react";
import { createClient, type User } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const supabase = url && key ? createClient(url, key) : null;

type Props = { data: Record<string, unknown>; onRestore: (data: Record<string, unknown>) => void };
export default function CloudSync({ data, onRestore }: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [mode, setMode] = useState<"in" | "up">("in");
  useEffect(() => {
    if (!supabase) { setReady(true); return; }
    let active = true;
    supabase.auth.getSession().then(({ data: { session } }) => { if (active) { setUser(session?.user ?? null); setReady(true); } });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => { setUser(session?.user ?? null); if (!session) setStatus(""); });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    if (!supabase || !user) return;
    let cancelled = false; setReady(false);
    (async () => {
      const { data: row, error } = await supabase!.from("mindwave_user_data").select("app_data").eq("user_id", user.id).maybeSingle();
      if (cancelled) return;
      if (error) { setStatus("Cloud load failed: " + error.message); setReady(true); return; }
      if (row?.app_data && typeof row.app_data === "object") { onRestore(row.app_data as Record<string, unknown>); setStatus("Your cloud study space is loaded."); }
      else {
        const { error: saveError } = await supabase!.from("mindwave_user_data").upsert({ user_id: user.id, app_data: data, updated_at: new Date().toISOString() });
        setStatus(saveError ? "Initial cloud save failed: " + saveError.message : "Cloud backup is ready.");
      }
      setReady(true);
    })();
    return () => { cancelled = true; };
  }, [user?.id]);
  useEffect(() => {
    if (!supabase || !user || !ready) return;
    const timer = window.setTimeout(async () => {
      setStatus("Syncing…");
      const { error } = await supabase!.from("mindwave_user_data").upsert({ user_id: user.id, app_data: data, updated_at: new Date().toISOString() });
      setStatus(error ? "Cloud sync error: " + error.message : "All changes synced");
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [data, ready, user?.id]);
  const authenticate = async () => {
    if (!supabase) return;
    setBusy(true); setStatus("");
    const result = mode === "up"
      ? await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: window.location.origin } })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (result.error) setStatus(result.error.message);
    else if (mode === "up" && !result.data.session) setStatus("Check your email to confirm your account, then sign in.");
    else { setUser(result.data.user); setOpen(false); setPassword(""); }
  };
  if (!supabase) return <div style={{position:"relative"}}>
    <button className="outline-feature" onClick={()=>setOpen(v=>!v)}>☁ Set up cloud account</button>
    {open && <div className="feature-card glass" style={{position:"absolute",right:0,top:"110%",zIndex:30,width:"min(360px,85vw)",padding:18}}><b>Connect MindWave Cloud</b><p className="feature-tip">Add your Supabase Project URL and publishable (anon) key to .env.local, then restart Vite.</p><p className="feature-tip">Create a Supabase project, run supabase/mindwave_schema.sql, and set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.</p></div>}
  </div>;
  return <div style={{position:"relative",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
    {user ? <><span className="feature-tip" style={{margin:0}}>{ready ? "☁ " + (status || "Cloud connected") : "☁ Loading cloud data…"}</span><button className="outline-feature" onClick={()=>setOpen(v=>!v)}>{user.email}</button>{open && <div className="feature-card glass" style={{position:"absolute",right:0,top:"110%",zIndex:30,width:"min(320px,85vw)",padding:16}}><b>MindWave account</b><p className="feature-tip">{status}</p><button className="outline-feature" onClick={async()=>{await supabase!.auth.signOut();setOpen(false);}}>Sign out</button></div>}</>
    : <><button className="outline-feature" onClick={()=>setOpen(v=>!v)}>☁ Sign in</button>{open && <div className="feature-card glass" style={{position:"absolute",right:0,top:"110%",zIndex:30,width:"min(340px,88vw)",padding:18,display:"grid",gap:10}}><b>{mode==="in"?"Sign in to MindWave":"Create your MindWave account"}</b><input type="email" autoComplete="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)}/><input type="password" autoComplete={mode==="in"?"current-password":"new-password"} placeholder="Password (at least 6 characters)" value={password} onChange={e=>setPassword(e.target.value)}/><button className="primary-feature" disabled={busy||!email.trim()||password.length<6} onClick={authenticate}>{busy?"Please wait…":mode==="in"?"Sign in":"Create account"}</button><button className="outline-feature" onClick={()=>{setMode(v=>v==="in"?"up":"in");setStatus("");}}>{mode==="in"?"New here? Create an account":"Already registered? Sign in"}</button>{status&&<p className="feature-tip">{status}</p>}</div>}</>}
  </div>;
}
