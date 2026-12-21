import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { SERIES } from './lib/series.mjs'

// Phase 3 of notes/help-system-plan.md's pipeline: lay each narration clip (and its captions)
// onto the continuous capture at the moment the recording says that line started.
//
// Usage: node video/mux.mjs <topic>
// Reads out/<topic>/{capture.mp4,marks.json,narration/*}, writes out/videos/NN-<topic>.mp4 (with
// soft captions) and out/videos/NN-<topic>.srt (the same captions, for uploading separately).
// NN is the topic's place in lib/series.mjs, so the finished files sort in viewing order; the
// working files stay behind in out/<topic>/.
// The video opens on a title card (logo and title) that fades into the capture.

const __dirname = fileURLToPath(new URL('.', import.meta.url))

const topic = process.argv[2]
if (!topic) {
  console.error('Usage: node video/mux.mjs <topic>')
  process.exit(1)
}

const outDir = path.join(__dirname, 'out', topic)
const videosDir = path.join(__dirname, 'out', 'videos')
fs.mkdirSync(videosDir, { recursive: true })
const seriesIndex = SERIES.findIndex((entry) => entry.topic === topic)
const finalName = seriesIndex >= 0 ? `${String(seriesIndex + 1).padStart(2, '0')}-${topic}` : topic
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

// --- Title card ------------------------------------------------------------------------------
// A few seconds of logo and title before the app appears, so a video found on its own says what
// it is. Drawn by ffmpeg itself; the narration and captions all shift later by its length.
const CARD_SECONDS = 4
const LOGO_PATH = path.resolve(__dirname, '../../docs/public/logo-dark.png') // light-on-dark artwork
const CARD_BACKGROUND = '0x05070B' // the logo artwork's own background, so its edges disappear

// No "Tutorial N of M" line: it adds little, and goes stale whenever videos are added or reordered.
const cardTitle = SERIES.find((entry) => entry.topic === topic)?.title ?? topic

