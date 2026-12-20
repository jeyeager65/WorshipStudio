import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

// Phase 1 of notes/help-system-plan.md's pipeline: generate each line's narration first and
// measure its real length, so the recording can pace the app to match — not the other way
// around. `edge-tts` is the project's only Python dependency, run as a plain CLI subprocess.
//
// Usage: node video/generate-narration.mjs <topic>
// Reads topics/<topic>/script.json, writes out/<topic>/narration/{<id>.mp3,<id>.srt,timings.json}.
// A line whose text hasn't changed since the last run is reused rather than re-synthesized.

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const VOICE = 'en-US-AndrewNeural'
const PYTHON = process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3')

const topic = process.argv[2]
if (!topic) {
  console.error('Usage: node video/generate-narration.mjs <topic>')
  process.exit(1)
}

const scriptPath = path.join(__dirname, 'topics', topic, 'script.json')
const script = JSON.parse(fs.readFileSync(scriptPath, 'utf-8'))
const outDir = path.join(__dirname, 'out', topic, 'narration')
fs.mkdirSync(outDir, { recursive: true })

const timingsPath = path.join(outDir, 'timings.json')
const previous = fs.existsSync(timingsPath) ? JSON.parse(fs.readFileSync(timingsPath, 'utf-8')) : {}

const seen = new Set()
const timings = {}

for (const { id, text } of script) {
  if (seen.has(id)) throw new Error(`Duplicate line id "${id}" in ${scriptPath}`)
  seen.add(id)

  const mediaPath = path.join(outDir, `${id}.mp3`)
  const srtPath = path.join(outDir, `${id}.srt`)

  if (previous[id]?.text === text && fs.existsSync(mediaPath) && fs.existsSync(srtPath)) {
    timings[id] = previous[id]
    continue
  }

  console.log(`[${topic}] narrating "${id}"...`)
  execFileSync(
    PYTHON,
    ['-m', 'edge_tts', '--voice', VOICE, '--text', text, '--write-media', mediaPath, '--write-subtitles', srtPath],
    { stdio: 'inherit' },
  )

  const durationOutput = execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'csv=p=0',
    mediaPath,
  ]).toString('utf-8')
  const durationSeconds = Number.parseFloat(durationOutput.trim())
  if (!Number.isFinite(durationSeconds)) {
    throw new Error(`ffprobe couldn't read a duration for ${mediaPath} (got "${durationOutput}")`)
  }

  timings[id] = { text, durationSeconds }
}

fs.writeFileSync(timingsPath, JSON.stringify(timings, null, 2))
const total = Object.values(timings).reduce((sum, t) => sum + t.durationSeconds, 0)
console.log(`[${topic}] ${script.length} lines, ${total.toFixed(1)}s of narration → ${timingsPath}`)
