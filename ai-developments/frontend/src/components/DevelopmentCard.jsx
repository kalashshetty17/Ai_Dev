import { useState } from 'react'

const SOURCE_CFG = {
  'arXiv':        { color: '#f97316', dot: '#f97316', label: 'arXiv' },
  'Hugging Face': { color: '#fbbf24', dot: '#fbbf24', label: 'Hugging Face' },
  'GitHub':       { color: '#a78bfa', dot: '#a78bfa', label: 'GitHub' },
}
const DEFAULT_CFG = { color: '#64748b', dot: '#64748b', label: 'Source' }

export default function DevelopmentCard({ development, index, onChat }) {
  const [open, setOpen] = useState(false)
  const cfg = SOURCE_CFG[development.source] || DEFAULT_CFG

  return (
    <article
      className="card"
      style={{ animationDelay: `${index * 0.07}s` }}
    >
      {/* Coloured top-edge accent line */}
      <div className="card-accent" style={{ background: cfg.color }} />

      {/* Source + badge row */}
      <div className="card-header">
        <span className="source-dot" style={{ background: cfg.dot }} />
        <span className="source-label" style={{ color: cfg.color }}>
          {cfg.label}
        </span>
      </div>

      {/* Title */}
      <h3 className="card-title">{development.title}</h3>

      {/* Summary */}
      <p className="card-summary">{development.summary}</p>

      {/* Expandable section — CSS grid trick for smooth height animation */}
      <div className={`card-details${open ? ' card-details--open' : ''}`}>
        <div className="card-details-inner">
          <div className="details-content">
            <div className="detail-block">
              <span className="detail-label">Key Innovation</span>
              <p className="detail-text">{development.key_innovation}</p>
            </div>
            <div className="detail-block">
              <span className="detail-label">Why It Matters</span>
              <p className="detail-text">{development.why_it_matters}</p>
            </div>
            <div className="detail-block">
              <span className="detail-label">Real-World Use</span>
              <p className="detail-text">{development.real_world_use_case}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="card-footer">
        <button
          className="expand-btn"
          onClick={() => setOpen(v => !v)}
          aria-expanded={open}
        >
          <span className={`expand-chevron${open ? ' expand-chevron--open' : ''}`}>›</span>
          {open ? 'Less' : 'More'}
        </button>
        <a
          href={development.url}
          target="_blank"
          rel="noopener noreferrer"
          className="source-link"
        >
          Source ↗
        </a>
      </div>

      {/* Chat CTA */}
      <button
        className="chat-cta-btn"
        onClick={() => onChat(development)}
        style={{ '--accent': cfg.color }}
      >
        <span className="chat-cta-icon">💬</span>
        Chat about this project
      </button>
    </article>
  )
}
