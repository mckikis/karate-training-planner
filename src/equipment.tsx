import { useEffect, useRef, useState } from 'react'

/*
 * Equipment needed for an exercise (TRX, kettlebell, …). Every item has a colour group, shown as a
 * small dot next to the exercise:
 *   red    – karate (chrániče, opasok, lapa…)
 *   blue   – strength (kettlebell, činky, expander…)
 *   green  – plyometrics and agility (prekážky, bedňa, rebrík…)
 *   yellow – equipment without a group
 * Coaches add their own equipment with a colour (Firestore collection "equipment"); everybody can
 * tick it then. Older own items saved only on exercises are yellow.
 */

export type EquipmentGroup = 'karate' | 'strength' | 'plyo' | 'other'

export const EQUIPMENT_GROUPS: { group: Exclude<EquipmentGroup, 'other'>; label: string; items: string[] }[] = [
  {
    group: 'karate',
    label: 'Karate',
    items: ['Chrániče', 'Opasok', 'Lapa', 'Boxovacie vrece'],
  },
  {
    group: 'strength',
    label: 'Silové',
    items: ['TRX', 'Kettlebell', 'Činky', 'Expander', 'Medicinbal', 'Koliesko na brucho', 'Palica', 'Hrazda', 'Podložka'],
  },
  {
    group: 'plyo',
    label: 'Plyometria a rýchlosť',
    items: [
      'Prekážky',
      'Bedňa',
      'Rebrík',
      'Kuželky',
      'Loptička',
      'Tenisová loptička',
      'Fitlopta',
      'Švihadlo',
      'Agility krúžky',
    ],
  },
]

export const GROUP_LABEL: Record<EquipmentGroup, string> = {
  karate: 'Karate',
  strength: 'Silové',
  plyo: 'Plyometria a rýchlosť',
  other: 'Iné',
}

const COLOR_NAME: Record<EquipmentGroup, string> = {
  karate: 'červená – karate',
  strength: 'modrá – silové',
  plyo: 'zelená – plyometria',
  other: 'žltá – iné',
}

const FIXED = new Map<string, EquipmentGroup>(
  EQUIPMENT_GROUPS.flatMap(({ group, items }) => items.map((item) => [item.toLowerCase(), group] as const)),
)

/** Equipment added by coaches (from Firebase) – set by cloud.ts before the screens draw. */
let added = new Map<string, { name: string; group: EquipmentGroup }>()

export function registerEquipment(list: { name: string; group: EquipmentGroup }[]) {
  added = new Map(list.map((e) => [e.name.trim().toLowerCase(), { name: e.name.trim(), group: e.group }]))
}

export function equipmentGroup(name: string): EquipmentGroup {
  const key = name.trim().toLowerCase()
  return FIXED.get(key) ?? added.get(key)?.group ?? 'other'
}

/** Older own items saved only on exercises (not in the list nor in Firebase "equipment"). */
export function customEquipment(exercises: { equipment?: string[] }[]): string[] {
  const names = new Map<string, string>()
  for (const e of exercises) {
    for (const item of e.equipment ?? []) {
      const key = item.trim().toLowerCase()
      if (!FIXED.has(key) && !added.has(key)) names.set(key, item.trim())
    }
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'sk'))
}

/** Everything that can be picked, by colour group: the fixed list, added by coaches, older own items. */
export function equipmentByGroup(exercises: { equipment?: string[] }[]): { group: EquipmentGroup; label: string; items: string[] }[] {
  const extra = (group: EquipmentGroup) =>
    [...added.values()]
      .filter((e) => e.group === group)
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, 'sk'))
  const groups = EQUIPMENT_GROUPS.map((g) => ({ ...g, items: [...g.items, ...extra(g.group)] }))
  const other = [...extra('other'), ...customEquipment(exercises)]
  return other.length ? [...groups, { group: 'other' as const, label: GROUP_LABEL.other, items: other }] : groups
}

export function allEquipment(exercises: { equipment?: string[] }[]): string[] {
  return equipmentByGroup(exercises).flatMap((g) => g.items)
}

/** Small coloured dots – one per group of the needed equipment. */
export function EquipmentDots({ equipment }: { equipment?: string[] }) {
  if (!equipment?.length) return null
  const groups = (['karate', 'strength', 'plyo', 'other'] as EquipmentGroup[]).filter((g) =>
    equipment.some((item) => equipmentGroup(item) === g),
  )
  const label = `Vybavenie: ${equipment.join(', ')}`
  return (
    <span className="equipment-dots" title={label} aria-label={label} role="img">
      {groups.map((g) => (
        <span key={g} className={`equipment-dot dot-${g}`} />
      ))}
    </span>
  )
}

/** Equipment of an exercise as chips with their colour (detail of an exercise). */
export function EquipmentChips({ equipment }: { equipment?: string[] }) {
  if (!equipment?.length) return null
  return (
    <ul className="equipment-chips" aria-label="Potrebné vybavenie">
      {equipment.map((item) => (
        <li key={item} className="equipment-chip">
          <span className={`equipment-dot dot-${equipmentGroup(item)}`} aria-hidden="true" />
          {item}
        </li>
      ))}
    </ul>
  )
}

