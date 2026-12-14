import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'

export type CommandItem = {
  id: string
  label: string
  category: string
  hint?: string
  action: () => void
}

type Props = {
  items: CommandItem[]
  onClose: () => void
}

export function CommandPalette({ items, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const normalized = query.trim().toLowerCase()
  const filtered = normalized
    ? items.filter((item) =>
      item.label.toLowerCase().includes(normalized)
      || item.category.toLowerCase().includes(normalized)
      || (item.hint?.toLowerCase().includes(normalized) ?? false)
    )
    : items
  const safeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1))

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActiveIndex((current) => Math.min(current + 1, Math.max(0, filtered.length - 1)))
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveIndex((current) => Math.max(0, current - 1))
      } else if (event.key === 'Enter' && filtered[safeIndex]) {
        event.preventDefault()
        filtered[safeIndex].action()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [filtered, safeIndex, onClose])

  return (
    <div className="cmdk-backdrop" onClick={onClose}>
      <section className="cmdk-dialog" role="dialog" aria-modal="true" aria-label="Command palette" onClick={(event) => event.stopPropagation()}>
        <div className="cmdk-input-row">
          <Search size={16} />
          <input
            autoFocus
            value={query}
            onChange={(event) => { setQuery(event.target.value); setActiveIndex(0) }}
            placeholder="Jump to workspace, session, or action…"
            aria-label="Search commands"
          />
          <kbd>ESC</kbd>
        </div>
        <div className="cmdk-list">
          {filtered.map((item, index) => (
            <button
              key={item.id}
              type="button"
              className={`cmdk-item ${index === safeIndex ? 'active' : ''}`}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => { item.action(); onClose() }}
            >
              <span>{item.label}</span>
              <small>{item.hint ? `${item.category} · ${item.hint}` : item.category}</small>
            </button>
          ))}
          {!filtered.length && <p className="eval-guide-note" style={{ padding: '12px' }}>No matching commands.</p>}
        </div>
      </section>
    </div>
  )
}
