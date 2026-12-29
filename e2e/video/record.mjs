import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

// Runs the whole tutorial pipeline (notes/help-system-plan.md) for one topic, several, or all:
// narrate → drive the app and record → mux. Each recording gets its own wdio run, so every
// video starts from a freshly reset e2e sandbox rather than whatever the last one left behind.
//
// Usage (from e2e/):
//   node video/record.mjs                    list the topics
//   node video/record.mjs all                every topic, in series order
//   node video/record.mjs overview presenting-live
//   node video/record.mjs adding-songs --mux-only    re-mux an existing capture (no app run)
//   node video/record.mjs adding-songs --rehearse    walk the steps quickly, no video made
//
// Needs, on PATH: ffmpeg/ffprobe, python with edge-tts (`pip install edge-tts`), and a binary
// from `npm run build:app` (the harness refuses any other — see helpers/harness.js).

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const e2eDir = path.resolve(__dirname, '..')
const topicsDir = path.join(__dirname, 'topics')

import { SERIES as SERIES_ENTRIES } from './lib/series.mjs'

const SERIES = SERIES_ENTRIES.map((entry) => entry.topic)

const args = process.argv.slice(2)
const muxOnly = args.includes('--mux-only')
const rehearse = args.includes('--rehearse')
const requested = args.filter((a) => !a.startsWith('--'))

const available = fs.readdirSync(topicsDir).filter((d) => fs.existsSync(path.join(topicsDir, d, 'record.js')))
const ordered = [...SERIES.filter((t) => available.includes(t)), ...available.filter((t) => !SERIES.includes(t))]

if (requested.length === 0) {
  console.log('Topics, in series order:\n' + ordered.map((t) => `  ${t}`).join('\n'))
  console.log('\nRun one with "node video/record.mjs <topic>", or "all".')
  process.exit(0)
}

const topics = requested.includes('all') ? ordered : requested
for (const topic of topics) {
  if (!available.includes(topic)) {
    console.error(`Unknown topic "${topic}". Known: ${ordered.join(', ')}`)
    process.exit(1)
  }
}

const run = (cmd, cmdArgs, env = {}) =>
  execFileSync(cmd, cmdArgs, { cwd: e2eDir, stdio: 'inherit', env: { ...process.env, ...env }, shell: process.platform === 'win32' })

const failures = []
for (const topic of topics) {
  console.log(`\n=== ${topic} ===`)
  try {
    if (!muxOnly) {
      if (!rehearse) run('node', ['video/generate-narration.mjs', topic])
      run('npx', ['wdio', 'run', 'wdio.record.conf.js'], { VIDEO_TOPIC: topic, ...(rehearse && { VIDEO_REHEARSE: '1' }) })
    }
    if (!rehearse) run('node', ['video/mux.mjs', topic])
  } catch (error) {
    // Keep going: one broken topic shouldn't cost a re-record of the others.
    failures.push(topic)
    console.error(`[${topic}] failed: ${error.message.split('\n')[0]}`)
  }
}

console.log(
  rehearse
    ? '\nRehearsal over; no video made.'
    : `\nDone. Finished videos are in ${path.join(__dirname, 'out', 'videos')}`,
)
if (failures.length) {
  console.error(
    `Failed: ${failures.join(', ')}. If a recording step failed, e2e/screenshots/ has the screen at that moment.`,
  )
  process.exit(1)
}
