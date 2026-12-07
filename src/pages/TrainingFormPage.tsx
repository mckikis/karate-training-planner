import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  byFavoriteThenOrder,
  byOrder,
  exerciseMedia,
  GROUP_START_TIMES,
  sectionLabel,
  tagClass,
  timingOf,
  toTimeMode,
  TRAINING_GROUPS,
  TRAINING_TAGS,
  type Category,
  type Exercise,
  type Section,
  type Training,
  type TrainingItem,
  trainingTitle,
  orderedTypes,
} from '../model'
import { addTrainingType, canEditTraining, isAdmin, isMine, me, saveTagOrder, saveTraining, useData } from '../cloud'
import { clockAt, formatDate, formatDuration, sectionItems, todayIso, trainingPlan, trainingSeconds, variantCount } from '../time'
import { DurationField, ItemVariants, Thumb, TopBar } from '../components'
import { SortableList } from '../sortable'
import { useSettings } from '../settings'
import { TRAINING_TEMPLATE } from '../trainingTemplate'
import { TimingFields } from './TimingFields'
import { EquipmentDots, itemEquipment } from '../equipment'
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

// A pause after an exercise is added on purpose with "+ Pauza po cviku".
const DEFAULT_REST_AFTER = 0
const DEFAULT_START_TIME = '17:00'
const SHOW_FIRST = 7

function itemFromExercise(e: Exercise, section: Section, category?: Category): TrainingItem {
  const timeOnly = !!category?.timeOnly
  const timing = timingOf(e)
  return {
    exerciseId: e.id,
    name: e.name,
    restAfter: DEFAULT_REST_AFTER,
    timeOnly,
    section,
    ...(timeOnly ? toTimeMode(timing) : timing),
  }
}

