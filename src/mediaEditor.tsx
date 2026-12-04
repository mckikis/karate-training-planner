import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { formatDuration } from './time'
import { useObjectUrl } from './components'

/*
 * Before a picture or video is uploaded, the coach can crop it (choose the part of the picture)
 * and – for a video – cut its length. Only the cropped version is uploaded, the original stays
 * in the phone, so the database is not filled with long or big files.
 *
 * Pictures are cropped with a canvas (JPEG). Videos are played once from the start to the end of
 * the chosen part and recorded from a canvas (MediaRecorder) – it takes as long as the part and
 * the quality drops a little; no extra library is needed. GIFs are not cropped (they would stop moving).
 */

export const MAX_MEDIA_MB = 40
const MAX_PHOTO_SIDE = 1600 // big phone photos are made smaller before upload
const MAX_VIDEO_SIDE = 720 // recorded videos: enough for a phone, small for the database
const MIN_VIDEO_SECONDS = 0.5

const VIDEO_EXTENSIONS = /\.(mp4|mov|m4v|webm|3gp)$/i

/** Picture or video – also for files without a type (some Android pickers send none). */
export function mediaKind(file: File): 'image' | 'video' {
  if (file.type.startsWith('video')) return 'video'
  if (!file.type && VIDEO_EXTENSIONS.test(file.name)) return 'video'
  return 'image'
}

const isHeic = (file: File) => /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)
const isGif = (file: File) => file.type === 'image/gif' || /\.gif$/i.test(file.name)

/** Decodes a photo – createImageBitmap, or an <img> where it cannot read the format (e.g. HEIC). */
async function decodePhoto(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number }> {
  try {
    const bitmap = await createImageBitmap(file)
    return { source: bitmap, width: bitmap.width, height: bitmap.height }
  } catch {
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return { source: img, width: img.naturalWidth, height: img.naturalHeight }
    } finally {
      // the canvas has the picture after drawImage; the URL can go a moment later
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    }
  }
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Obrázok sa nepodarilo spracovať.'))), 'image/jpeg', 0.85),
  )
}

/** Part of the picture in fractions 0…1 of its width and height. */
interface Crop {
  x: number
  y: number
  w: number
  h: number
}

const FULL: Crop = { x: 0, y: 0, w: 1, h: 1 }
const isFull = (c: Crop) => c.x <= 0.001 && c.y <= 0.001 && c.w >= 0.999 && c.h >= 0.999

/**
 * A photo cropped to the chosen part and made smaller (JPEG). A HEIC photo of an iPhone is always
 * turned into JPEG, so Android phones can show it too.
 */
async function cropPhoto(file: File, crop: Crop): Promise<Blob> {
  const heic = isHeic(file)
  if (isFull(crop) && !heic && !/^image\/(jpeg|png|webp)$/.test(file.type)) return file
  const { source, width, height } = await decodePhoto(file)
  const sw = crop.w * width
  const sh = crop.h * height
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(sw, sh))
  if (isFull(crop) && !heic && scale === 1 && file.size < 1024 * 1024) return file
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(sw * scale))
  canvas.height = Math.max(1, Math.round(sh * scale))
  canvas.getContext('2d')!.drawImage(source, crop.x * width, crop.y * height, sw, sh, 0, 0, canvas.width, canvas.height)
  const blob = await canvasToJpeg(canvas)
  return !isFull(crop) || heic || blob.size < file.size ? blob : file
}

/** A video format this browser can record – MP4 first, so iPhone and Android can both play it. */
function recordingType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined
  return ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) =>
    MediaRecorder.isTypeSupported(t),
  )
}

export function canEditVideo(): boolean {
  return !!recordingType() && typeof HTMLCanvasElement.prototype.captureStream === 'function'
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)

function once(target: EventTarget, event: string): Promise<void> {
  return new Promise((resolve) => target.addEventListener(event, () => resolve(), { once: true }))
}

