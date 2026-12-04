/*
 * Beeps of the timer (Web Audio – no sound files).
 * iPhone plays sound only after a tap, so unlockAudio() is called from the Start button.
 * With the ring/silent switch on silent, iPhone does not play these sounds.
 */

import { getSettings } from './settings'

let context: AudioContext | undefined

/** Loudness at 100 % – 70 % (the default) is a little louder than the beeps used to be. */
const MAX_GAIN = 0.6

export function unlockAudio() {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    context ??= new AudioCtx()
    if (context.state === 'suspended') context.resume().catch(() => {})
    // A silent tone makes iPhone allow sound for the rest of the session.
    tone(0, 0.01, 0)
  } catch {
    // no sound in this browser
  }
}

function tone(frequency: number, seconds: number, loudness = 1) {
  if (!context) return
  // loudness 0 = the silent tone of unlockAudio(); at volume 0 % the timer does not beep at all.
  const volume = loudness === 0 ? 0.0001 : loudness * MAX_GAIN * (Math.min(100, Math.max(0, getSettings().timerVolume)) / 100)
  if (volume <= 0) return
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = frequency
  const now = context.currentTime
  gain.gain.setValueAtTime(volume, now)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds)
  oscillator.connect(gain).connect(context.destination)
  oscillator.start(now)
  oscillator.stop(now + seconds + 0.02)
}

/** Beep in the settings while the volume is changed – sounds like the timer. */
export function volumeTestBeep() {
  unlockAudio()
  tone(1320, 0.35)
}

/** 3, 2, 1 seconds before the end of a part. */
export function shortBeep() {
  tone(880, 0.15)
}

/** A part starts or ends. */
export function longBeep() {
  tone(1320, 1.2)
}

/** "Atoshi baraku" – 15 seconds before the end of the set: two beeps. */
export function atoshiBeep() {
  tone(990, 0.3)
  setTimeout(() => tone(990, 0.3), 380)
}

/** The whole timer has finished. */
export function finishBeep() {
  tone(1320, 0.5)
  setTimeout(() => tone(1320, 0.5), 600)
  setTimeout(() => tone(1760, 1), 1200)
}
