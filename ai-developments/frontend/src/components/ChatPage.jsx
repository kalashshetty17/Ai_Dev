import { useState, useEffect, useRef } from 'react'
import './ChatPage.css'

const SOURCE_CFG = {
  'arXiv':        { color: '#f97316', label: 'arXiv' },
  'Hugging Face': { color: '#fbbf24', label: 'Hugging Face' },
  'GitHub':       { color: '#a78bfa', label: 'GitHub' },
}
const DEFAULT_CFG = { color: '#64748b', label: 'Source' }

export default function ChatPage({ project, onBack }) {
  const [messages, setMessages]         = useState([])
  const [input, setInput]               = useState('')
  const [loading, setLoading]           = useState(false)
  const [extraContext, setExtraContext]  = useState(null)
  const [ctxStatus, setCtxStatus]       = useState('loading') // 'loading' | 'loaded' | 'unavailable'
  const bottomRef                       = useRef(null)
  const inputRef                        = useRef(null)
  const cfg = SOURCE_CFG[project.source] || DEFAULT_CFG

  // Initial welcome message
  useEffect(() => {
    setMessages([{
      role: 'assistant',
      content: `Hi! I'm ready to answer anything about **${project.title}**.\n\nAsk me what it does, how it works, why it matters, or how you could use it in practice.`,
    }])
    inputRef.current?.focus()
  }, [])

  // Fetch full README / model card in the background
  useEffect(() => {
    const fetchContext = async () => {
      try {
        const base = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'
        const res  = await fetch(
          `${base}/api/context?url=${encodeURIComponent(project.url)}&source=${encodeURIComponent(project.source)}`
        )
        const data = await res.json()
        if (data.context) {
          setExtraContext(data.context)
          setCtxStatus('loaded')
        } else {
          setCtxStatus('unavailable')
        }
      } catch {
        setCtxStatus('unavailable')
      }
    }
    fetchContext()
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  const send = async () => {
    const text = input.trim()
    if (!text || loading) return
    setInput('')
    resetTextareaHeight()

    const next = [...messages, { role: 'user', content: text }]
    setMessages(next)
    setLoading(true)

    try {
      const base = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'
      const res  = await fetch(`${base}/api/chat`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project,
          messages:      next.slice(0, -1),
          message:       text,
          extra_context: extraContext,
        }),
      })
      const data = await res.json()
      setMessages(prev => [...prev, { role: 'assistant', content: data.response }])
    } catch {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: 'Something went wrong. Please try again.',
      }])
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
  }

  const autoResize = (e) => {
    e.target.style.height = 'auto'
    e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'
  }

  const resetTextareaHeight = () => {
    if (inputRef.current) inputRef.current.style.height = 'auto'
  }

  return (
    <div className="cp-root">
      <div className="bg-blobs" aria-hidden="true">
        <div className="blob blob-1" /><div className="blob blob-2" /><div className="blob blob-3" />
      </div>

      {/* ── Top bar ── */}
      <header className="cp-topbar">
        <button className="cp-back" onClick={onBack}>← Back</button>
        <div className="cp-topbar-meta">
          <span className="cp-top-dot" style={{ background: cfg.color }} />
          <span className="cp-top-src" style={{ color: cfg.color }}>{cfg.label}</span>
          <span className="cp-top-sep">·</span>
          <span className="cp-top-title">{project.title}</span>
        </div>
      </header>

      {/* ── Body ── */}
      <div className="cp-body">

        {/* Left: context panel */}
        <aside className="cp-context">
          <div className="cp-ctx-src-row">
            <span className="source-dot" style={{ background: cfg.color }} />
            <span className="source-label" style={{ color: cfg.color }}>{cfg.label}</span>
          </div>

          <h2 className="cp-ctx-title">{project.title}</h2>

          {/* Context depth badge */}
          <div className={`cp-ctx-badge cp-ctx-badge--${ctxStatus}`}>
            {ctxStatus === 'loading' && (
              <><span className="cp-ctx-badge-dot cp-ctx-badge-dot--pulse" />Loading full documentation…</>
            )}
            {ctxStatus === 'loaded' && (
              <><span className="cp-ctx-badge-dot cp-ctx-badge-dot--green" />Full documentation loaded</>
            )}
            {ctxStatus === 'unavailable' && (
              <><span className="cp-ctx-badge-dot" />Using card summary as context</>
            )}
          </div>

          {[
            { label: 'Summary',        value: project.summary },
            { label: 'Key Innovation', value: project.key_innovation },
            { label: 'Why It Matters', value: project.why_it_matters },
            { label: 'Real-World Use', value: project.real_world_use_case },
          ].filter(b => b.value).map(b => (
            <div key={b.label} className="cp-ctx-block">
              <span className="cp-ctx-label">{b.label}</span>
              <p    className="cp-ctx-text">{b.value}</p>
            </div>
          ))}

          {project.url && (
            <a href={project.url} target="_blank" rel="noopener noreferrer" className="cp-ctx-link">
              View Source ↗
            </a>
          )}
        </aside>

        {/* Right: chat */}
        <div className="cp-chat">

          {/* Messages */}
          <div className="cp-messages">
            {messages.map((m, i) => (
              <div key={i} className={`cp-msg cp-msg--${m.role}`}>
                {m.role === 'assistant' && <div className="cp-avatar">AI</div>}
                <div className="cp-bubble">
                  <p className="cp-bubble-text">{m.content}</p>
                </div>
              </div>
            ))}

            {loading && (
              <div className="cp-msg cp-msg--assistant">
                <div className="cp-avatar">AI</div>
                <div className="cp-bubble cp-bubble--typing">
                  <span className="cp-dot" /><span className="cp-dot" /><span className="cp-dot" />
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="cp-input-wrap">
            <div className="cp-input-box">
              <textarea
                ref={inputRef}
                className="cp-textarea"
                placeholder="Ask anything about this project…"
                value={input}
                rows={1}
                disabled={loading}
                onChange={e => { setInput(e.target.value); autoResize(e) }}
                onKeyDown={onKeyDown}
              />
              <button
                className="cp-send"
                onClick={send}
                disabled={!input.trim() || loading}
                aria-label="Send"
              >
                {loading
                  ? <span className="btn-ring btn-ring--sm" />
                  : <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                      <path d="M8 13V3M3 8l5-5 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                }
              </button>
            </div>
            <p className="cp-hint">Enter to send · Shift + Enter for new line</p>
          </div>

        </div>
      </div>
    </div>
  )
}