/**
 * Dropdown with checkboxes (more can be ticked), grouped by colour, and a field for new equipment
 * with its colour. New equipment is saved for everybody (onAdd) and ticked.
 */
export function EquipmentSelect({
  value,
  onChange,
  exercises,
  onAdd,
}: {
  value: string[]
  onChange: (value: string[]) => void
  exercises: { equipment?: string[] }[]
  onAdd: (name: string, group: EquipmentGroup) => string
}) {
  const [open, setOpen] = useState(false)
  const [own, setOwn] = useState('')
  const [ownGroup, setOwnGroup] = useState<EquipmentGroup>('other')
  const box = useRef<HTMLDivElement>(null)

  // A tap outside closes the list.
  useEffect(() => {
    if (!open) return
    function onDown(e: PointerEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  const has = (item: string) => value.some((v) => v.toLowerCase() === item.toLowerCase())
  const toggle = (item: string) =>
    onChange(has(item) ? value.filter((v) => v.toLowerCase() !== item.toLowerCase()) : [...value, item])

  function addOwn() {
    const name = own.trim()
    if (!name) return
    const known = allEquipment(exercises).find((x) => x.toLowerCase() === name.toLowerCase())
    const saved = known ?? onAdd(name, ownGroup)
    if (!has(saved)) onChange([...value, saved])
    setOwn('')
    setOwnGroup('other')
  }

  const groups = equipmentByGroup(exercises)
  // ticked items nobody saved anywhere yet are listed too
  const loose = value.filter((v) => !groups.some((g) => g.items.some((i) => i.toLowerCase() === v.toLowerCase())))
  if (loose.length) {
    const other = groups.find((g) => g.group === 'other')
    if (other) other.items = [...other.items, ...loose]
    else groups.push({ group: 'other', label: GROUP_LABEL.other, items: loose })
  }

  return (
    <div className="equipment-select" ref={box}>
      <button type="button" className="equipment-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="equipment-button-text">
          {value.length === 0 ? (
            <span className="muted">Bez vybavenia</span>
          ) : (
            value.map((item) => (
              <span key={item} className="equipment-picked">
                <span className={`equipment-dot dot-${equipmentGroup(item)}`} aria-hidden="true" />
                {item}
              </span>
            ))
          )}
        </span>
        <span className={`equipment-caret ${open ? 'equipment-caret-open' : ''}`} aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="equipment-panel">
          {groups.map(({ group, label, items }) => (
            <fieldset key={group} className="equipment-group">
              <legend>
                <span className={`equipment-dot dot-${group}`} aria-hidden="true" /> {label}
              </legend>
              {items.map((item) => (
                <label key={item} className="equipment-option">
                  <input type="checkbox" checked={has(item)} onChange={() => toggle(item)} />
                  {item}
                </label>
              ))}
            </fieldset>
          ))}
          <p className="field-label equipment-own-label">Nové vybavenie (uvidia ho všetci tréneri)</p>
          <div className="inline-form equipment-own">
            <input
              value={own}
              onChange={(e) => setOwn(e.target.value)}
              placeholder="Názov"
              aria-label="Názov nového vybavenia"
              maxLength={40}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addOwn()
                }
              }}
            />
            <span className="color-pick" role="radiogroup" aria-label="Farba vybavenia">
              {(['karate', 'strength', 'plyo'] as EquipmentGroup[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  role="radio"
                  aria-checked={ownGroup === g}
                  aria-label={COLOR_NAME[g]}
                  title={COLOR_NAME[g]}
                  className={`color-dot dot-${g} ${ownGroup === g ? 'color-dot-on' : ''}`}
                  onClick={() => setOwnGroup(ownGroup === g ? 'other' : g)}
                />
              ))}
            </span>
            <button type="button" className="button button-small" onClick={addOwn} disabled={!own.trim()}>
              Pridať
            </button>
          </div>
          <p className="hint equipment-own-hint">Ťukni na farbu: červená karate, modrá silové, zelená plyometria. Bez farby bude žltá.</p>
          <button type="button" className="button button-small button-ghost button-wide" onClick={() => setOpen(false)}>
            Hotovo
          </button>
        </div>
      )}
    </div>
  )
}

/** Equipment of an exercise in a training: of the exercise and of its picked variants. */
export function itemEquipment(
  item: { exerciseId: string; variants?: { exerciseId: string }[] },
  exercises: { id: string; equipment?: string[] }[],
): string[] {
  const ids = [item.exerciseId, ...(item.variants ?? []).map((v) => v.exerciseId)]
  const items = ids.flatMap((id) => exercises.find((e) => e.id === id)?.equipment ?? [])
  return [...new Map(items.map((x) => [x.toLowerCase(), x])).values()]
}
