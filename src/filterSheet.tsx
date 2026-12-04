import { useEffect, useRef, useState, type ReactNode } from 'react'

/*
 * Filter panel that slides down from the top (Cviky, Tréningy, picking exercises for a training):
 * "‹ Filtre" closes it, "Vymazať všetko" clears the choices, "Použiť filtre" applies them.
 * The choices are a draft until "Použiť filtre".
 */

/** Funnel icon in the page header; the number of active filters in a small badge. */
export function FilterButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`icon-button filter-button ${count > 0 ? 'filter-button-on' : ''}`}
      aria-label={count > 0 ? `Filtre (${count})` : 'Filtre'}
      title="Filtre"
      onClick={onClick}
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 5h18l-7 8.5V19l-4 2v-7.5L3 5z" />
      </svg>
      {count > 0 && <span className="filter-badge">{count}</span>}
    </button>
  )
}

export function FilterSheet({
  onClose,
  onClear,
  onApply,
  children,
}: {
  onClose: () => void
  onClear: () => void
  onApply: () => void
  children: ReactNode
}) {
  // Closing: the panel slides back up, then it is removed.
  const [closing, setClosing] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const close = () => {
    if (closing) return
    setClosing(true)
    timer.current = window.setTimeout(onClose, 260)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  return (
    <div className={`filter-layer ${closing ? 'filter-closing' : ''}`} role="dialog" aria-modal="true" aria-label="Filtre">
      <div className="filter-backdrop" onClick={close} />
      <div className="filter-sheet">
        <header className="filter-head">
          <button type="button" className="text-button filter-back" onClick={close}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
            Filtre
          </button>
          <button type="button" className="text-button filter-clear" onClick={onClear}>
            Vymazať všetko
          </button>
        </header>
        <div className="filter-body">{children}</div>
        <div className="filter-foot">
          <button
            type="button"
            className="button button-primary button-wide"
            onClick={() => {
              onApply()
              close()
            }}
          >
            Použiť filtre
          </button>
        </div>
      </div>
    </div>
  )
}

export function FilterSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="filter-section">
      <h3 className="filter-title">{title}</h3>
      <div className="filter-options">{children}</div>
    </section>
  )
}

export function FilterOption({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`filter-option ${on ? 'filter-option-on' : ''}`} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  )
}

/** Adds the value to the list, or removes it when it is there. */
export function toggleIn<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value]
}

/** The applied filters under the search field – ✕ removes one. */
export function ActiveFilters({ items }: { items: { key: string; label: ReactNode; remove: () => void }[] }) {
  if (items.length === 0) return null
  return (
    <div className="chips active-filters" aria-label="Použité filtre">
      {items.map((item) => (
        <button key={item.key} type="button" className="chip chip-on active-filter" onClick={item.remove}>
          {item.label} <span aria-hidden="true">✕</span>
          <span className="visually-hidden">zrušiť filter</span>
        </button>
      ))}
    </div>
  )
}
