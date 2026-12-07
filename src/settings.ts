import { useSyncExternalStore } from 'react'

/**
 * Settings of this phone (not part of the training data, so they live in localStorage, not in the database).
 */
export interface Settings {
  autoplayVideos: boolean // videos in lists play by themselves; when off they play only in the detail
  bigTrainingMedia: boolean // large pictures in the training plan
  othersExercises: boolean // also show exercises of other coaches
  othersTrainings: boolean // also show trainings of other coaches
  timerSets: number // own timer (Časomiera)
  timerWork: number // seconds of one set
  timerRest: number // seconds of rest between sets
  timerPrep: number // countdown before the start
  timerSwitchEvery: number // swap roles every N seconds of a set (0 = no swap)
  timerSwitchSeconds: number // time for the swap
  timerAtoshi: boolean // "Atoshi baraku": beep and a different blue 15 s before the end of a set
  timerDefaults: number // version of the timer defaults saved in this phone
  timerVolume: number // loudness of the timer beeps in % (0–100); each coach sets it in their own phone
  /** Own timer values before a ready-made timer (Tabata…) was picked – a second tap brings them back. */
  timerBeforePreset: TimerValues | null
  /** The ready-made timer that is chosen (Tabata, Pauza…), null = own timer. */
  timerPreset: string | null
}

export interface TimerValues {
  timerSets: number
  timerWork: number
  timerRest: number
  timerPrep: number
  timerSwitchEvery: number
  timerSwitchSeconds?: number
  timerAtoshi: boolean
}

/** The own timer when the Časomiera opens for the first time, and after the ↻ button. */
export const TIMER_DEFAULTS: Required<TimerValues> = {
  timerSets: 3,
  timerWork: 90,
  timerRest: 30,
  timerPrep: 10,
  timerSwitchEvery: 45,
  timerSwitchSeconds: 5,
  timerAtoshi: false,
}

const KEY = 'karate-training-planner-settings'
const DEFAULTS: Settings = {
  autoplayVideos: true,
  bigTrainingMedia: false,
  othersExercises: false,
  othersTrainings: false,
  ...TIMER_DEFAULTS,
  timerDefaults: 4,
  timerVolume: 70, // a little louder than the beeps before this setting existed
  timerBeforePreset: null,
  timerPreset: null,
}

/** Raise when the timer defaults change: phones that saved older values get the new ones once. */
const TIMER_DEFAULTS_VERSION = 4

function load(): Settings {
  try {
    const saved = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } as Settings
    if (saved.timerDefaults !== TIMER_DEFAULTS_VERSION) {
      return {
        ...saved,
        ...TIMER_DEFAULTS,
        timerBeforePreset: null,
        timerPreset: null,
        timerDefaults: TIMER_DEFAULTS_VERSION,
      }
    }
    return saved
  } catch {
    return DEFAULTS
  }
}

let current = load()
const listeners = new Set<() => void>()

export function updateSettings(change: Partial<Settings>) {
  current = { ...current, ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // Private mode or blocked storage: the setting works until the app is closed.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Current settings outside React (e.g. the volume of a beep). */
export function getSettings(): Settings {
  return current
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, () => current)
}
