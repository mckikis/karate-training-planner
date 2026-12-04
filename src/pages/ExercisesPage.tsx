import { useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { byFavoriteThenOrder, byOrder, exerciseMedia, type Exercise } from '../model'
import {
  canDeleteExercise,
  deleteExercise,
  me,
  saveOrder,
  setFavorite,
  setHiddenMany,
  useData,
} from '../cloud'
import { timingSummary, variantCount } from '../time'
import { ActionIcon, EmptyState, Footer, PageHeader, SettingsLink, StarButton, Thumb } from '../components'
import { confirmDialog } from '../confirm'
import {
  activeFilters,
  ExerciseActiveFilters,
  defaultAuthors,
  ExerciseFilterSheet,
  NO_FILTER,
  passesFilter,
  type ExerciseFilter,
} from '../exerciseFilters'
import { FilterButton } from '../filterSheet'
import { useSettings } from '../settings'
import { SortableList } from '../sortable'
import { EquipmentDots } from '../equipment'

/** How many exercises of each category are shown before "Zobraziť viac". */
const SHOW_FIRST = 7

export default function ExercisesPage() {
  const data = useData()
  const categories = [...data.categories].sort(byOrder)
  const { autoplayVideos } = useSettings()
  // All exercises the coach may see; the author filter shows by default their own and the club ones.
  const exercises = data.exercises

  const [search, setSearch] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  // Category whose exercises are being reordered (the ⇅ icon above its first exercise).
  const [sortingId, setSortingId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string[]>([])
  const [filters, setFilters] = useState<ExerciseFilter>(NO_FILTER)
  // Exercises marked by a long press – they can be hidden or deleted together.
  const [selected, setSelected] = useState<string[]>([])

  if (!data.ready) return null
  const sorting = sortingId !== null

  const query = sorting ? '' : search.trim().toLowerCase()
  // Variants are not in the list – they are shown in the detail of their exercise.
  const variantsOf = new Map<string, Exercise[]>()
  for (const v of exercises) {
    if (v.parentId && !v.hidden) variantsOf.set(v.parentId, [...(variantsOf.get(v.parentId) ?? []), v])
  }
  const nameOf = new Map(data.exercises.map((e) => [e.id, e.name]))
  const authorsByDefault = defaultAuthors(exercises, me().name)
  // Hidden exercises (also hidden variants) are shown only with the "Skryté" filter.
  const active = filters.hidden ? exercises.filter((e) => e.hidden) : exercises.filter((e) => !e.hidden && !e.parentId)
  // Searching also finds an exercise by the name of its variant.
  const matches = (e: Exercise) =>
    e.name.toLowerCase().includes(query) || (variantsOf.get(e.id) ?? []).some((v) => v.name.toLowerCase().includes(query))
  const visible = active.filter(
    (e) =>
      (!query || matches(e)) &&
      passesFilter(e, { ...filters, hidden: false }, variantsOf.get(e.id), authorsByDefault),
  )
  const filtering = !!query || activeFilters(filters) > 0
  const selecting = selected.length > 0
  const selectedExercises = data.exercises.filter((e) => selected.includes(e.id))

  function toggleSelected(id: string) {
    setSelected((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))
  }

  function hideSelected() {
    // In "Skryté" the marked exercises are shown again, otherwise hidden.
    setHiddenMany(selected, !filters.hidden)
    setSelected([])
  }

  async function deleteSelected() {
    const ok = await confirmDialog(
      `Natrvalo vymazať označené cviky (${selected.length})? Zmiznú aj ostatným trénerom aj s ich variantmi. Tréningy, ktoré ich obsahujú, ich ponechajú.`,
      { confirmLabel: 'Vymazať', danger: true },
    )
    if (!ok) return
    selectedExercises.forEach((e) => deleteExercise(e))
    setSelected([])
  }
  const shownCategories = categories.filter((c) => visible.some((e) => e.categoryId === c.id))

  function toggleExpanded(id: string) {
    setExpanded((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))
  }

  return (
    <div className="page">
      <PageHeader
        title="Cviky"
        right={
          <>
            <Link to="/categories" className="icon-button" aria-label="Kategórie – poradie a nová kategória" title="Kategórie">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 6h10M4 12h10M4 18h10M18 4v16M15.5 6.5 18 4l2.5 2.5M15.5 17.5 18 20l2.5-2.5" />
              </svg>
            </Link>
            {!sorting && <FilterButton count={activeFilters(filters)} onClick={() => setShowFilters(true)} />}
            <SettingsLink />
          </>
        }
      />

      {sorting ? (
        <p className="hint">Cvik posunieš potiahnutím za ⠿ vpravo.</p>
      ) : (
        <input
          className="search"
          type="search"
          placeholder="Hľadať cvik"
          aria-label="Hľadať cvik"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}


      {!sorting && (
        <ExerciseActiveFilters value={filters} onChange={setFilters} categories={categories} exercises={exercises} />
      )}

      {showFilters && (
        <ExerciseFilterSheet
          value={filters}
          onApply={setFilters}
          onClose={() => setShowFilters(false)}
          exercises={exercises}
          categories={categories}
          myName={me().name}
        />
      )}


      {visible.length === 0 ? (
        filters.hidden ? (
          <EmptyState title="Žiadne skryté cviky" text="Skrytý cvik sa objaví tu. Odkryješ ho v jeho detaile tlačidlom Zobraziť." />
        ) : filtering ? (
          <EmptyState title="Nič sa nenašlo" text="Skús iný názov alebo zruš niektorý filter." />
        ) : (
          <EmptyState title="Zatiaľ žiadne cviky" text="Pridaj prvý cvik do tejto kategórie." />
        )
      ) : (
        shownCategories.map((c) => {
          const inCategory = visible.filter((e) => e.categoryId === c.id)
          const head = (
            <div className="group-head">
              <h2 className="group-title">{c.name}</h2>
              {sortingId === c.id ? (
                <button type="button" className="text-button sort-done" onClick={() => setSortingId(null)}>
                  Hotovo
                </button>
              ) : (
                inCategory.length > 1 && (
                  <button
                    type="button"
                    className="icon-button sort-button"
                    aria-label={`Usporiadať cviky: ${c.name}`}
                    title="Usporiadať"
                    onClick={() => {
                      setSortingId(c.id)
                      setSearch('')
                    }}
                  >
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M7 4v16M3.5 7.5 7 4l3.5 3.5M17 20V4M13.5 16.5 17 20l3.5-3.5" />
                    </svg>
                  </button>
                )
              )}
            </div>
          )
          if (sortingId === c.id) {
            return (
              <section key={c.id} className="group">
                {head}
                <SortableList
                  items={[...inCategory].sort(byOrder)}
                  getId={(e) => e.id}
                  onReorder={(list) => saveOrder('exercises', list.map((e) => e.id))}
                  renderItem={(e, handle) => (
                    <ExerciseRow exercise={e} handle={handle} play={autoplayVideos} variants={variantsOf.get(e.id)?.length} />
                  )}
                />
              </section>
            )
          }

          const sorted = [...inCategory].sort(byFavoriteThenOrder)
          // In "Všetky" show only the first 7 of each category (unless searching or opened).
          const limit = filters.categories.length !== 1 && !filtering && !expanded.includes(c.id)
          const shown = limit ? sorted.slice(0, SHOW_FIRST) : sorted
          return (
            <section key={c.id} className="group">
              {head}
              <ul className="list">
                {shown.map((e) => (
                  <li key={e.id}>
                    <ExerciseRow
                      exercise={e}
                      play={autoplayVideos}
                      variants={variantsOf.get(e.id)?.length}
                      parentName={e.parentId ? nameOf.get(e.parentId) : undefined}
                      selecting={selecting}
                      selected={selected.includes(e.id)}
                      onSelect={() => toggleSelected(e.id)}
                    />
                  </li>
                ))}
              </ul>
              {filters.categories.length !== 1 && !filtering && sorted.length > SHOW_FIRST && (
                <button type="button" className="more-button" onClick={() => toggleExpanded(c.id)}>
                  {expanded.includes(c.id) ? 'Zobraziť menej' : `Zobraziť viac (${sorted.length - SHOW_FIRST})`}
                </button>
              )}
            </section>
          )
        })
      )}

      <Footer />

      {!sorting && !selecting && (
        <Link to="/exercises/new" className="fab">
          + Nový cvik
        </Link>
      )}

      {selecting && (
        <div className="select-bar" role="toolbar" aria-label="Označené cviky">
          <button type="button" className="icon-button" aria-label="Zrušiť označenie" onClick={() => setSelected([])}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
          <span className="select-count">Označené: {selected.length}</span>
          <button type="button" className="button button-small button-ghost with-icon" onClick={hideSelected}>
            <ActionIcon name={filters.hidden ? 'show' : 'hide'} />
            {filters.hidden ? 'Zobraziť' : 'Skryť'}
          </button>
          {selectedExercises.every(canDeleteExercise) && (
            <button type="button" className="button button-small button-danger-ghost with-icon" onClick={deleteSelected}>
              <ActionIcon name="delete" />
              Vymazať
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** One exercise in the list. With a handle it is in "Usporiadať" mode and does not open. */
const LONG_PRESS_MS = 500

function ExerciseRow({
  exercise,
  handle,
  play,
  variants = 0,
  parentName,
  selecting = false,
  selected = false,
  onSelect,
}: {
  exercise: Exercise
  handle?: ReactNode
  play: boolean
  variants?: number
  parentName?: string
  selecting?: boolean
  selected?: boolean
  onSelect?: () => void
}) {
  const timer = useRef<number | undefined>(undefined)
  const startAt = useRef({ x: 0, y: 0 })
  const longPressed = useRef(false)

  const cancelPress = () => window.clearTimeout(timer.current)
  const press = {
    onPointerDown: (e: { clientX: number; clientY: number }) => {
      if (!onSelect) return
      longPressed.current = false
      startAt.current = { x: e.clientX, y: e.clientY }
      cancelPress()
      timer.current = window.setTimeout(() => {
        longPressed.current = true
        navigator.vibrate?.(30)
        onSelect()
      }, LONG_PRESS_MS)
    },
    onPointerMove: (e: { clientX: number; clientY: number }) => {
      // scrolling is not a long press
      if (Math.abs(e.clientX - startAt.current.x) > 10 || Math.abs(e.clientY - startAt.current.y) > 10) cancelPress()
    },
    onPointerUp: cancelPress,
    onPointerCancel: cancelPress,
    onPointerLeave: cancelPress,
    onContextMenu: (e: MouseEvent) => {
      if (onSelect) e.preventDefault()
    },
  }

  function onClick(e: MouseEvent) {
    if (longPressed.current) {
      e.preventDefault()
      longPressed.current = false
      return
    }
    if (selecting) {
      e.preventDefault()
      onSelect?.()
    }
  }

  const media = exerciseMedia(exercise)
  const content = (
    <>
      <Thumb {...media} label={exercise.name} play={play} />
      <span className="row-main">
        <span className="row-title">
          {exercise.private && <span aria-label="Súkromný">🔒 </span>}
          {exercise.name}
        </span>
        <span className="row-sub">
          {parentName ? `Variant cviku ${parentName}` : timingSummary(exercise)}
        </span>
        {(variants > 0 || !!exercise.equipment?.length) && (
          <span className="row-tags">
            {variants > 0 && <span className="variant-badge">{variantCount(variants)}</span>}
            <EquipmentDots equipment={exercise.equipment} />
          </span>
        )}
      </span>
    </>
  )

  if (handle) {
    return (
      <div className="row">
        {content}
        {handle}
      </div>
    )
  }

  return (
    <div className={`row selectable-row ${exercise.hidden ? 'row-hidden' : ''} ${selected ? 'row-selected' : ''}`} {...press}>
      <Link to={`/exercises/${exercise.id}`} className="row-link" onClick={onClick} draggable={false}>
        {content}
      </Link>
      {selecting ? (
        <span className={`select-mark ${selected ? 'select-mark-on' : ''}`} aria-hidden="true">
          {selected ? '✓' : ''}
        </span>
      ) : !exercise.hidden && (
        <StarButton
          on={!!exercise.favorite}
          label={exercise.name}
          onToggle={() => setFavorite(exercise.id, !exercise.favorite)}
        />
      )}
    </div>
  )
}
