import { GraduationCap, LockKeyhole, Mail } from "lucide-react";
import { signIn } from "@/app/actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <main className="login-page"><section className="login-card">
    <div className="brand-mark"><GraduationCap size={30} /></div><p className="eyebrow">Academic administration</p><h1>Welcome to SEIS</h1><p>Sign in to manage students, courses, and enrollment.</p>
    {error && <div className="alert error">{error === "inactive" ? "Your account is inactive." : error}</div>}
    <form action={signIn} className="form-stack">
      <label><span>Email</span><div className="input-icon"><Mail size={18}/><input type="email" name="email" required autoComplete="email" /></div></label>
      <label><span>Password</span><div className="input-icon"><LockKeyhole size={18}/><input type="password" name="password" required autoComplete="current-password" /></div></label>
      <button className="button primary" type="submit">Sign in</button>
    </form><small>Secure access powered by Supabase Auth</small>
  </section></main>;
}