// drawtext wants a font *file*. Copied next to the text files in a scratch folder that ffmpeg
// runs from, so the filter graph names everything relatively — a Windows path's "C:" would
// otherwise need escaping inside the graph.
const FONT_CANDIDATES = {
  title: ['C:/Windows/Fonts/seguisb.ttf', 'C:/Windows/Fonts/segoeuib.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
}
const tmpDir = path.join(outDir, 'tmp')
fs.rmSync(tmpDir, { recursive: true, force: true })
fs.mkdirSync(tmpDir, { recursive: true })
for (const [role, candidates] of Object.entries(FONT_CANDIDATES)) {
  const found = candidates.find((candidate) => fs.existsSync(candidate))
  if (!found) throw new Error(`No ${role} font found for the title card (looked for ${candidates.join(', ')})`)
  fs.copyFileSync(found, path.join(tmpDir, `${role}.ttf`))
}
fs.writeFileSync(path.join(tmpDir, 'title.txt'), cardTitle)

// --- Timeline: silence up to each mark, then that line's clip --------------------------------
// Lines are placed where the recording says they started, plus the title card. If one would
// start before the last one finished (only possible if a record.js marks lines faster than
// they're spoken), it's pushed back to the end of the previous one rather than overlapping.
const segments = [] // { kind: 'silence', seconds } | { kind: 'clip', file }
const cues = []
let cursorMs = 0

for (const { id, startMs } of marks) {
  const beat = timings[id]
  if (!beat) throw new Error(`marks.json names "${id}", which has no narration — regenerate it.`)

  let placedAt = startMs + CARD_SECONDS * 1000
  if (placedAt < cursorMs) {
    console.warn(`[${topic}] "${id}" would overlap the previous line by ${cursorMs - placedAt}ms — delaying it.`)
    placedAt = cursorMs
  }
  if (placedAt > cursorMs) segments.push({ kind: 'silence', seconds: (placedAt - cursorMs) / 1000 })

  segments.push({ kind: 'clip', file: path.join(narrationDir, `${id}.mp3`) })
  cues.push(...shiftSrtCues(fs.readFileSync(path.join(narrationDir, `${id}.srt`), 'utf-8'), placedAt))
  cursorMs = placedAt + beat.durationSeconds * 1000
}

const finalSrtPath = path.join(videosDir, `${finalName}.srt`)
fs.writeFileSync(
  finalSrtPath,
  cues.map((cue, i) => `${i + 1}\n${formatSrtTime(cue.startMs)} --> ${formatSrtTime(cue.endMs)}\n${cue.text}\n`).join('\n'),
)

// --- Mux ---------------------------------------------------------------------------------------
// Inputs: 0 capture, 1 logo, 2..n narration clips, then the captions.
const probe = (args) => execFileSync('ffprobe', ['-v', 'error', ...args, capturePath]).toString('utf-8').trim()
const captureSeconds = Number.parseFloat(probe(['-show_entries', 'format=duration', '-of', 'csv=p=0']))
// Captures made before recorder.js tagged its color (BT.709) were converted with the SD
// matrix; read them as that, so re-muxing an older capture fixes its colors too.
const captureMatrix = probe(['-select_streams', 'v:0', '-show_entries', 'stream=color_space', '-of', 'csv=p=0']) === 'bt709' ? 'bt709' : 'bt601'

const clipFiles = segments.filter((s) => s.kind === 'clip').map((s) => s.file)
const inputArgs = [capturePath, LOGO_PATH, ...clipFiles, finalSrtPath].flatMap((file) => ['-i', file])

const fadeOutAt = (CARD_SECONDS - 0.6).toFixed(2)
const filterParts = [
  `color=c=${CARD_BACKGROUND}:s=1920x1080:r=30:d=${CARD_SECONDS}[bg]`,
  `[1:v]scale=1000:-1[logo]`,
  `[bg][logo]overlay=(W-w)/2:290:format=auto,` +
    `drawtext=fontfile=title.ttf:textfile=title.txt:fontcolor=white:fontsize=76:x=(w-tw)/2:y=710,` +
    `fade=t=in:st=0:d=0.5,fade=t=out:st=${fadeOutAt}:d=0.6,` +
    `scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1[card]`,
  `[0:v]scale=in_color_matrix=${captureMatrix}:out_color_matrix=bt709:in_range=tv:out_range=tv,` +
    `format=yuv420p,fade=t=in:st=0:d=0.4,setsar=1[capture]`,
  `[card][capture]concat=n=2:v=1:a=0[vout]`,
]
let clipIndex = 1
const concatLabels = segments.map((segment, i) => {
  const label = `s${i}`
  if (segment.kind === 'silence') {
    filterParts.push(`aevalsrc=0:s=24000:c=mono:d=${segment.seconds.toFixed(3)}[${label}]`)
  } else {
    clipIndex += 1
    filterParts.push(`[${clipIndex}:a]aformat=sample_rates=24000:channel_layouts=mono[${label}]`)
  }
  return `[${label}]`
})
// Pad the narration out to the video's full length; the output length is set by -t below
// (-shortest can't be used: the caption track ends with its last cue).
filterParts.push(`${concatLabels.join('')}concat=n=${segments.length}:v=0:a=1,apad[aout]`)

const finalVideoPath = path.join(videosDir, `${finalName}.mp4`)
// Written under a working name and renamed into place, so a video left open in a player (which
// locks the file on Windows) costs a rename, not the whole encode — see the end of the file.
const workingPath = path.join(videosDir, `${finalName}.encoding.mp4`)
execFileSync(
  'ffmpeg',
  [
    '-y',
    '-loglevel', 'error',
    ...inputArgs,
    '-filter_complex', filterParts.join(';'),
    '-map', '[vout]',
    '-map', '[aout]',
    '-map', `${clipFiles.length + 2}:s`,
    // Re-encoded (the card has to be joined on), at a quality meant for uploading rather than
    // the capture's near-lossless working copy.
    '-c:v', 'libx264',
    '-preset', 'slow',
    '-crf', '18',
    '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-color_range', 'tv',
    '-c:a', 'aac',
    '-b:a', '160k',
    '-c:s', 'mov_text',
    '-metadata:s:s:0', 'language=eng',
    '-t', (CARD_SECONDS + captureSeconds).toFixed(3),
    '-movflags', '+faststart',
    workingPath,
  ],
  { cwd: tmpDir, stdio: ['ignore', 'ignore', 'inherit'] },
)

fs.rmSync(tmpDir, { recursive: true, force: true })

let writtenPath = finalVideoPath
try {
  fs.rmSync(finalVideoPath, { force: true })
  fs.renameSync(workingPath, finalVideoPath)
} catch (error) {
  if (!['EBUSY', 'EPERM', 'EACCES'].includes(error.code)) throw error
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')
  writtenPath = path.join(videosDir, `${finalName}-${stamp}.mp4`)
  fs.renameSync(workingPath, writtenPath)
  console.warn(`[${topic}] ${finalName}.mp4 is open elsewhere (a video player?), so this one was saved alongside it.`)
}
console.log(`[${topic}] wrote ${writtenPath} and ${finalSrtPath}`)
