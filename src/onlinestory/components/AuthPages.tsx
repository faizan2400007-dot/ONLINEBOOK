import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight, BookOpen, Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'

export function AuthPage() {
  const [mode, setMode] = useState<'login'|'signup'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const { signIn, signUp } = useAuth()
  const navigate = useNavigate()
  const search = useSearch({ strict: false }) as { from?: string }
  const from = search.from && search.from.startsWith('/') && !search.from.startsWith('//') ? search.from : '/profile'
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      if (mode === 'login') { await signIn(email.trim(), password); navigate({ to: from as never, replace: true }) }
      else { const hasSession = await signUp(name.trim(), email.trim(), password); setMessage(hasSession ? 'Your account is ready. Welcome to OnlineStory.' : 'Check your email to confirm your account, then sign in.'); if (hasSession) navigate({ to: '/profile', replace: true }) }
    } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.') }
    finally { setBusy(false) }
  }
  return <main className="auth-shell"><div className="auth-side"><Link className="brand auth-brand" to="/"><BookOpen size={21}/> OnlineStory</Link><div><div className="eyebrow light">A QUIETER KIND OF ESCAPE</div><h1>Every story<br/>begins with<br/><em>you.</em></h1><p>Keep your favourite stories close, and pick up exactly where you left off.</p></div><span className="auth-side-foot">A HOME FOR THE IMAGINATION · EST. ONLINE</span></div><section className="auth-main"><Link className="auth-back" to="/"><ArrowLeft size={15}/> Back to the homepage</Link><div className="auth-card"><div className="eyebrow">YOUR PERSONAL READING ROOM</div><h2>{mode === 'login' ? 'Welcome back.' : 'Find your place.'}</h2><p>{mode === 'login' ? 'Sign in to return to your shelf.' : 'Create an account and make this library yours.'}</p><form onSubmit={submit}>{mode === 'signup' && <label>Your name<input value={name} onChange={e=>setName(e.target.value)} placeholder="How should we call you?" autoComplete="name" required maxLength={80}/></label>}<label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required/></label><label>Password<div className="password-field"><input type={showPassword?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder={mode==='signup'?'At least 8 characters':'Your password'} autoComplete={mode==='signup'?'new-password':'current-password'} minLength={8} required/><button type="button" onClick={()=>setShowPassword(!showPassword)} aria-label={showPassword?'Hide password':'Show password'}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></label>{error && <div className="auth-error" role="alert">{error}</div>}{message && <div className="auth-success" role="status">{message}</div>}<button className="button button-dark auth-submit" disabled={busy}>{busy?'Please wait…':mode==='login'?'Sign in':'Create account'} <ArrowRight size={16}/></button></form><div className="auth-switch">{mode==='login'?'New to OnlineStory?':'Already have an account?'} <button onClick={()=>{setMode(mode==='login'?'signup':'login');setError('');setMessage('')}}>{mode==='login'?'Create an account':'Sign in'}</button></div><div className="auth-note">You can still explore and read published stories without an account.</div></div></section></main>
}

export function ProfilePage() {
  const { user, signOut, isAdmin } = useAuth()
  const [name,setName] = useState(String(user?.user_metadata?.full_name || ''))
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  const [error,setError] = useState('')
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const { supabase } = await import('../lib/supabase')
      if (!supabase || !user) throw new Error('Supabase is not configured.')
      const { error: authError } = await supabase.auth.updateUser({ data: { full_name: name.trim() } })
      if (authError) throw authError
      const { error: profileError } = await supabase.from('profiles').upsert({ id: user.id, full_name: name.trim() }, { onConflict: 'id' })
      if (profileError) throw profileError
      setNotice('Your profile has been updated.')
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not save your profile.') }
    finally { setBusy(false) }
  }
  return <main className="page-shell profile-shell"><div className="eyebrow">YOUR ONLINESTORY ACCOUNT</div><h1 className="page-title">A shelf of <em>your own.</em></h1><p className="page-subtitle">Your reading life, all in one quiet corner.</p><div className="profile-layout"><aside className="profile-card"><div className="profile-avatar">{(name || user?.email || 'R').charAt(0).toUpperCase()}</div><h2>{name || 'Reader'}</h2><p>{user?.email}</p><span className="profile-member">READER ACCOUNT</span><Link to="/my-books">My saved books <ArrowRight size={14}/></Link>{isAdmin && <Link to="/admin">Content studio <ArrowRight size={14}/></Link>}<button className="profile-signout" onClick={()=>void signOut()}>Sign out</button></aside><section className="profile-edit"><div className="eyebrow">PERSONAL DETAILS</div><h2>Your profile</h2><p>Keep your reader details up to date.</p><form onSubmit={save}><label>Display name<input value={name} onChange={e=>setName(e.target.value)} maxLength={80} placeholder="Your name"/></label><label>Email address<input value={user?.email || ''} readOnly/></label>{error && <div className="auth-error">{error}</div>}{notice && <div className="auth-success">{notice}</div>}<button className="button button-dark" disabled={busy}>{busy?'Saving…':'Save changes'} <ArrowRight size={15}/></button></form></section></div></main>
}