export default function TrainingFormPage() {
  const params = useParams()
  const editingId = params.id
  const navigate = useNavigate()
  const data = useData()
  const categories = data.categories
  const editing = editingId ? data.trainings.find((t) => t.id === editingId) : undefined
  const [loaded, setLoaded] = useState(false)

  const [name, setName] = useState('')
  const [date, setDate] = useState(todayIso())
  const [startTime, setStartTime] = useState(DEFAULT_START_TIME)
  const [tag, setTag] = useState('') // must be chosen
  const [coach, setCoach] = useState('')
  const [group, setGroup] = useState('')
  const [description, setDescription] = useState('')
  const [isPrivate, setIsPrivate] = useState(false)
  const [warmup, setWarmup] = useState<TrainingItem[]>([])
  const [main, setMain] = useState<TrainingItem[]>([])
  const [cooldown, setCooldown] = useState<TrainingItem[]>([])
  const [warmupSeconds, setWarmupSeconds] = useState(0)
  const [cooldownSeconds, setCooldownSeconds] = useState(0)
  // Main part written by hand instead of picked exercises (undefined = picked exercises).
  const [mainText, setMainText] = useState<string>()
  const [mainSeconds, setMainSeconds] = useState(TRAINING_TEMPLATE.mainMinutes * 60)
  const [missing, setMissing] = useState<string[]>([])
  const [picking, setPicking] = useState<Section | null>(null)
  const [copying, setCopying] = useState(false)
  const [addingType, setAddingType] = useState(false)
  const [newType, setNewType] = useState('')
  const [error, setError] = useState('')

  /** Exercises the coach can use (not hidden; starter, admin's, own – or all with "iní tréneri"). */
  function usableExercise(exerciseName: string): Exercise | undefined {
    const matches = data.exercises.filter((e) => e.name.trim() === exerciseName.trim() && !e.hidden)
    return matches.find((e) => e.isDefault) ?? matches.find(isMine) ?? matches[0]
  }

  /** Fills the three parts from src/trainingTemplate.ts. */
  function generate() {
    const make = (names: string[], section: Section) =>
      names
        .map(usableExercise)
        .filter((e): e is Exercise => !!e)
        .map((e) => itemFromExercise(e, section, categories.find((c) => c.id === e.categoryId)))

    const target = TRAINING_TEMPLATE.mainMinutes * 60
    const mainItems: TrainingItem[] = []
    for (const item of make(TRAINING_TEMPLATE.main, 'main')) {
      if (trainingSeconds(mainItems) >= target) break
      mainItems.push(item)
    }
    setWarmup(make(TRAINING_TEMPLATE.warmup, 'warmup'))
    setMain(mainItems)
    setCooldown(make(TRAINING_TEMPLATE.cooldown, 'cooldown'))
    setWarmupSeconds(TRAINING_TEMPLATE.warmupMinutes * 60)
    setCooldownSeconds(TRAINING_TEMPLATE.cooldownMinutes * 60)
  }

  // Fill the form once: from the edited training, or a generated training with defaults from my last one.
  useEffect(() => {
    if (loaded || !data.ready) return
    if (editing) {
      const t = editing
      setName(t.name)
      setDate(t.date)
      setStartTime(t.startTime ?? '')
      setTag(t.tag)
      setCoach(t.coach ?? '')
      setGroup(t.group ?? '')
      setDescription(t.description)
      setIsPrivate(!!t.private)
      setWarmup(sectionItems(t.items, 'warmup'))
      setMain(sectionItems(t.items, 'main'))
      setCooldown(sectionItems(t.items, 'cooldown'))
      setWarmupSeconds(t.warmupSeconds ?? 0)
      setCooldownSeconds(t.cooldownSeconds ?? 0)
      setMainText(t.mainText)
      if (t.mainSeconds) setMainSeconds(t.mainSeconds)
    } else if (!editingId) {
      const last = data.trainings.filter(isMine).sort((a, b) => b.createdAt - a.createdAt)[0]
      if (last?.startTime) setStartTime(last.startTime)
      if (last?.coach) setCoach(last.coach)
      generate()
    } else {
      return
    }
    setLoaded(true)
    // generate() reads data, which is in the dependencies
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, editing, editingId, loaded])

  const setters: Record<Section, (update: (list: TrainingItem[]) => TrainingItem[]) => void> = {
    warmup: setWarmup,
    main: setMain,
    cooldown: setCooldown,
  }
  const lists: Record<Section, TrainingItem[]> = { warmup, main, cooldown }

  function toggleExercise(section: Section, e: Exercise) {
    setters[section]((current) =>
      current.some((i) => i.exerciseId === e.id)
        ? current.filter((i) => i.exerciseId !== e.id)
        : [...current, itemFromExercise(e, section, categories.find((c) => c.id === e.categoryId))],
    )
  }

  /** Ticking a variant adds its exercise to the training (if it is not there yet) with that variant. */
  function toggleVariant(section: Section, parent: Exercise, variant: Exercise) {
    setters[section]((current) => {
      const existing = current.find((i) => i.exerciseId === parent.id)
      const picked = { exerciseId: variant.id, name: variant.name }
      if (!existing) {
        const category = categories.find((c) => c.id === parent.categoryId)
        return [...current, { ...itemFromExercise(parent, section, category), variants: [picked] }]
      }
      const has = existing.variants?.some((v) => v.exerciseId === variant.id)
      const variants = has
        ? (existing.variants ?? []).filter((v) => v.exerciseId !== variant.id)
        : [...(existing.variants ?? []), picked]
      return current.map((i) => (i === existing ? { ...i, variants } : i))
    })
  }

  function updateMainItem(index: number, item: TrainingItem) {
    setMain((current) => current.map((old, i) => (i === index ? item : old)))
  }

  /** Fills the form from an existing training; the date stays today, the copy is a new training. */
  function copyFrom(t: Training) {
    setName(t.name)
    setStartTime(t.startTime ?? startTime)
    setTag(t.tag)
    setGroup(t.group ?? '')
    setDescription(t.description)
    setWarmup(sectionItems(t.items, 'warmup'))
    setMain(sectionItems(t.items, 'main'))
    setCooldown(sectionItems(t.items, 'cooldown'))
    setWarmupSeconds(t.warmupSeconds ?? 0)
    setCooldownSeconds(t.cooldownSeconds ?? 0)
    setMainText(t.mainText)
    if (t.mainSeconds) setMainSeconds(t.mainSeconds)
    setCopying(false)
  }

  function chooseGroup(g: string) {
    const next = group === g ? '' : g
    setGroup(next)
    if (GROUP_START_TIMES[next]) setStartTime(GROUP_START_TIMES[next])
  }

  function addType() {
    const typeName = newType.trim()
    if (!typeName) return
    setTag(addTrainingType(typeName))
    setNewType('')
    setAddingType(false)
  }

  function save() {
    // The name is optional; the type, the group and some time are required.
    const manual = mainText !== undefined
    const total = trainingPlan({
      items: [...warmup, ...(manual ? [] : main), ...cooldown],
      warmupSeconds,
      cooldownSeconds,
      mainText,
      mainSeconds,
    }).total
    const problems = [
      ...(!tag ? ['tag'] : []),
      ...(!group ? ['group'] : []),
      ...(total <= 0 ? ['time'] : []),
    ]
    setMissing(problems)
    if (problems.length > 0) {
      setError(
        [
          !tag && 'Vyber typ tréningu.',
          !group && 'Vyber, pre koho je tréning.',
          total <= 0 && 'Tréning musí trvať viac ako 0 minút – pridaj cviky alebo nastav čas častí.',
        ]
          .filter(Boolean)
          .join(' '),
      )
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    const items = [
      ...warmup.map((item) => ({ ...item, section: 'warmup' as const })),
      ...(manual ? [] : main.map((item) => ({ ...item, section: 'main' as const }))),
      ...cooldown.map((item) => ({ ...item, section: 'cooldown' as const })),
    ]
    const id = saveTraining(editingId, {
      name: name.trim(),
      date,
      startTime,
      tag,
      coach: coach.trim(),
      group,
      description: description.trim(),
      items,
      warmupSeconds,
      cooldownSeconds,
      mainText: manual ? mainText : undefined,
      mainSeconds: manual ? mainSeconds : undefined,
      private: isPrivate,
      updatedAt: Date.now(),
      done: editing?.done,
      doneAt: editing?.doneAt,
    })
    if (editingId) navigate(-1)
    else navigate(`/trainings/${id}`, { replace: true })
  }

  if (editing && !canEditTraining(editing)) {
    return <TopBar title="Tento tréning môže upraviť len jeho autor" />
  }

  if (copying) {
    return <TrainingCopyList onPick={copyFrom} onCancel={() => setCopying(false)} />
  }

  if (picking) {
    return (
      <ExercisePicker
        title={`Cviky: ${sectionLabel(picking)}`}
        selectedIds={lists[picking].map((i) => i.exerciseId)}
        selectedVariants={lists[picking].flatMap((i) => i.variants?.map((v) => v.exerciseId) ?? [])}
        onToggle={(e) => toggleExercise(picking, e)}
        onToggleVariant={(parent, variant) => toggleVariant(picking, parent, variant)}
        onDone={() => setPicking(null)}
      />
    )
  }

  const plan = trainingPlan({
    items: [...warmup, ...(mainText !== undefined ? [] : main), ...cooldown],
    warmupSeconds,
    cooldownSeconds,
    mainText,
    mainSeconds,
  })
  const at = (offset: number) => (startTime ? clockAt(startTime, offset) : formatDuration(offset))
  const typeNames = orderedTypes([...TRAINING_TAGS, ...data.trainingTypes.map((t) => t.name)], data.tagOrder)
  // Show an old tag that is no longer in the list, so it is not lost when editing.
  const tags = typeNames.includes(tag) || !tag ? typeNames : [tag, ...typeNames]

  /** Warm-up and cool-down: a list of exercises and one total time. */
  function simplePart(section: 'warmup' | 'cooldown', seconds: number, setSeconds: (s: number) => void, start: number, end: number) {
    const list = lists[section]
    const setList = setters[section]
    return (
      <Part section={section} clock={`${at(start)} – ${at(end)}`} duration={end - start}>
        <div className="grid-2">
          <DurationField label={`Celkový čas: ${sectionLabel(section).toLowerCase()}`} value={seconds} onChange={setSeconds} step={60} />
        </div>
        <SortableList
          className="part-list"
          items={list}
          getId={(item) => item.exerciseId}
          onReorder={(next) => setList(() => next)}
          renderItem={(item, handle) => (
            <div className="row part-row">
              <span className="row-main">
                <span className="row-title">
                  {item.name} <EquipmentDots equipment={itemEquipment(item, data.exercises)} />
                </span>
                <ItemVariants name={item.name} variants={item.variants} />
              </span>
              {handle}
              <button
                type="button"
                className="icon-button small"
                aria-label={`Odstrániť ${item.name}`}
                onClick={() => setList((current) => current.filter((i) => i.exerciseId !== item.exerciseId))}
              >
                ✕
              </button>
            </div>
          )}
        />
        <button type="button" className="button button-outline" onClick={() => setPicking(section)}>
          {list.length === 0 ? `+ Vybrať cviky: ${sectionLabel(section).toLowerCase()}` : '+ Pridať alebo odobrať cviky'}
        </button>
      </Part>
    )
  }

  return (
    <div className="page page-form page-with-bar">
      <TopBar title={editingId ? 'Upraviť tréning' : 'Nový tréning'} />

      <div className="form">
        <label className="field">
          <span className="field-label">Názov (nepovinný)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="napr. Prípravka – kopy a hry" />
        </label>

        <div className="grid-2 date-time">
          <label className="field">
            <span className="field-label">Dátum</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Začiatok</span>
            <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </label>
        </div>

        <div className="grid-2">
          <div className={`field ${missing.includes('tag') && !tag ? 'field-missing' : ''}`}>
            <span className="field-label">Typ tréningu *</span>
            <TypeSelect
              value={tag}
              types={tags}
              onChange={setTag}
              onNew={() => setAddingType(true)}
              canReorder={isAdmin()}
              onReorder={(list) => saveTagOrder(list.filter((t) => typeNames.includes(t)))}
            />
          </div>
          <label className="field">
            <span className="field-label">Tréner</span>
            <input value={coach} onChange={(e) => setCoach(e.target.value)} placeholder="Meno trénera" />
          </label>
        </div>

        {addingType && (
          <div className="inline-form">
            <input
              autoFocus
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addType()
                }
              }}
              placeholder="Názov nového typu"
              aria-label="Názov nového typu tréningu"
              maxLength={40}
            />
            <button type="button" className="button button-small" onClick={addType}>Pridať</button>
            <button type="button" className="button button-small button-ghost" onClick={() => setAddingType(false)}>
              Zrušiť
            </button>
          </div>
        )}

        <div className={`field ${missing.includes('group') && !group ? 'field-missing' : ''}`}>
          <span className="field-label">Pre koho *</span>
          <div className="segmented segmented-3" role="group" aria-label="Pre koho">
            {TRAINING_GROUPS.map((g) => (
              <button
                type="button"
                key={g}
                className={`segment ${group === g ? 'segment-on' : ''}`}
                aria-pressed={group === g}
                onClick={() => chooseGroup(g)}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="field-label">Popis</span>
          <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Cieľ tréningu" />
        </label>

        <label className="check-line">
          <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
          Súkromný – uvidíš ho len ty (inak ho uvidia aj ostatní tréneri)
        </label>

        {error && <p className="error" role="alert">{error}</p>}

        <div className="section-head">
          <h2 className="section-title">Plán tréningu</h2>
          {!editingId && (
            <button type="button" className="button button-small" onClick={() => setCopying(true)}>
              📋 Kopírovať tréning
            </button>
          )}
        </div>

        {simplePart('warmup', warmupSeconds, setWarmupSeconds, plan.warmup.start, plan.warmup.end)}

        <Part section="main" clock={`${at(plan.mainStart)} – ${at(plan.mainEnd)}`} duration={plan.mainEnd - plan.mainStart}>
          <div className="segmented" role="group" aria-label="Hlavná časť">
            <button
              type="button"
              className={`segment ${mainText === undefined ? 'segment-on' : ''}`}
              aria-pressed={mainText === undefined}
              onClick={() => setMainText(undefined)}
            >
              Vybrať cviky
            </button>
            <button
              type="button"
              className={`segment ${mainText !== undefined ? 'segment-on' : ''}`}
              aria-pressed={mainText !== undefined}
              onClick={() => setMainText((text) => text ?? '')}
            >
              Napísať ručne
            </button>
          </div>
          {mainText !== undefined ? (
            <>
              <label className="field">
                <span className="field-label">Cviky hlavnej časti</span>
                <textarea
                  rows={6}
                  value={mainText}
                  onChange={(e) => setMainText(e.target.value)}
                  placeholder={'napr.\nKizami zuki 3 × 10\nGyaku zuki 3 × 10\nZápasy 5 × 1 min'}
                />
              </label>
              <div className="grid-2">
                <DurationField label="Celkový čas: hlavná časť" value={mainSeconds} onChange={setMainSeconds} step={60} />
              </div>
              {main.length > 0 && (
                <p className="hint">Vybrané cviky ({main.length}) ostanú uložené, keď prepneš späť na „Vybrať cviky“.</p>
              )}
            </>
          ) : (
          <>
          {main.length > 1 && <p className="hint">Poradie cvikov zmeníš potiahnutím za ⠿.</p>}
          <SortableList
            className="item-list"
            items={plan.main}
            getId={(row) => row.item.exerciseId}
            onReorder={(newRows) => setMain(newRows.map((row) => row.item))}
            renderItem={({ item, start, end }, handle, index) => (
              <>
              <article className="card item-card">
                <header className="item-head">
                  <span className="item-number">{index + 1}</span>
                  <span className="item-title">
                    <span className="item-name">
                      {item.name} <EquipmentDots equipment={itemEquipment(item, data.exercises)} />
                    </span>
                    <ItemVariants name={item.name} variants={item.variants} />
                    <span className="item-clock">
                      {at(start)} – {at(end)} · {formatDuration(end - start)} min
                    </span>
                  </span>
                  {handle}
                  <button
                    type="button"
                    className="icon-button small"
                    aria-label={`Odstrániť ${item.name}`}
                    onClick={() => setMain(main.filter((_, i) => i !== index))}
                  >
                    ✕
                  </button>
                </header>
                <TimingFields value={item} onChange={(next) => updateMainItem(index, next)} timeOnly={item.timeOnly} />
              </article>
              {index < main.length - 1 && (
                <PauseAfter
                  seconds={item.restAfter}
                  clock={`${at(end)} – ${at(end + item.restAfter)}`}
                  onChange={(restAfter) => updateMainItem(index, { ...item, restAfter })}
                />
              )}
              </>
            )}
          />
          <button type="button" className="button button-outline" onClick={() => setPicking('main')}>
            {main.length === 0 ? '+ Vybrať cviky: hlavná časť' : '+ Pridať alebo odobrať cviky'}
          </button>
          </>
          )}
        </Part>

        {simplePart('cooldown', cooldownSeconds, setCooldownSeconds, plan.cooldown.start, plan.cooldown.end)}
      </div>

      <div className="bottom-bar">
        <div>
          <span className="total-label">
            Celkový čas{startTime && plan.total > 0 && ` · koniec ${clockAt(startTime, plan.total)}`}
          </span>
          <span className="total-value">{formatDuration(plan.total)}</span>
        </div>
        <button type="button" className="button button-primary" onClick={save}>Uložiť</button>
      </div>
    </div>
  )
}

/** One coloured part of the training (Rozcvička, Hlavná časť, Záver). */
function Part({ section, clock, duration, children }: { section: Section; clock: string; duration: number; children: ReactNode }) {
  return (
    <section className={`part part-${section}`}>
      <header className="part-head">
        <h3 className="part-title">{sectionLabel(section)}</h3>
        <span className="part-clock">
          {clock} · {formatDuration(duration)} min
        </span>
      </header>
      {children}
    </section>
  )
}

function ExercisePicker({
  title,
  selectedIds,
  selectedVariants,
  onToggle,
  onToggleVariant,
  onDone,
}: {
  title: string
  selectedIds: string[]
  selectedVariants: string[]
  onToggle: (e: Exercise) => void
  onToggleVariant: (parent: Exercise, variant: Exercise) => void
  onDone: () => void
}) {
  const data = useData()
  const categories = [...data.categories].sort(byOrder)
  const { autoplayVideos } = useSettings()
  // Same exercises as in the library (Cviky), plus the ones already in the training.
  const shownToMe = data.exercises.filter(
    (e) =>
      // picked ones stay visible even when the filter would hide them
      !e.hidden || selectedIds.includes(e.id) || selectedVariants.includes(e.id),
  )
  // Variants are listed under their exercise, not on their own.
  const exercises = shownToMe.filter((e) => !e.parentId)
  const variantsOf = (id: string) =>
    shownToMe
      .filter((v) => v.parentId === id && (!v.hidden || selectedVariants.includes(v.id)))
      .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || a.order - b.order)
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState<string[]>([])
  // Exercises whose variants are open; the ones with picked variants are open from the start.
  const [openVariants, setOpenVariants] = useState<string[]>(() =>
    data.exercises.filter((v) => v.parentId && selectedVariants.includes(v.id)).map((v) => v.parentId!),
  )
  const [filters, setFilters] = useState<ExerciseFilter>(NO_FILTER)
  const [showFilters, setShowFilters] = useState(false)
  const authorsByDefault = defaultAuthors(exercises, me().name)
  const query = search.trim().toLowerCase()
  const visible = exercises.filter(
    (e) =>
      !e.hidden &&
      (selectedIds.includes(e.id) || passesFilter(e, filters, variantsOf(e.id), authorsByDefault)) &&
      (!query ||
        e.name.toLowerCase().includes(query) ||
        variantsOf(e.id).some((v) => v.name.toLowerCase().includes(query))),
  )
  const filtering = !!query || activeFilters(filters) > 0

  return (
    <div className="page page-form page-with-bar">
      <header className="topbar">
        <span />
        <h1 className="topbar-title">{title}</h1>
        <div className="topbar-right">
          <FilterButton count={activeFilters(filters)} onClick={() => setShowFilters(true)} />
        </div>
      </header>

      <input
        className="search"
        type="search"
        placeholder="Hľadať cvik"
        aria-label="Hľadať cvik"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <ExerciseActiveFilters value={filters} onChange={setFilters} categories={categories} exercises={exercises} />

      {showFilters && (
        <ExerciseFilterSheet
          value={filters}
          onApply={setFilters}
          onClose={() => setShowFilters(false)}
          exercises={exercises.filter((e) => !e.hidden)}
          categories={categories}
          myName={me().name}
          withHidden={false}
        />
      )}

      {categories.map((c) => {
        const inCategory = visible.filter((e) => e.categoryId === c.id).sort(byFavoriteThenOrder)
        if (inCategory.length === 0) return null
        const open = filtering || expanded.includes(c.id)
        // Selected exercises stay visible even if they are after the first 7.
        const shown = open
          ? inCategory
          : inCategory.filter((e, i) => i < SHOW_FIRST || selectedIds.includes(e.id))
        return (
          <section key={c.id} className="group">
            <h2 className="group-title">{c.name}</h2>
            <ul className="list">
              {shown.map((e) => {
                const order = selectedIds.indexOf(e.id)
                const checked = order !== -1
                const variants = variantsOf(e.id)
                const open = openVariants.includes(e.id) || (!!query && variants.some((v) => v.name.toLowerCase().includes(query)))
                const picked = variants.filter((v) => selectedVariants.includes(v.id)).length
                return (
                  <li key={e.id}>
                    <label className={`row check-row ${checked ? 'check-row-on' : ''}`}>
                      <input type="checkbox" checked={checked} onChange={() => onToggle(e)} />
                      <span className="check-box" aria-hidden="true">{checked ? order + 1 : ''}</span>
                      <Thumb {...exerciseMedia(e)} label={e.name} play={autoplayVideos} />
                      <span className="row-main">
                        <span className="row-title">{e.name}</span>
                        {(variants.length > 0 || !!e.equipment?.length) && (
                          <span className="row-tags">
                            {variants.length > 0 && (
                              <span className="variant-badge">
                                {variantCount(variants.length)}
                                {picked > 0 && ` · vybrané ${picked}`}
                              </span>
                            )}
                            <EquipmentDots equipment={e.equipment} />
                          </span>
                        )}
                      </span>
                      {e.favorite && <span className="star-mark" aria-label="Obľúbený">★</span>}
                    </label>
                    {variants.length > 0 && (
                      <button
                        type="button"
                        className="variant-toggle"
                        aria-expanded={open}
                        onClick={() =>
                          setOpenVariants((list) => (list.includes(e.id) ? list.filter((x) => x !== e.id) : [...list, e.id]))
                        }
                      >
                        <span className={`variant-chevron ${open ? 'variant-chevron-open' : ''}`} aria-hidden="true">›</span>
                        {open ? 'Skryť varianty' : `Vybrať varianty (${variants.length})`}
                      </button>
                    )}
                    {open && variants.length > 0 && (
                      <ul className="picker-variants">
                        {variants.map((v) => {
                          const on = selectedVariants.includes(v.id)
                          return (
                            <li key={v.id}>
                              <label className={`row check-row variant-check ${on ? 'check-row-on' : ''}`}>
                                <span className="variant-arrow" aria-hidden="true">↳</span>
                                <input type="checkbox" checked={on} onChange={() => onToggleVariant(e, v)} />
                                <span className="check-box" aria-hidden="true">{on ? '✓' : ''}</span>
                                <Thumb {...exerciseMedia(v)} label={v.name} play={autoplayVideos} />
                                <span className="row-title">
                                  {v.name} <EquipmentDots equipment={v.equipment} />
                                </span>
                                {v.favorite && <span className="star-mark" aria-label="Obľúbený">★</span>}
                              </label>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
            {!filtering && inCategory.length > SHOW_FIRST && (open || inCategory.length > shown.length) && (
              <button
                type="button"
                className="more-button"
                onClick={() =>
                  setExpanded((list) => (list.includes(c.id) ? list.filter((x) => x !== c.id) : [...list, c.id]))
                }
              >
                {open ? 'Zobraziť menej' : `Zobraziť viac (${inCategory.length - shown.length})`}
              </button>
            )}
          </section>
        )
      })}

      <div className="bottom-bar">
        <span className="total-label">Vybrané: {selectedIds.length}</span>
        <button type="button" className="button button-primary" onClick={onDone}>Hotovo</button>
      </div>
    </div>
  )
}

/** List of trainings to copy into the new one (own and – with "iní tréneri" – the others'). */
function TrainingCopyList({ onPick, onCancel }: { onPick: (t: Training) => void; onCancel: () => void }) {
  const data = useData()
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const trainings = data.trainings
    .filter((t) => !query || trainingTitle(t).toLowerCase().includes(query))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.startTime ?? '').localeCompare(a.startTime ?? ''))

  return (
    <div className="page page-form">
      <header className="topbar">
        <button type="button" className="icon-button" onClick={onCancel} aria-label="Späť">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1 className="topbar-title">Kopírovať tréning</h1>
        <span />
      </header>
      <p className="hint">Vyber tréning. Skopírujú sa jeho cviky, časy, typ aj popis; potom ho môžeš upraviť.</p>
      <input
        className="search"
        type="search"
        placeholder="Hľadať tréning"
        aria-label="Hľadať tréning"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {trainings.length === 0 ? (
        <p className="hint">Žiadny tréning na kopírovanie.</p>
      ) : (
        <ul className="list">
          {trainings.map((t) => {
            const tint = tagClass(t.tag)
            return (
              <li key={t.id}>
                <button type="button" className="row training-row copy-row" onClick={() => onPick(t)}>
                  <span className="row-main">
                    <span className="row-title">{trainingTitle(t)}</span>
                    <span className="row-sub">
                      {formatDate(t.date)}
                      {t.group && ` · ${t.group}`}
                      {!isMine(t) && ` · ${t.createdByName}`}
                    </span>
                    {t.tag && <span className={`tag ${tint ? `tinted ${tint}` : ''}`}>{t.tag}</span>}
                  </span>
                  <span className="row-time">{formatDuration(trainingPlan(t).total)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

const PAUSE_PRESETS = [30, 60, 120, 180]

/**
 * Pause between two exercises of the main part (restAfter). Without a pause there is only
 * a "+ Pauza po cviku" button; with one, its length can be typed or picked from presets.
 */
function PauseAfter({ seconds, clock, onChange }: { seconds: number; clock: string; onChange: (seconds: number) => void }) {
  // Stays open while the length is typed, also when it is 0:00 for a moment.
  const [open, setOpen] = useState(seconds > 0)
  if (!open && seconds <= 0) {
    return (
      <button
        type="button"
        className="pause-add"
        onClick={() => {
          setOpen(true)
          onChange(60)
        }}
      >
        + Pauza po cviku
      </button>
    )
  }
  return (
    <div className="pause-block">
      <div className="pause-head">
        <span className="pause-title">⏸ Pauza</span>
        <span className="pause-clock">{clock}</span>
        <button
          type="button"
          className="icon-button small"
          aria-label="Odstrániť pauzu"
          onClick={() => {
            setOpen(false)
            onChange(0)
          }}
        >
          ✕
        </button>
      </div>
      <div className="pause-body">
        <DurationField label="Dĺžka pauzy" value={seconds} onChange={(next) => onChange(Math.max(0, next))} />
        <div className="pause-presets" role="group" aria-label="Rýchla voľba pauzy">
          {PAUSE_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`chip ${seconds === preset ? 'chip-on' : ''}`}
              aria-pressed={seconds === preset}
              onClick={() => onChange(preset)}
            >
              {preset < 60 ? `${preset} s` : `${preset / 60} min`}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * Type of the training: a list that opens under the field. The admin moves a type up or down
 * by holding it a moment and dragging; the order is the same for everybody.
 */
function TypeSelect({
  value,
  types,
  onChange,
  onNew,
  canReorder,
  onReorder,
}: {
  value: string
  types: string[]
  onChange: (type: string) => void
  onNew: () => void
  canReorder: boolean
  onReorder: (types: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // the tap at the end of a drag must not pick the type
  const draggedAt = useRef(0)

  useEffect(() => {
    if (!open) return
    function onDown(e: PointerEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  function pick(type: string) {
    if (Date.now() - draggedAt.current < 400) return
    onChange(type)
    setOpen(false)
  }

  const option = (type: string) => (
    <button
      type="button"
      className={`type-option ${type === value ? 'type-option-on' : ''}`}
      onClick={() => pick(type)}
    >
      <span className={`tag-dot tinted ${tagClass(type)}`} aria-hidden="true" />
      <span className="type-option-name">{type}</span>
      {type === value && <span aria-hidden="true">✓</span>}
    </button>
  )

  return (
    <div className="type-select" ref={box}>
      <button type="button" className="type-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {value ? (
          <>
            <span className={`tag-dot tinted ${tagClass(value)}`} aria-hidden="true" />
            <span className="type-button-text">{value}</span>
          </>
        ) : (
          <span className="type-button-text muted">Vyber typ</span>
        )}
        <span className={`equipment-caret ${open ? 'equipment-caret-open' : ''}`} aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="type-panel">
          {canReorder ? (
            <SortableList
              className="type-list"
              items={types}
              getId={(type) => type}
              pressToDrag
              onDragging={(dragging) => {
                if (!dragging) draggedAt.current = Date.now()
              }}
              onReorder={onReorder}
              renderItem={(type) => option(type)}
            />
          ) : (
            <ul className="type-list">
              {types.map((type) => (
                <li key={type}>{option(type)}</li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="type-option type-new"
            onClick={() => {
              setOpen(false)
              onNew()
            }}
          >
            + Nový typ…
          </button>
        </div>
      )}
    </div>
  )
}
