import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { placeWindow } from './recorder.js'

// Shows a PDF the app made, on camera. The app's own "Open PDF" asks where to save in a native
// dialog WebDriver can't drive, then opens the file in the operator's default viewer — often
// their own browser, with their tabs and bookmarks in shot. So the click is real and the app
// really writes the file, but the dialog is answered for it with a temporary folder, and the
// file opens in an Edge window with no tabs, no address bar and an empty throwaway profile.

/** Answers the app's next save dialog with a temporary file, and stops it opening that file
 *  itself. Returns a function that waits for the file and gives its path. */
export async function catchNextPdf(name = 'Bulletin.pdf') {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'worship-studio-video-pdf-')), name)
  // Tauri's commands travel over fetch (ipc.localhost), looked up on window at each call.
  await browser.execute((savePath) => {
    const original = window.fetch
    const reply = (value) =>
      new Response(JSON.stringify(value), {
        headers: { 'Content-Type': 'application/json', 'Tauri-Response': 'ok' },
      })
    window.fetch = async (input, init) => {
      const url = decodeURIComponent(typeof input === 'string' ? input : input.url)
      if (url.endsWith('plugin:dialog|save')) return reply(savePath)
      if (url.endsWith('/open_file')) {
        window.fetch = original
        return reply(null)
      }
      return original.call(window, input, init)
    }
  }, file)

  return async function caught() {
    // The page says so once the write has finished, so the file is never read half-written.
    await $('.bulletin-status-alert*=PDF saved').waitForExist({ timeout: 20000 })
    if (!fs.existsSync(file)) throw new Error(`The app said it saved the PDF, but ${file} isn't there`)
    return file
  }
}

const EDGE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
]

const temporary = []
process.on('exit', () => {
  for (const dir of temporary) {
    try {
      fs.rmSync(dir, { recursive: true, force: true })
    } catch {
      // Still held open — it's only an empty profile or a sample PDF in the temp folder.
    }
  }
})

/** Opens `file` in its own window beside the recorded region, since Edge takes a few seconds to
 *  draw a PDF. `title` names the window and must be unique; `view` is a PDF open parameter such
 *  as "zoom=125". Call `show()` once it has had time to load, and `close()` when done. Windows
 *  prepared later show on top. */
export function preparePdf(file, title, view) {
  const edge = EDGE.find((candidate) => fs.existsSync(candidate))
  if (!edge) throw new Error('Microsoft Edge was not found, and is needed to show the PDF')
  const copy = path.join(path.dirname(file), `${title}.pdf`)
  fs.copyFileSync(file, copy)
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'worship-studio-video-edge-'))
  temporary.push(profile, path.dirname(file))
  const url = `file:///${encodeURI(copy.replace(/\\/g, '/'))}#toolbar=0&navpanes=0&${view}`
  const child = spawn(
    edge,
    [
      `--app=${url}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--force-dark-mode',
      '--window-position=1960,0',
      '--window-size=1920,1080',
    ],
    { stdio: 'ignore' },
  )
  return {
    show() {
      placeWindow({ include: `${title}.pdf`, exclude: '', x: 0, y: 0, width: 1920, height: 1080, focus: true })
    },
    close() {
      try {
        execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' })
      } catch {
        // Already closed — fine.
      }
    },
  }
}
