import { useState } from 'react'
import type { Category, Exercise } from './model'
import { equipmentByGroup } from './equipment'
import { ActiveFilters, FilterOption, FilterSection, FilterSheet, toggleIn } from './filterSheet'

/*
 * Filters of the exercises – in the library (Cviky) and when picking exercises for a training:
 * categories, equipment, author, favourites and hidden ones. The name is searched in the search field.
 * Hidden exercises are shown only with the "Skryté" filter on.
 */

export interface ExerciseFilter {
  categories: string[] // category ids; empty = all
  equipment: string[] // names of items, NO_EQUIPMENT = without equipment; empty = any
  authors: string[] | null // authorKey(); null = default (me + club exercises), empty = everybody
  favorites: boolean
  hidden: boolean
}

export const NO_EQUIPMENT = '__none__'
export const NO_FILTER: ExerciseFilter = { categories: [], equipment: [], authors: null, favorites: false, hidden: false }

export function activeFilters(f: ExerciseFilter): number {
  const authors = f.authors === null ? 0 : Math.max(1, f.authors.length)
  return f.categories.length + f.equipment.length + authors + Number(f.favorites) + Number(f.hidden)
}

/**
 * Authors shown without a filter: the logged-in coach and the authors of the club exercises
 * (starter exercises and the admin's ones) – so a new coach still sees the club's exercises.
 */
export function defaultAuthors(exercises: Exercise[], myName: string): string[] {
  const keys = new Set([authorKey(myName)])
  for (const e of exercises) if (!e.parentId && (e.isDefault || e.byAdmin)) keys.add(authorKey(e.createdByName))
  return [...keys]
}

/**
 * An author is a name: the starter exercises (author "Kristína") and the exercises of Kristína's
 * accounts are one author "Kristína".
 */
export function authorKey(name: string): string {
  return name.trim().toLowerCase()
}

/** Does the exercise (with its variants for the equipment) pass the filters (hidden aside)? */
export function passesFilter(e: Exercise, f: ExerciseFilter, variants: Exercise[] = [], defaults: string[] = []): boolean {
  const authors = f.authors ?? defaults
  if (f.categories.length && !f.categories.includes(e.categoryId)) return false
  if (f.favorites && !e.favorite && !variants.some((v) => v.favorite)) return false
  if (authors.length && !authors.includes(authorKey(e.createdByName))) return false
  if (f.equipment.length) {
    const items = [...(e.equipment ?? []), ...variants.flatMap((v) => v.equipment ?? [])].map((x) => x.toLowerCase())
    const ok = f.equipment.some((wanted) =>
      wanted === NO_EQUIPMENT ? items.length === 0 : items.includes(wanted.toLowerCase()),
    )
    if (!ok) return false
  }
  return true
}

/** Authors who have at least one of these exercises (variants do not count). */
function authors(exercises: Exercise[]): { key: string; name: string }[] {
  const map = new Map<string, string>()
  for (const e of exercises) {
    if (e.parentId) continue
    const key = authorKey(e.createdByName)
    if (!map.has(key)) map.set(key, e.createdByName.trim())
  }
  return [...map].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name, 'sk'))
}

