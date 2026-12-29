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

// The edge-tts service drops connections now and then ("closed the connection before sending
// any audio"), more often when lines are requested back to back. A short pause between lines and
// a few spaced retries ride that out; lines already done are kept (see above), so a run that
// still fails resumes where it stopped.
const PAUSE_BETWEEN_LINES_MS = 1500
const RETRY_DELAYS_MS = [5000, 15000, 30000]

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

let synthesizedAny = false
function synthesize(text, mediaPath, srtPath) {
  if (synthesizedAny) sleep(PAUSE_BETWEEN_LINES_MS)
  synthesizedAny = true
  const args = ['-m', 'edge_tts', '--voice', VOICE, '--text', text, '--write-media', mediaPath, '--write-subtitles', srtPath]
  for (let attempt = 0; ; attempt++) {
    try {
      execFileSync(PYTHON, args, { stdio: ['ignore', 'inherit', 'pipe'] })
      return
    } catch (error) {
      fs.rmSync(mediaPath, { force: true })
      fs.rmSync(srtPath, { force: true })
      const reason = String(error.stderr ?? '').trim().split(/\r?\n/).at(-1) || error.message
      if (attempt >= RETRY_DELAYS_MS.length) {
        throw new Error(`edge-tts failed ${attempt + 1} times; last error: ${reason}`)
      }
      console.warn(`  edge-tts failed (${reason}) — retrying in ${RETRY_DELAYS_MS[attempt] / 1000}s`)
      sleep(RETRY_DELAYS_MS[attempt])
    }
  }
}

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
  synthesize(text, mediaPath, srtPath)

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
  // After every line, not just at the end, so a run that fails part-way resumes from here.
  fs.writeFileSync(timingsPath, JSON.stringify({ ...previous, ...timings }, null, 2))
}

fs.writeFileSync(timingsPath, JSON.stringify(timings, null, 2))
const total = Object.values(timings).reduce((sum, t) => sum + t.durationSeconds, 0)
console.log(`[${topic}] ${script.length} lines, ${total.toFixed(1)}s of narration → ${timingsPath}`)
