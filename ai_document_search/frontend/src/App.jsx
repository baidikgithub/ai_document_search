import React, { useEffect, useRef, useState } from 'react'
import {
  ShieldCheck, Eye, EyeOff, Paperclip, ArrowUp, SquarePen, Menu, X, Loader2, CheckCircle2, AlertCircle,
  FileText, Trash2, LogOut, Sparkles, Copy, Check, UploadCloud,
} from 'lucide-react'

const API = import.meta.env.VITE_API_URL || '/api'
const BACKEND_DOWN = 'Cannot reach the backend. Is it running on port 8000?'
const USERNAME_RE = /^[A-Za-z0-9_.-]{3,40}$/
const SUGGESTIONS = [
  'Summarise the main points of the uploaded policy',
  'What are the eligibility requirements?',
  'What deadlines or dates are mentioned?',
  'Who is responsible for approvals?',
]

function formatSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
// The backend answer is "Relevant information…:\n\n- excerpt\n\n- excerpt".
const splitExcerpts = text => text.split('\n\n- ').slice(1)

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '')
  const [user, setUser] = useState(null)
  const [mode, setMode] = useState('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [asking, setAsking] = useState(false)
  const [uploads, setUploads] = useState([])
  const [docs, setDocs] = useState([])
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [copied, setCopied] = useState(null)
  const fileRef = useRef(null)
  const textRef = useRef(null)
  const endRef = useRef(null)

  const isAdmin = user?.role === 'admin'

  async function api(path, options = {}, t = token) {
    const headers = { ...(options.headers || {}) }
    if (t) headers.Authorization = `Bearer ${t}`
    let res
    try { res = await fetch(`${API}${path}`, { ...options, headers }) }
    catch { throw new Error(BACKEND_DOWN) }
    const data = await res.json().catch(() => ({}))
    if (res.status === 401 && t) { logout(); throw new Error('Your session has expired. Please sign in again.') }
    if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Request failed')
    return data
  }

  // ---------- Auth ----------
  async function signIn(u, p) {
    const body = new URLSearchParams({ username: u, password: p })
    let r
    try { r = await fetch(`${API}/login`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }) }
    catch { throw Error(BACKEND_DOWN) }
    const data = await r.json().catch(() => ({}))
    if (!r.ok) throw Error(r.status >= 500 ? BACKEND_DOWN : (data.detail || 'Login failed'))
    localStorage.setItem('token', data.access_token); setToken(data.access_token); setUser({ username: data.username, role: data.role })
    setPassword(''); setConfirmPw(''); setNotice(''); setError('')
    loadDocs(data.access_token, data.role)
  }
  async function login(e) {
    e.preventDefault(); setError(''); setNotice('')
    if (!username.trim() || !password) return setError('Enter your username and password.')
    setAuthBusy(true)
    try { await signIn(username.trim(), password) }
    catch (e) { setError(e.message) }
    finally { setAuthBusy(false) }
  }
  async function register(e) {
    e.preventDefault(); setError(''); setNotice('')
    const u = username.trim()
    if (!USERNAME_RE.test(u)) return setError('Username must be 3–40 characters: letters, numbers, dot, dash or underscore.')
    if (password.length < 10) return setError('Password must be at least 10 characters.')
    if (password !== confirmPw) return setError('Passwords do not match.')
    setAuthBusy(true)
    try {
      let r
      try { r = await fetch(`${API}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password }) }) }
      catch { throw Error(BACKEND_DOWN) }
      const data = await r.json().catch(() => ({}))
      if (!r.ok) throw Error(r.status >= 500 ? BACKEND_DOWN : (typeof data.detail === 'string' ? data.detail : 'Registration failed'))
      // Account created: sign straight in; if that fails, send the user to the sign-in form.
      try { await signIn(u, password) }
      catch { switchMode('login'); setNotice('Account created. Please sign in.') }
    } catch (e) { setError(e.message) }
    finally { setAuthBusy(false) }
  }
  function switchMode(m) { setMode(m); setError(''); setNotice(''); setPassword(''); setConfirmPw(''); setShowPw(false) }
  async function loadMe(t = token) {
    try {
      const me = await api('/me', {}, t); setUser(me)
      loadDocs(t, me.role)
    } catch { localStorage.removeItem('token'); setToken(''); setUser(null) }
  }
  function logout() {
    localStorage.removeItem('token'); setToken(''); setUser(null)
    setMessages([]); setUploads([]); setDocs([]); setInput(''); setError(''); setSidebarOpen(false); switchMode('login')
  }
  useEffect(() => { if (token) loadMe(token) }, [])

  // ---------- Documents ----------
  // Admins see every document; other users see their own uploads.
  async function loadDocs(t = token, role = user?.role) {
    try { setDocs(await api(role === 'admin' ? '/documents' : '/my-documents', {}, t)) } catch {}
  }
  async function uploadFile(file) {
    const id = `${Date.now()}-${Math.random()}`
    setUploads(u => [...u, { id, name: file.name, size: file.size, state: 'uploading' }])
    const fd = new FormData(); fd.append('file', file)
    try {
      const d = await api('/documents', { method: 'POST', body: fd })
      setUploads(u => u.map(x => x.id === id ? { ...x, state: 'ready', docId: d.id, pages: d.pages, chunks: d.chunks } : x))
      loadDocs()
    } catch (e) {
      setUploads(u => u.map(x => x.id === id ? { ...x, state: 'failed', detail: e.message } : x))
    }
  }
  async function uploadFiles(fileList) {
    const files = Array.from(fileList || [])
    for (const f of files) await uploadFile(f)
  }
  async function removeDoc(id, name) {
    if (!confirm(`Delete "${name}" and its indexed text?`)) return
    try {
      await api(`/documents/${id}`, { method: 'DELETE' })
      setUploads(u => u.filter(x => x.docId !== id)); loadDocs()
    } catch (e) { alert(e.message) }
  }

  // ---------- Chat ----------
  async function send(e, text = input) {
    e?.preventDefault()
    const q = text.trim()
    if (q.length < 3 || asking) return
    setMessages(m => [...m, { role: 'user', text: q }]); setInput(''); setAsking(true)
    try {
      const a = await api('/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q }) })
      setMessages(m => [...m, { role: 'assistant', answer: a }])
    } catch (e) {
      setMessages(m => [...m, { role: 'assistant', error: e.message }])
    } finally { setAsking(false) }
  }
  function newChat() { setMessages([]); setInput(''); setSidebarOpen(false); textRef.current?.focus() }
  function copyAnswer(i, a) {
    const text = [...splitExcerpts(a.answer), '', 'Sources:', ...a.sources.map(s => `${s.filename}, page ${s.page}`)].join('\n')
    navigator.clipboard?.writeText(text).then(() => { setCopied(i); setTimeout(() => setCopied(null), 1500) })
  }

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [messages, asking])
  useEffect(() => {
    const el = textRef.current; if (!el) return
    el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [input])

  // ---------- Sign in / register ----------
  const isRegister = mode === 'register'
  if (!user) return <main className="login"><div className="login-card">
    <div className="logo"><ShieldCheck size={28}/></div>
    <h1>{isRegister ? 'Create your account' : 'Welcome back'}</h1>
    <p>{isRegister ? 'Register to upload and search internal documents.' : 'Sign in to DocuMind AI, your secure internal knowledge search.'}</p>
    <div className="auth-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={!isRegister} className={!isRegister?'active':''} onClick={()=>switchMode('login')}>Sign in</button>
      <button type="button" role="tab" aria-selected={isRegister} className={isRegister?'active':''} onClick={()=>switchMode('register')}>Create account</button>
    </div>
    <form className="auth-form" onSubmit={isRegister ? register : login} noValidate>
      <label htmlFor="username">Username</label>
      <input id="username" value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={40} autoFocus/>
      {isRegister&&<small className="hint">3–40 characters: letters, numbers, dot, dash or underscore.</small>}
      <label htmlFor="password">Password</label>
      <div className="pw-field">
        <input id="password" type={showPw?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} autoComplete={isRegister?'new-password':'current-password'} maxLength={72}/>
        <button type="button" className="pw-toggle" onClick={()=>setShowPw(v=>!v)} aria-label={showPw?'Hide password':'Show password'}>{showPw?<EyeOff size={17}/>:<Eye size={17}/>}</button>
      </div>
      {isRegister&&<>
        <small className={`hint ${password.length>=10?'ok':''}`}>{password.length>=10?'✓ ':''}At least 10 characters{password.length>0&&password.length<10?` (${10-password.length} more)`:''}</small>
        <label htmlFor="confirm">Confirm password</label>
        <input id="confirm" type={showPw?'text':'password'} value={confirmPw} onChange={e=>setConfirmPw(e.target.value)} autoComplete="new-password" maxLength={72}/>
        {confirmPw&&<small className={`hint ${confirmPw===password?'ok':'bad'}`}>{confirmPw===password?'✓ Passwords match':'Passwords do not match'}</small>}
      </>}
      <button type="submit" className="primary" disabled={authBusy}>{authBusy ? (isRegister?'Creating account…':'Signing in…') : (isRegister?'Create account':'Sign in')}</button>
      {error&&<p className="error" role="alert">{error}</p>}
      {notice&&<p className="success" role="status">{notice}</p>}
    </form>
    <small className="switch">{isRegister ? <>Already have an account? <button type="button" className="link" onClick={()=>switchMode('login')}>Sign in</button></> : <>New here? <button type="button" className="link" onClick={()=>switchMode('register')}>Create an account</button></>}</small>
    {!isRegister&&<small className="demo">Demo admin: <button type="button" className="link" onClick={()=>{setUsername('admin');setPassword('Admin123!');setError('')}}>admin / Admin123!</button></small>}
  </div></main>

  // ---------- Chat workspace ----------
  const sideDocs = docs.map(d => ({ key: d.id, id: d.id, name: d.filename, status: d.status }))
  const uploading = uploads.some(u => u.state === 'uploading')

  return <div className="workspace">
    <input ref={fileRef} type="file" multiple hidden accept=".pdf,.docx,.txt"
      onChange={e => { uploadFiles(e.target.files); e.target.value = '' }}/>

    <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
      <div className="side-top">
        <div className="brand"><ShieldCheck size={20}/> DocuMind AI</div>
        <button className="icon-btn mobile-only" onClick={() => setSidebarOpen(false)} aria-label="Close menu"><X size={18}/></button>
      </div>
      <button className="side-action" onClick={newChat}><SquarePen size={16}/> New chat</button>
      <button className="side-action" onClick={() => fileRef.current?.click()}><Paperclip size={16}/> Upload documents</button>
      <div className="side-label">{isAdmin ? 'All documents' : 'Your uploads'}</div>
      <div className="side-list">
        {sideDocs.length === 0 && <p className="side-empty">No documents yet.</p>}
        {sideDocs.map(d => <div className="side-doc" key={d.key} title={d.name}>
          <FileText size={15}/>
          <span className="side-doc-name">{d.name}</span>
          {d.status !== 'ready' && <span className={`dot ${d.status}`} title={d.status}/>}
          {isAdmin && <button className="side-del" onClick={() => removeDoc(d.id, d.name)} aria-label={`Delete ${d.name}`}><Trash2 size={14}/></button>}
        </div>)}
      </div>
      <div className="side-user">
        <div className="avatar">{user.username.charAt(0).toUpperCase()}</div>
        <div className="side-user-info"><b>{user.username}</b><small>{isAdmin ? 'Administrator' : 'Member'}</small></div>
        <button className="icon-btn" onClick={logout} title="Sign out" aria-label="Sign out"><LogOut size={17}/></button>
      </div>
    </aside>
    {sidebarOpen && <div className="scrim" onClick={() => setSidebarOpen(false)}/>}

    <main className="chat-main"
      onDragOver={e => { e.preventDefault(); setDragging(true) }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false) }}
      onDrop={e => { e.preventDefault(); setDragging(false); uploadFiles(e.dataTransfer.files) }}>

      <header className="topbar">
        <button className="icon-btn mobile-only" onClick={() => setSidebarOpen(true)} aria-label="Open menu"><Menu size={19}/></button>
        <span className="topbar-title">DocuMind AI</span>
        <span className="topbar-meta">
          {isAdmin ? `${plural(docs.length, 'document')} indexed` : docs.length ? `${plural(docs.length, 'document')} uploaded` : ''}
        </span>
        <button className="icon-btn" onClick={newChat} title="New chat" aria-label="New chat"><SquarePen size={18}/></button>
      </header>

      {uploads.length > 0 && <div className="doc-strip">
        {uploads.map(u => <div className={`doc-card ${u.state}`} key={u.id}>
          <div className="doc-card-icon">
            {u.state === 'uploading' ? <Loader2 size={17} className="spin"/> : u.state === 'ready' ? <FileText size={17}/> : <AlertCircle size={17}/>}
          </div>
          <div className="doc-card-body">
            <b title={u.name}>{u.name}</b>
            <small>
              {u.state === 'uploading' && `${formatSize(u.size)} · Uploading and indexing…`}
              {u.state === 'ready' && `${formatSize(u.size)} · ${plural(u.pages, 'page')} · ${plural(u.chunks, 'chunk')} indexed`}
              {u.state === 'failed' && (u.detail || 'Upload failed')}
            </small>
          </div>
          {u.state === 'ready' && <CheckCircle2 size={16} className="doc-ok"/>}
          {u.state !== 'uploading' && <button className="doc-card-x" onClick={() => setUploads(list => list.filter(x => x.id !== u.id))} aria-label="Dismiss"><X size={14}/></button>}
        </div>)}
      </div>}

      <div className="thread">
        {messages.length === 0 ? <div className="welcome">
          <div className="welcome-icon"><Sparkles size={24}/></div>
          <h2>What would you like to know?</h2>
          <p>Upload documents with the <Paperclip size={13}/> button or drag them here, then ask questions in plain language.</p>
          <div className="suggestions">
            {SUGGESTIONS.map(s => <button key={s} onClick={() => send(null, s)} disabled={asking}>{s}</button>)}
          </div>
        </div> : <div className="thread-inner">
          {messages.map((m, i) => m.role === 'user'
            ? <div className="msg user" key={i}><div className="bubble">{m.text}</div></div>
            : <div className="msg bot" key={i}>
                <div className="bot-avatar"><Sparkles size={15}/></div>
                <div className="bot-body">
                  {m.error && <p className="msg-error"><AlertCircle size={15}/> {m.error}</p>}
                  {m.answer?.status === 'no_evidence' && <>
                    <p>{m.answer.answer}</p>
                    <p className="muted">Try rephrasing, or upload a document that covers this topic.</p>
                  </>}
                  {m.answer?.status === 'answered' && (() => {
                    const ex = splitExcerpts(m.answer.answer)
                    return <>
                      <p>I found {plural(ex.length, 'relevant passage')} in your documents:</p>
                      {ex.length ? ex.map((t, j) => <blockquote key={j}>{t}</blockquote>) : <p>{m.answer.answer}</p>}
                      <div className="sources">
                        {m.answer.sources.map((s, j) => <span className="source-chip" key={j} title={`Relevance ${s.relevance}`}>
                          <FileText size={13}/> {s.filename} · p.{s.page} <em>{Math.round(s.relevance * 100)}%</em>
                        </span>)}
                      </div>
                      <div className="msg-actions">
                        <button onClick={() => copyAnswer(i, m.answer)} title="Copy">{copied === i ? <Check size={15}/> : <Copy size={15}/>}</button>
                      </div>
                    </>
                  })()}
                </div>
              </div>)}
          {asking && <div className="msg bot"><div className="bot-avatar"><Sparkles size={15}/></div><div className="typing"><i/><i/><i/></div></div>}
          <div ref={endRef}/>
        </div>}
      </div>

      <form className="composer-wrap" onSubmit={send}>
        <div className="composer">
          <button type="button" className="attach" onClick={() => fileRef.current?.click()} title="Upload PDF, DOCX or TXT (max 15 MB)" aria-label="Upload documents">
            {uploading ? <Loader2 size={19} className="spin"/> : <Paperclip size={19}/>}
          </button>
          <textarea ref={textRef} rows={1} value={input} maxLength={1000} placeholder="Ask anything about your documents…"
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e) }}/>
          <button type="submit" className="send" disabled={asking || input.trim().length < 3} aria-label="Send">
            <ArrowUp size={18} strokeWidth={2.5}/>
          </button>
        </div>
        <small>Answers come only from your uploaded documents. Check the cited sources.</small>
      </form>

      {dragging && <div className="drop-overlay"><UploadCloud size={36}/><b>Drop files to upload</b><span>PDF, DOCX or TXT · up to 15 MB each</span></div>}
    </main>
  </div>
}
