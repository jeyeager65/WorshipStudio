import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

// Phase 3 of notes/help-system-plan.md's pipeline: lay each narration clip (and its captions)
// onto the continuous capture at the moment the recording says that line started.
//
// Usage: node video/mux.mjs <topic>
// Reads out/<topic>/{capture.mp4,marks.json,narration/*}, writes out/<topic>/<topic>.mp4 (with
// soft captions) and out/<topic>/<topic>.srt (the same captions, for uploading separately).

const __dirname = fileURLToPath(new URL('.', import.meta.url))

const topic = process.argv[2]
if (!topic) {
  console.error('Usage: node video/mux.mjs <topic>')
  process.exit(1)
}

const outDir = path.join(__dirname, 'out', topic)
const narrationDir = path.join(outDir, 'narration')
const capturePath = path.join(outDir, 'capture.mp4')
for (const required of [capturePath, path.join(outDir, 'marks.json'), path.join(narrationDir, 'timings.json')]) {
  if (!fs.existsSync(required)) throw new Error(`${required} is missing — run "node video/record.mjs ${topic}".`)
}

const timings = JSON.parse(fs.readFileSync(path.join(narrationDir, 'timings.json'), 'utf-8'))
const { marks } = JSON.parse(fs.readFileSync(path.join(outDir, 'marks.json'), 'utf-8'))

// --- SRT helpers -----------------------------------------------------------------------------
function parseSrtTime(text) {
  const [, h, m, s, ms] = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(text)
  return ((Number(h) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(ms)
}
function formatSrtTime(ms) {
  const clamped = Math.max(0, Math.round(ms))
  const pad = (n, len = 2) => String(n).padStart(len, '0')
  return `${pad(Math.floor(clamped / 3600000))}:${pad(Math.floor((clamped % 3600000) / 60000))}:${pad(
    Math.floor((clamped % 60000) / 1000),
  )},${pad(clamped % 1000, 3)}`
}
function shiftSrtCues(srtContent, offsetMs) {
  const cues = []
  for (const block of srtContent.trim().split(/\r?\n\r?\n/).filter(Boolean)) {
    const lines = block.split(/\r?\n/)
    const timeLine = lines.find((line) => line.includes('-->'))
    if (!timeLine) continue
    const [startText, endText] = timeLine.split('-->').map((s) => s.trim())
    cues.push({
      startMs: parseSrtTime(startText) + offsetMs,
      endMs: parseSrtTime(endText) + offsetMs,
      text: lines.slice(lines.indexOf(timeLine) + 1).join('\n'),
    })
  }
  return cues
}

// --- Timeline: silence up to each mark, then that line's clip --------------------------------
// Lines are placed where the recording says they started. If one would start before the last
// one finished (only possible if a record.js marks lines faster than they're spoken), it's
// pushed back to the end of the previous one rather than overlapping, with a warning.
const segments = [] // { kind: 'silence', seconds } | { kind: 'clip', file }
const cues = []
let cursorMs = 0

for (const { id, startMs } of marks) {
  const beat = timings[id]
  if (!beat) throw new Error(`marks.json names "${id}", which has no narration — regenerate it.`)

  let placedAt = startMs
  if (placedAt < cursorMs) {
    console.warn(`[${topic}] "${id}" would overlap the previous line by ${cursorMs - placedAt}ms — delaying it.`)
    placedAt = cursorMs
  }
  if (placedAt > cursorMs) segments.push({ kind: 'silence', seconds: (placedAt - cursorMs) / 1000 })

  segments.push({ kind: 'clip', file: path.join(narrationDir, `${id}.mp3`) })
  cues.push(...shiftSrtCues(fs.readFileSync(path.join(narrationDir, `${id}.srt`), 'utf-8'), placedAt))
  cursorMs = placedAt + beat.durationSeconds * 1000
}

const finalSrtPath = path.join(outDir, `${topic}.srt`)
fs.writeFileSync(
  finalSrtPath,
  cues.map((cue, i) => `${i + 1}\n${formatSrtTime(cue.startMs)} --> ${formatSrtTime(cue.endMs)}\n${cue.text}\n`).join('\n'),
)

// --- Mux: the capture is already visually lossless standard-profile H.264 (see recorder.js),
// so the video is stream-copied; the audio is built in one filter graph from silences
// (aevalsrc) and the clips, concatenated in order. ----------------------------------------------
const clipFiles = segments.filter((s) => s.kind === 'clip').map((s) => s.file)
const inputArgs = [capturePath, ...clipFiles, finalSrtPath].flatMap((file) => ['-i', file])

const filterParts = []
const concatLabels = []
let clipIndex = 0
segments.forEach((segment, i) => {
  const label = `s${i}`
  if (segment.kind === 'silence') {
    filterParts.push(`aevalsrc=0:s=24000:c=mono:d=${segment.seconds.toFixed(3)}[${label}]`)
  } else {
    clipIndex += 1
    filterParts.push(`[${clipIndex}:a]aformat=sample_rates=24000:channel_layouts=mono[${label}]`)
  }
  concatLabels.push(`[${label}]`)
})
// Pad the narration out to the video's full length so -shortest never trims the ending.
filterParts.push(`${concatLabels.join('')}concat=n=${segments.length}:v=0:a=1,apad[aout]`)

// The final file runs exactly as long as the capture. -shortest can't be used for that: the
// caption track ends with the last cue and would cut the video there.
const captureSeconds = Number.parseFloat(
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', capturePath])
    .toString('utf-8')
    .trim(),
)

const finalVideoPath = path.join(outDir, `${topic}.mp4`)
execFileSync(
  'ffmpeg',
  [
    '-y',
    '-loglevel', 'error',
    ...inputArgs,
    '-filter_complex', filterParts.join(';'),
    '-map', '0:v',
    '-map', '[aout]',
    '-map', `${clipFiles.length + 1}:s`,
    '-c:v', 'copy',
    '-c:a', 'aac',
    '-b:a', '160k',
    '-c:s', 'mov_text',
    '-metadata:s:s:0', 'language=eng',
    '-t', captureSeconds.toFixed(3),
    '-movflags', '+faststart',
    finalVideoPath,
  ],
  { stdio: ['ignore', 'ignore', 'inherit'] },
)

console.log(`[${topic}] wrote ${finalVideoPath} and ${finalSrtPath}`)
