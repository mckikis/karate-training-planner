import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { byOrder, orderedTypes, tagClass, TRAINING_GROUPS, TRAINING_TAGS, type Training, trainingTitle } from '../model'
import { me, saveOrder, useData } from '../cloud'
import { exerciseCount, formatDate, formatDuration, trainingPlan } from '../time'
import { EmptyState, Footer, PageHeader, SettingsLink } from '../components'
import { SortableList } from '../sortable'
import { ActiveFilters, FilterButton, FilterOption, FilterSection, FilterSheet, toggleIn } from '../filterSheet'

type SortBy = 'custom' | 'newest' | 'oldest'
type Done = 'all' | 'done' | 'notDone'

/** Filters of the trainings (the name is searched in the search field). */
interface TrainingFilter {
  tags: string[]
  groups: string[]
  authors: string[] | null // names in lower case; null = only me (default), empty = everybody
  done: Done
  sortBy: SortBy
}

const NO_FILTER: TrainingFilter = { tags: [], groups: [], authors: null, done: 'all', sortBy: 'custom' }
const SORT_LABEL: Record<SortBy, string> = { custom: 'Vlastné poradie', newest: 'Najnovšie', oldest: 'Najstaršie' }
const DONE_LABEL: Record<Done, string> = { all: 'Všetky', done: 'Odtrénované', notDone: 'Neodtrénované' }

const authorKey = (name: string) => name.trim().toLowerCase()

function filterCount(f: TrainingFilter): number {
  const authors = f.authors === null ? 0 : Math.max(1, f.authors.length)
  return f.tags.length + f.groups.length + authors + Number(f.done !== 'all') + Number(f.sortBy !== 'custom')
}

/** Newest date first; on the same day the later start time first. */
function byDateDesc(a: Training, b: Training): number {
  return b.date.localeCompare(a.date) || (b.startTime ?? '').localeCompare(a.startTime ?? '') || b.id.localeCompare(a.id)
}