/** Records the chosen part of the video (from start to end, cropped) into a new, smaller file. */
async function recordVideo(
  file: File,
  crop: Crop,
  start: number,
  end: number,
  onProgress: (done: number) => void,
): Promise<Blob> {
  const type = recordingType()
  if (!type) throw new Error('Tento prehliadač nevie video upraviť.')
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url
  // iPhone plays a video only when it is in the page – invisible and tiny.
  video.className = 'media-recorder-video'
  document.body.appendChild(video)
  try {
    if (video.readyState < 1) await once(video, 'loadedmetadata')
    const width = video.videoWidth
    const height = video.videoHeight
    const sw = crop.w * width
    const sh = crop.h * height
    const scale = Math.min(1, MAX_VIDEO_SIDE / Math.max(sw, sh))
    const canvas = document.createElement('canvas')
    canvas.width = even(sw * scale)
    canvas.height = even(sh * scale)
    const ctx = canvas.getContext('2d')!

    video.currentTime = start
    await once(video, 'seeked')
    const draw = () => ctx.drawImage(video, crop.x * width, crop.y * height, sw, sh, 0, 0, canvas.width, canvas.height)
    draw()

    const stream = canvas.captureStream(30)
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2_500_000 })
    const parts: Blob[] = []
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) parts.push(e.data)
    }
    const stopped = once(recorder, 'stop')
    recorder.start(250)
    await video.play()

    await new Promise<void>((resolve) => {
      const step = () => {
        draw()
        onProgress(Math.min(1, (video.currentTime - start) / (end - start)))
        if (video.currentTime >= end || video.ended) resolve()
        else requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
    video.pause()
    recorder.stop()
    stream.getTracks().forEach((t) => t.stop())
    await stopped
    onProgress(1)
    const blob = new Blob(parts, { type: type.split(';')[0] })
    if (blob.size === 0) throw new Error('Video sa nepodarilo upraviť.')
    return blob
  } finally {
    video.remove()
    URL.revokeObjectURL(url)
  }
}

/** Smallest frame: 10 % of the width or height. */
const MIN_CROP = 0.1

type DragMode = 'move' | 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'
const HANDLES: Exclude<DragMode, 'move'>[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** The frame after dragging a side, a corner (resize) or its inside (move) by dx, dy. */
function dragCrop(start: Crop, mode: DragMode, dx: number, dy: number): Crop {
  let { x, y, w, h } = start
  if (mode === 'move') {
    return { x: clamp(x + dx, 0, 1 - w), y: clamp(y + dy, 0, 1 - h), w, h }
  }
  if (mode.includes('w')) {
    const nx = clamp(x + dx, 0, x + w - MIN_CROP)
    w = x + w - nx
    x = nx
  }
  if (mode.includes('e')) w = clamp(w + dx, MIN_CROP, 1 - x)
  if (mode.includes('n')) {
    const ny = clamp(y + dy, 0, y + h - MIN_CROP)
    h = y + h - ny
    y = ny
  }
  if (mode.includes('s')) h = clamp(h + dy, MIN_CROP, 1 - y)
  return { x, y, w, h }
}

/**
 * Full-screen editor: drag the sides and corners of the frame to choose the part of the picture
 * (or move the frame), and for a video from when to when. "Použiť" returns the edited file
 * (or the original when nothing changed).
 */
export function MediaEditor({
  file,
  onDone,
  onCancel,
}: {
  file: File
  onDone: (blob: Blob, type: 'image' | 'video') => void
  onCancel: () => void
}) {
  const type = mediaKind(file)
  const gif = type === 'image' && isGif(file)
  const videoEditable = type === 'video' && canEditVideo()
  // the address of the picked file, released when the editor closes
  const url = useObjectUrl(file)

  const [natural, setNatural] = useState<{ w: number; h: number }>()
  const [crop, setCrop] = useState<Crop>(FULL)
  const [previewFailed, setPreviewFailed] = useState(false)
  const [duration, setDuration] = useState(0)
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(0)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef<{ mode: DragMode; px: number; py: number; start: Crop } | null>(null)

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    const mode = (e.target as HTMLElement).dataset.handle as DragMode | undefined
    if (!mode) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { mode, px: e.clientX, py: e.clientY, start: crop }
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current
    const box = stage.current?.getBoundingClientRect()
    if (!d || !box) return
    setCrop(dragCrop(d.start, d.mode, (e.clientX - d.px) / box.width, (e.clientY - d.py) / box.height))
  }

  function onPointerUp() {
    drag.current = null
  }

  // Showing the start of the part while moving the "Od" slider.
  function seek(seconds: number) {
    const video = videoRef.current
    if (video) {
      video.pause()
      video.currentTime = seconds
    }
  }

  function playPart() {
    const video = videoRef.current
    if (!video) return
    video.currentTime = start
    video.play().catch(() => {})
  }

  // Playing the part stops at its end.
  function onTimeUpdate() {
    const video = videoRef.current
    if (video && !video.paused && video.currentTime >= end) {
      video.pause()
      video.currentTime = start
    }
  }

  async function apply() {
    setError('')
    setBusy(true)
    try {
      let blob: Blob = file
      if (type === 'image' && !gif) {
        blob = await cropPhoto(file, crop)
      } else if (videoEditable && (!isFull(crop) || start > 0.05 || end < duration - 0.05)) {
        videoRef.current?.pause()
        blob = await recordVideo(file, crop, start, end, setProgress)
      }
      if (blob.size > MAX_MEDIA_MB * 1024 * 1024) {
        setError(
          type === 'video'
            ? `Video má aj po úprave viac ako ${MAX_MEDIA_MB} MB. Skráť ho (posuň „Od“ a „Do“).`
            : `Obrázok má viac ako ${MAX_MEDIA_MB} MB.`,
        )
        setBusy(false)
        return
      }
      onDone(blob, type)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Súbor sa nepodarilo upraviť.')
      setBusy(false)
    }
  }

  const tooBigUnedited = type === 'video' && !videoEditable && file.size > MAX_MEDIA_MB * 1024 * 1024

  return (
    <div className="sheet media-editor" role="dialog" aria-modal="true" aria-label="Upraviť obrázok alebo video">
      <div className="sheet-inner">
        <header className="topbar">
          <button type="button" className="icon-button" onClick={onCancel} aria-label="Zrušiť" disabled={busy}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
          <span className="topbar-title">{type === 'video' ? 'Upraviť video' : 'Upraviť obrázok'}</span>
          <span />
        </header>

        <div
          ref={stage}
          className="crop-stage"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {!url ? null : type === 'video' ? (
            <video
              ref={videoRef}
              src={url}
              muted
              playsInline
              preload="auto"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget
                setNatural({ w: v.videoWidth || 16, h: v.videoHeight || 9 })
                const d = Number.isFinite(v.duration) ? v.duration : 0
                setDuration(d)
                setEnd(d)
                // show the first frame (iPhone draws it only after a seek)
                v.currentTime = 0.05
              }}
              onTimeUpdate={onTimeUpdate}
            />
          ) : (
            <img
              src={url}
              alt=""
              onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              onError={() => {
                setNatural({ w: 1, h: 1 })
                setPreviewFailed(true)
                setError('Náhľad sa v tomto prehliadači nedá zobraziť. Obrázok sa nahrá celý (zmenšený).')
              }}
            />
          )}
          {!gif && (type === 'image' || videoEditable) && natural && !previewFailed && (
            <div
              className="crop-frame"
              data-handle="move"
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.w * 100}%`,
                height: `${crop.h * 100}%`,
              }}
            >
              {HANDLES.map((h) => (
                <span key={h} className={`crop-handle crop-handle-${h}`} data-handle={h} />
              ))}
            </div>
          )}
        </div>

        {gif ? (
          <p className="hint">GIF sa neoreže (prestal by sa hýbať), nahrá sa celý.</p>
        ) : type === 'video' && !videoEditable ? (
          <p className="hint">
            {tooBigUnedited
              ? `Tento prehliadač nevie video upraviť a video má viac ako ${MAX_MEDIA_MB} MB. Skráť ho v galérii telefónu.`
              : 'Tento prehliadač nevie video upraviť, nahrá sa celé.'}
          </p>
        ) : (
          <div className="crop-tools">
            <p className="hint crop-label">Orež potiahnutím strán alebo rohov rámika, rámik posunieš prstom.</p>
            {!isFull(crop) && (
              <button type="button" className="button button-small button-ghost" onClick={() => setCrop(FULL)} disabled={busy}>
                Celé
              </button>
            )}
          </div>
        )}

        {videoEditable && duration > 0 && (
          <div className="trim">
            <p className="field-label crop-label">
              Dĺžka: {formatDuration(Math.round(start))} – {formatDuration(Math.round(end))} ({Math.max(0, end - start).toFixed(1).replace('.', ',')} s)
            </p>
            <label className="range-field">
              <span className="field-label">Od</span>
              <input
                type="range"
                min={0}
                max={duration}
                step={0.1}
                value={start}
                disabled={busy}
                onChange={(e) => {
                  const v = Math.min(Number(e.target.value), end - MIN_VIDEO_SECONDS)
                  setStart(Math.max(0, v))
                  seek(Math.max(0, v))
                }}
              />
            </label>
            <label className="range-field">
              <span className="field-label">Do</span>
              <input
                type="range"
                min={0}
                max={duration}
                step={0.1}
                value={end}
                disabled={busy}
                onChange={(e) => {
                  const v = Math.max(Number(e.target.value), start + MIN_VIDEO_SECONDS)
                  setEnd(Math.min(duration, v))
                  seek(Math.min(duration, v))
                }}
              />
            </label>
            <button type="button" className="button button-small button-ghost" onClick={playPart} disabled={busy}>
              ▶ Prehrať úsek
            </button>
          </div>
        )}

        {busy && type === 'video' && videoEditable && (
          <p className="hint">Upravujem video… {Math.round(progress * 100)} % (trvá to tak dlho ako úsek videa)</p>
        )}
        {error && <p className="error" role="alert">{error}</p>}

        <div className="button-row media-editor-actions">
          <button type="button" className="button button-ghost" onClick={onCancel} disabled={busy}>
            Zrušiť
          </button>
          <button type="button" className="button button-primary" onClick={apply} disabled={busy || tooBigUnedited || !natural}>
            {busy ? 'Upravujem…' : 'Použiť'}
          </button>
        </div>
      </div>
    </div>
  )
}
