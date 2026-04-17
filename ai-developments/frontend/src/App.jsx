import { useState, useEffect } from 'react'
import DevelopmentCard from './components/DevelopmentCard'
import ChatPage from './components/ChatPage'
import './App.css'

const SOURCES = ['arXiv', 'Hugging Face', 'GitHub']

const PRESET_DOMAINS = [
  { label: 'Large Language Models',   value: 'large language model' },
  { label: 'Generative AI',           value: 'generative AI' },
  { label: 'Image Generation',        value: 'image generation' },
  { label: 'Text Generation',         value: 'text generation' },
  { label: 'Computer Vision',         value: 'computer vision' },
  { label: 'AI Agents',               value: 'AI agents' },
  { label: 'Multimodal AI',           value: 'multimodal AI' },
  { label: 'Diffusion Models',        value: 'diffusion model' },
  { label: 'Speech & Audio AI',       value: 'speech recognition' },
  { label: 'Reinforcement Learning',  value: 'reinforcement learning' },
  { label: 'RAG / Retrieval AI',      value: 'retrieval augmented generation' },
  { label: 'AI Safety & Alignment',   value: 'AI safety alignment' },
  { label: 'Code Generation',         value: 'code generation' },
  { label: 'Video Generation',        value: 'video generation' },
]

const THINKING_STEPS = [
  'Scanning arXiv papers',
  'Checking Hugging Face',
  'Browsing GitHub repos',
  'Removing duplicates',
  'Asking Llama 3.1',
  'Formatting results',
]

const SKELETON_HEIGHTS = [280, 240, 310, 260, 295, 250]