export default function TrainingsPage() {
  const data = useData()
  // All trainings the coach may see; the author filter shows only their own by default.
  const trainings = data.trainings
  const [sorting, setSorting] = useState(false)
  const [showHidden, setShowHidden] = useState(false)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<TrainingFilter>(NO_FILTER)
  const [showFilters, setShowFilters] = useState(false)
  if (!data.ready) return null

  const query = search.trim().toLowerCase()
  const { tags: tagFilter, groups, done, sortBy } = filters
  const authorFilter = filters.authors ?? [authorKey(me().name)]
  const filtering = !!query || tagFilter.length > 0 || groups.length > 0 || filters.authors !== null || done !== 'all'
  const matches = (t: Training) =>
    (!query || trainingTitle(t).toLowerCase().includes(query)) &&
    (!tagFilter.length || tagFilter.includes(t.tag)) &&
    (!groups.length || groups.includes(t.group ?? '')) &&
    (!authorFilter.length || authorFilter.includes(authorKey(t.createdByName))) &&
    (done === 'all' || (done === 'done') === !!t.done)
  const sortFn =
    sortBy === 'newest' ? byDateDesc : sortBy === 'oldest' ? (a: Training, b: Training) => byDateDesc(b, a) : byOrder

  const allActive = trainings.filter((t) => !t.hidden)
  const active = allActive.filter(matches).sort(sortFn)
  const hidden = trainings.filter((t) => t.hidden && matches(t)).sort(sortFn)
  // Older trainings may have a type that is no longer in the list – offer it in the filter too.
  // Built-in types, types added by coaches, and old types still used by some training.
  const tags = orderedTypes(
    [...TRAINING_TAGS, ...data.trainingTypes.map((t) => t.name), ...trainings.map((t) => t.tag).filter(Boolean)],
    data.tagOrder,
  )
  // Dragging only makes sense in the user's own order with nothing filtered out.
  const canSort = allActive.length > 1 && sortBy === 'custom' && !filtering

  return (
    <div className="page">
      <PageHeader
        title="Tréningy"
        right={
          <>
            {(canSort || sorting) && (
              sorting ? (
                <button type="button" className="text-button sort-done" onClick={() => setSorting(false)}>
                  Hotovo
                </button>
              ) : (
                <button
                  type="button"
                  className="icon-button sort-button"
                  aria-label="Usporiadať tréningy"
                  title="Usporiadať"
                  onClick={() => setSorting(true)}
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 6h10M4 12h10M4 18h10M18 4v16M15.5 6.5 18 4l2.5 2.5M15.5 17.5 18 20l2.5-2.5" />
                  </svg>
                </button>
              )
            )}
            {!sorting && <FilterButton count={filterCount(filters)} onClick={() => setShowFilters(true)} />}
            <SettingsLink />
          </>
        }
      />


      {allActive.length > 0 && !sorting && (
        <input
          className="search"
          type="search"
          placeholder="Hľadať tréning"
          aria-label="Hľadať tréning podľa názvu"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}

      {!sorting && (
        <ActiveFilters
          items={[
            ...tagFilter.map((x) => ({ key: `t-${x}`, label: x, remove: () => setFilters({ ...filters, tags: tagFilter.filter((y) => y !== x) }) })),
            ...groups.map((x) => ({ key: `g-${x}`, label: x, remove: () => setFilters({ ...filters, groups: groups.filter((y) => y !== x) }) })),
            ...(filters.authors === null
              ? []
              : filters.authors.length === 0
                ? [{ key: 'a-all', label: 'Všetci autori', remove: () => setFilters({ ...filters, authors: null }) }]
                : filters.authors.map((x) => ({
                    key: `a-${x}`,
                    label: trainings.find((t) => authorKey(t.createdByName) === x)?.createdByName ?? x,
                    remove: () => {
                      const rest = authorFilter.filter((y) => y !== x)
                      setFilters({ ...filters, authors: rest.length ? rest : null })
                    },
                  }))),
            ...(done !== 'all' ? [{ key: 'done', label: DONE_LABEL[done], remove: () => setFilters({ ...filters, done: 'all' as Done }) }] : []),
            ...(sortBy !== 'custom' ? [{ key: 'sort', label: SORT_LABEL[sortBy], remove: () => setFilters({ ...filters, sortBy: 'custom' as SortBy }) }] : []),
          ]}
        />
      )}

      {showFilters && (
        <TrainingFilterSheet
          value={filters}
          onApply={setFilters}
          onClose={() => setShowFilters(false)}
          trainings={trainings}
          tags={tags}
        />
      )}

      {allActive.length === 0 ? (
        <EmptyState
          title="Žiadne dostupné tréningy"
          text="Vyber cvičenia, zadaj série a počty opakovaní pre vypočítanie celkovej dĺžky tréningu."
          action={<Link to="/trainings/new" className="button button-primary">Vytvoriť prvý tréning</Link>}
        />
      ) : sorting ? (
        <>
          <p className="hint">Tréning posunieš potiahnutím za ⠿ vpravo.</p>
          <SortableList
            items={active}
            getId={(t) => t.id}
            onReorder={(list) => saveOrder('trainings', list.map((t) => t.id))}
            renderItem={(t, handle) => <TrainingRow training={t} handle={handle} />}
          />
        </>
      ) : active.length === 0 ? (
        <EmptyState title="Nič sa nenašlo" text="Žiadny tréning nezodpovedá filtru." />
      ) : (
        <ul className="list">
          {active.map((t) => (
            <li key={t.id}>
              <TrainingRow training={t} />
            </li>
          ))}
        </ul>
      )}

      {hidden.length > 0 && !sorting && (
        <section className="group hidden-section">
          <button type="button" className="more-button" onClick={() => setShowHidden(!showHidden)}>
            {showHidden ? 'Zavrieť skryté tréningy' : `Skryté tréningy (${hidden.length})`}
          </button>
          {showHidden && (
            <ul className="list">
              {hidden.map((t) => (
                <li key={t.id}>
                  <TrainingRow training={t} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <Footer />

      {allActive.length > 0 && !sorting && (
        <Link to="/trainings/new" className="fab">+ Nový tréning</Link>
      )}
    </div>
  )
}

/** Panel with the filters of the trainings; applied with "Použiť filtre". */
function TrainingFilterSheet({
  value,
  onApply,
  onClose,
  trainings,
  tags,
}: {
  value: TrainingFilter
  onApply: (value: TrainingFilter) => void
  onClose: () => void
  trainings: Training[]
  tags: string[]
}) {
  const myKey = authorKey(me().name)
  // the panel shows the default author (me) ticked
  const [draft, setDraft] = useState<TrainingFilter>({ ...value, authors: value.authors ?? [myKey] })
  const set = (patch: Partial<TrainingFilter>) => setDraft({ ...draft, ...patch })
  const draftAuthors = draft.authors ?? [myKey]
  // only types, groups and authors that some training has
  const usedTags = tags.filter((t) => trainings.some((x) => x.tag === t))
  const usedGroups = TRAINING_GROUPS.filter((g) => trainings.some((x) => x.group === g))
  // authors with some training – and me, the default author, even without one
  const people = [
    ...new Map([
      [myKey, me().name.trim()],
      ...trainings.map((t) => [authorKey(t.createdByName), t.createdByName.trim()] as [string, string]),
    ]).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], 'sk'))

  return (
    <FilterSheet
      onClose={onClose}
      onClear={() => setDraft({ ...NO_FILTER, authors: [myKey] })}
      onApply={() =>
        onApply({ ...draft, authors: draftAuthors.length === 1 && draftAuthors[0] === myKey ? null : draftAuthors })
      }
    >
      <FilterSection title="Zoradiť">
        {(Object.keys(SORT_LABEL) as SortBy[]).map((k) => (
          <FilterOption key={k} on={draft.sortBy === k} onClick={() => set({ sortBy: k })}>
            {SORT_LABEL[k]}
          </FilterOption>
        ))}
      </FilterSection>
      <FilterSection title="Typ tréningu">
        <FilterOption on={draft.tags.length === 0} onClick={() => set({ tags: [] })}>
          Všetky
        </FilterOption>
        {usedTags.map((t) => (
          <FilterOption key={t} on={draft.tags.includes(t)} onClick={() => set({ tags: toggleIn(draft.tags, t) })}>
            <span className={`tag-dot tinted ${tagClass(t)}`} aria-hidden="true" /> {t}
          </FilterOption>
        ))}
      </FilterSection>
      <FilterSection title="Pre koho">
        <FilterOption on={draft.groups.length === 0} onClick={() => set({ groups: [] })}>
          Všetci
        </FilterOption>
        {usedGroups.map((g) => (
          <FilterOption key={g} on={draft.groups.includes(g)} onClick={() => set({ groups: toggleIn(draft.groups, g) })}>
            {g}
          </FilterOption>
        ))}
      </FilterSection>
      <FilterSection title="Odtrénované">
        {(Object.keys(DONE_LABEL) as Done[]).map((k) => (
          <FilterOption key={k} on={draft.done === k} onClick={() => set({ done: k })}>
            {DONE_LABEL[k]}
          </FilterOption>
        ))}
      </FilterSection>
      <FilterSection title="Autor">
        <FilterOption on={draftAuthors.length === 0} onClick={() => set({ authors: [] })}>
          Všetci
        </FilterOption>
        {people.map(([key, name]) => (
          <FilterOption key={key} on={draftAuthors.includes(key)} onClick={() => set({ authors: toggleIn(draftAuthors, key) })}>
            {name}
            {key === myKey && <span className="me-dot" title="Ty" aria-label="(ty)" />}
          </FilterOption>
        ))}
      </FilterSection>
    </FilterSheet>
  )
}

function TrainingRow({ training: t, handle }: { training: Training; handle?: ReactNode }) {
  const tint = tagClass(t.tag)
  const className = 'row training-row'
  const content = (
    <>
      <span className="row-main">
        <span className="row-title">
          {t.private && <span aria-label="Súkromný">🔒 </span>}
          {trainingTitle(t)}
        </span>
        <span className="row-sub">
          {formatDate(t.date)}
          {t.startTime && ` · ${t.startTime}`} · {t.mainText !== undefined ? 'hlavná časť napísaná ručne' : exerciseCount(t.items.length)}
          {t.coach && ` · ${t.coach}`}
        </span>
        {t.description && <span className="row-desc">{t.description}</span>}
        <span className="row-sub">Autor: {t.createdByName}</span>
        <span className="tag-row">
          {t.tag && <span className={`tag ${tint ? `tinted ${tint}` : ''}`}>{t.tag}</span>}
          {t.group && <span className="tag">{t.group}</span>}
          {t.done && <span className="tag tag-done">✓ Odtrénovaný</span>}
        </span>
      </span>
      <span className="row-time">{formatDuration(trainingPlan(t).total)}</span>
    </>
  )
  if (handle) {
    return (
      <div className={className}>
        {content}
        {handle}
      </div>
    )
  }
  return (
    <Link to={`/trainings/${t.id}`} className={`${className} ${t.hidden ? 'row-hidden' : ''}`}>
      {content}
    </Link>
  )
}