/** Panel with the filters; the choices are applied with "Použiť filtre". */
export function ExerciseFilterSheet({
  value,
  onApply,
  onClose,
  exercises,
  categories,
  myName,
  withHidden = true,
}: {
  value: ExerciseFilter
  onApply: (value: ExerciseFilter) => void
  onClose: () => void
  exercises: Exercise[]
  categories: Category[]
  myName: string
  withHidden?: boolean
}) {
  const defaults = defaultAuthors(exercises, myName)
  // the panel shows the default authors ticked
  const [draft, setDraft] = useState<ExerciseFilter>({ ...value, authors: value.authors ?? defaults })
  const draftAuthors = draft.authors ?? defaults
  const set = (patch: Partial<ExerciseFilter>) => setDraft({ ...draft, ...patch })
  // only categories that have exercises here
  const usedCategories = categories.filter((c) => exercises.some((e) => e.categoryId === c.id && !e.parentId))
  // authors with some exercise – and me, the default author, even without one
  const people = authors(exercises)
  if (!people.some((a) => a.key === authorKey(myName))) people.push({ key: authorKey(myName), name: myName.trim() })

  return (
    <FilterSheet
      onClose={onClose}
      onClear={() => setDraft({ ...NO_FILTER, authors: defaults })}
      onApply={() => {
        // the same authors as by default are stored as "default", so they are no active filter
        const same = draftAuthors.length === defaults.length && draftAuthors.every((a) => defaults.includes(a))
        onApply({ ...draft, authors: same ? null : draftAuthors })
      }}
    >
      <FilterSection title="Zobraziť">
        <FilterOption on={!draft.favorites && !draft.hidden} onClick={() => set({ favorites: false, hidden: false })}>
          Všetky
        </FilterOption>
        <FilterOption on={draft.favorites} onClick={() => set({ favorites: !draft.favorites })}>
          ★ Obľúbené
        </FilterOption>
        {withHidden && (
          <FilterOption on={draft.hidden} onClick={() => set({ hidden: !draft.hidden })}>
            Skryté
          </FilterOption>
        )}
      </FilterSection>

      <FilterSection title="Kategórie">
        <FilterOption on={draft.categories.length === 0} onClick={() => set({ categories: [] })}>
          Všetky
        </FilterOption>
        {usedCategories.map((c) => (
          <FilterOption key={c.id} on={draft.categories.includes(c.id)} onClick={() => set({ categories: toggleIn(draft.categories, c.id) })}>
            {c.private && '🔒 '}
            {c.name}
          </FilterOption>
        ))}
      </FilterSection>

      <FilterSection title="Vybavenie">
        <FilterOption on={draft.equipment.length === 0} onClick={() => set({ equipment: [] })}>
          Hocijaké
        </FilterOption>
        <FilterOption on={draft.equipment.includes(NO_EQUIPMENT)} onClick={() => set({ equipment: toggleIn(draft.equipment, NO_EQUIPMENT) })}>
          Bez vybavenia
        </FilterOption>
        {equipmentByGroup(exercises).flatMap(({ group, items }) =>
          items.map((item) => (
            <FilterOption key={item} on={draft.equipment.includes(item)} onClick={() => set({ equipment: toggleIn(draft.equipment, item) })}>
              <span className={`equipment-dot dot-${group}`} aria-hidden="true" /> {item}
            </FilterOption>
          )),
        )}
      </FilterSection>

      <FilterSection title="Autor">
        <FilterOption on={draftAuthors.length === 0} onClick={() => set({ authors: [] })}>
          Všetci
        </FilterOption>
        {people.map((a) => (
          <FilterOption key={a.key} on={draftAuthors.includes(a.key)} onClick={() => set({ authors: toggleIn(draftAuthors, a.key) })}>
            {a.name}
            {a.key === authorKey(myName) && <span className="me-dot" title="Ty" aria-label="(ty)" />}
          </FilterOption>
        ))}
      </FilterSection>
    </FilterSheet>
  )
}

/** The applied filters as chips under the search field; ✕ removes one. */
export function ExerciseActiveFilters({
  value,
  onChange,
  categories,
  exercises,
}: {
  value: ExerciseFilter
  onChange: (value: ExerciseFilter) => void
  categories: Category[]
  exercises: Exercise[]
}) {
  const names = new Map(authors(exercises).map((a) => [a.key, a.name]))
  return (
    <ActiveFilters
      items={[
        ...(value.favorites ? [{ key: 'fav', label: '★ Obľúbené', remove: () => onChange({ ...value, favorites: false }) }] : []),
        ...(value.hidden ? [{ key: 'hidden', label: 'Skryté', remove: () => onChange({ ...value, hidden: false }) }] : []),
        ...value.categories.map((id) => ({
          key: `c-${id}`,
          label: categories.find((c) => c.id === id)?.name ?? 'Kategória',
          remove: () => onChange({ ...value, categories: value.categories.filter((x) => x !== id) }),
        })),
        ...value.equipment.map((item) => ({
          key: `e-${item}`,
          label: item === NO_EQUIPMENT ? 'Bez vybavenia' : item,
          remove: () => onChange({ ...value, equipment: value.equipment.filter((x) => x !== item) }),
        })),
        ...(value.authors === null
          ? []
          : value.authors.length === 0
            ? [{ key: 'a-all', label: 'Všetci autori', remove: () => onChange({ ...value, authors: null }) }]
            : value.authors.map((key) => ({
                key: `a-${key}`,
                label: names.get(key) ?? key,
                remove: () => {
                  const rest = (value.authors ?? []).filter((x) => x !== key)
                  onChange({ ...value, authors: rest.length ? rest : null })
                },
              }))),
      ]}
    />
  )
}