export default function App() {
  const [developments, setDevelopments]     = useState([])
  const [loading, setLoading]               = useState(false)
  const [error, setError]                   = useState(null)
  const [sourceErrors, setSourceErrors]     = useState(null)
  const [hasSearched, setHasSearched]       = useState(false)
  const [searchMode, setSearchMode]         = useState(null)
  const [currentDomain, setCurrentDomain]   = useState(null)
  const [domainInput, setDomainInput]       = useState('')
  const [selectedPreset, setSelectedPreset] = useState('')
  const [thinkStep, setThinkStep]           = useState(0)
  const [chatProject, setChatProject]       = useState(null)

  // Cycle through thinking messages while loading
  useEffect(() => {
    if (!loading) { setThinkStep(0); return }
    const t = setInterval(() => setThinkStep(s => (s + 1) % THINKING_STEPS.length), 2000)
    return () => clearInterval(t)
  }, [loading])

  const fetchDevelopments = async (domain = null) => {
    setLoading(true)
    setError(null)
    setSourceErrors(null)
    setDevelopments([])
    setHasSearched(true)
    setSearchMode(domain ? 'domain' : 'general')
    setCurrentDomain(domain)

    try {
      const base = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'
      const url  = domain
        ? `${base}/api/developments?domain=${encodeURIComponent(domain)}`
        : `${base}/api/developments`

      const response = await fetch(url)
      const data     = await response.json()

      if (!response.ok) throw new Error(data.detail || 'Failed to fetch developments')

      setDevelopments(data.developments)
      if (data.source_errors?.length) setSourceErrors(data.source_errors)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handlePresetChange = (e) => {
    const val = e.target.value
    setSelectedPreset(val)
    setDomainInput(val)
  }

  const handleInputChange = (e) => {
    setDomainInput(e.target.value)
    setSelectedPreset('')
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && domainInput.trim() && !loading)
      fetchDevelopments(domainInput.trim())
  }

  const sourceCounts = SOURCES.reduce((acc, src) => {
    acc[src] = developments.filter(d => d.source === src).length
    return acc
  }, {})

  if (chatProject) {
    return <ChatPage project={chatProject} onBack={() => setChatProject(null)} />
  }

  return (
    <div className="app">

      {/* ── Animated background blobs ── */}
      <div className="bg-blobs" aria-hidden="true">
        <div className="blob blob-1" />
        <div className="blob blob-2" />
        <div className="blob blob-3" />
      </div>

      {/* ── Header ── */}
      <header className="header">
        <div className="header-inner">

          <div className="header-tag">
            <span className="tag-dot" />
            Live · arXiv · Hugging Face · GitHub
          </div>

          <h1 className="headline">
            Track what's new<br />
            in&nbsp;<span className="headline-highlight">AI</span>&nbsp;today
          </h1>

          <p className="subheadline">
            Research papers, model releases, and open-source projects —
            <br className="break-md" />
            summarised in plain English by Llama&nbsp;3.1
          </p>

          {/* General button */}
          <button
            onClick={() => fetchDevelopments(null)}
            disabled={loading}
            className="fetch-btn"
            aria-label="Find recent AI developments"
          >
            <span className="fetch-btn-glow" />
            {loading && searchMode === 'general'
              ? <><span className="btn-ring" />Scanning sources…</>
              : <><span className="btn-flash">⚡</span>Find Recent AI Developments</>
            }
          </button>

          {/* ── Domain search ── */}
          <div className="divider"><span>or search by domain</span></div>

          <div className="search-row">
            <div className="select-wrap">
              <select
                value={selectedPreset}
                onChange={handlePresetChange}
                disabled={loading}
                className="domain-select"
                aria-label="Select a preset domain"
              >
                <option value="">Choose a domain…</option>
                {PRESET_DOMAINS.map(d => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
              <span className="select-chevron" aria-hidden="true">▾</span>
            </div>

            <input
              type="text"
              value={domainInput}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              disabled={loading}
              placeholder="or type any domain…"
              className="domain-input"
              aria-label="Type a custom domain"
            />

            <button
              onClick={() => fetchDevelopments(domainInput.trim())}
              disabled={loading || !domainInput.trim()}
              className="search-btn"
              aria-label="Search domain"
            >
              {loading && searchMode === 'domain'
                ? <span className="btn-ring btn-ring--sm" />
                : 'Search →'
              }
            </button>
          </div>

        </div>
      </header>

      {/* ── Main ── */}
      <main className="main">

        {/* Thinking loader */}
        {loading && (
          <div className="loader-wrap">
            <div className="thinking-indicator">
              <div className="wave-dots">
                <span /><span /><span />
              </div>
              <p className="thinking-msg" key={thinkStep}>
                {THINKING_STEPS[thinkStep]}…
              </p>
            </div>

            <div className="cards-grid">
              {SKELETON_HEIGHTS.map((h, i) => (
                <div
                  key={i}
                  className="skeleton-card"
                  style={{ height: h, animationDelay: `${i * 0.12}s` }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="banner banner--error">
            <span className="banner-icon">⚠</span>
            <div>
              <strong>Could not load results</strong>
              <p>{error}</p>
            </div>
          </div>
        )}

        {/* Partial source warnings */}
        {!loading && sourceErrors && (
          <div className="banner banner--warn">
            <span className="banner-icon">ℹ</span>
            <div>
              <strong>Some sources had issues</strong>
              <ul>{sourceErrors.map((e, i) => <li key={i}>{e}</li>)}</ul>
            </div>
          </div>
        )}

        {/* Results */}
        {!loading && developments.length > 0 && (
          <>
            <div className="results-bar">
              <div className="results-left">
                {searchMode === 'domain' && currentDomain && (
                  <span className="domain-tag">
                    <span aria-hidden="true">🔎</span> {currentDomain}
                  </span>
                )}
                <span className="results-count">
                  {developments.length} result{developments.length !== 1 ? 's' : ''}
                </span>
              </div>
              <div className="source-pills">
                {SOURCES.map(src => sourceCounts[src] > 0
                  ? <span key={src} className={`pill pill--${src.replace(' ','-').toLowerCase()}`}>
                      {src}&nbsp;({sourceCounts[src]})
                    </span>
                  : null
                )}
              </div>
            </div>

            <div className="cards-grid">
              {developments.map((dev, i) => (
                <DevelopmentCard key={i} development={dev} index={i} onChat={setChatProject} />
              ))}
            </div>
          </>
        )}

        {/* Initial empty */}
        {!loading && !error && !hasSearched && (
          <div className="empty-state">
            <div className="empty-orb" aria-hidden="true" />
            <h2>Nothing here yet</h2>
            <p>
              Hit the button above for the latest across all of AI,
              or pick a domain to go deeper into a specific area.
            </p>
          </div>
        )}

        {/* Domain returned nothing */}
        {!loading && !error && hasSearched && developments.length === 0 && (
          <div className="empty-state">
            <div className="empty-orb empty-orb--dim" aria-hidden="true" />
            <h2>No results{currentDomain ? ` for "${currentDomain}"` : ''}</h2>
            <p>
              {searchMode === 'domain'
                ? 'Try a shorter or broader term.'
                : 'All sources returned empty. Try again in a moment.'}
            </p>
          </div>
        )}

      </main>
    </div>
  )
}
