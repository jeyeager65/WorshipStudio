import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, execFileSync } from 'node:child_process'
import {
  BUFFER_SECONDS,
  CLICK_MOVE_MS,
  CLICK_SETTLE_MS,
  CLICK_HOLD_MS,
  CLICK_POST_MS,
  SLOW_CLICK_MOVE_MS,
  SLOW_CLICK_SETTLE_MS,
  SLOW_CLICK_HOLD_MS,
  SLOW_CLICK_POST_MS,
  TYPE_CHAR_MS,
} from './timing.mjs'
import { glideCursorTo, mouseButton, screenCenterOf, stopCursorHelper } from './cursor.js'

// Everything a topic's *.record.js needs to drive the app on camera: pin the window, start and
// stop the capture, move the pointer like a person would, and — the part mux.mjs depends on —
// note the real moment each narration line starts. See notes/help-system-plan.md's
// "Tutorial series" section.
//
// Why marks rather than arithmetic: the proof of concept's mux.mjs rebuilt the timeline by
// adding up fixed click durations ahead of each line (PRE_ACTION_SECONDS). That only holds while
// every step is exactly one click. A tutorial types, opens dialogs and waits on loads whose
// length nobody can know ahead of time, so the recorder now writes down when each line actually
// started, measured against the capture's own clock, and the mux places the audio there.

const __dirname = fileURLToPath(new URL('.', import.meta.url))
export const videoRoot = path.resolve(__dirname, '..')

export function topicFromEnv() {
  const topic = process.env.VIDEO_TOPIC
  if (!topic) throw new Error('VIDEO_TOPIC is not set — run recordings through "node video/record.mjs <topic>".')
  return topic
}

export function topicOutDir(topic) {
  return path.join(videoRoot, 'out', topic)
}

// --- Pointer and keyboard -------------------------------------------------------------------

// Glides the real, recorded cursor onto `el` (see cursor.js), then puts WebDriver's own pointer
// there too so the app sees the hover. Scrolls first only if the element is off screen.
async function pointAt(el, moveMs) {
  if (!(await el.isDisplayed({ withinViewport: true }))) await el.scrollIntoView({ block: 'center' })
  const { x, y } = await screenCenterOf(el)
  await glideCursorTo(x, y, moveMs)
  await browser
    .action('pointer', { parameters: { pointerType: 'mouse' } })
    .move({ duration: 0, origin: el })
    .perform()
}

// A gliding cursor move + hover + click, instead of WebDriver's default instant/teleport
// click — makes the recording read as a person driving the app rather than a script.
export async function humanClick(
  elementOrSelector,
  { moveMs = CLICK_MOVE_MS, settleMs = CLICK_SETTLE_MS, holdMs = CLICK_HOLD_MS, postMs = CLICK_POST_MS } = {},
) {
  const el = typeof elementOrSelector === 'string' ? await $(elementOrSelector) : elementOrSelector
  await el.waitForExist({ timeout: 15000 })
  await el.waitForClickable({ timeout: 15000 })
  await pointAt(el, moveMs)
  await browser
    .action('pointer', { parameters: { pointerType: 'mouse' } })
    .move({ duration: 0, origin: el })
    .pause(settleMs)
    .down({ button: 0 })
    .pause(holdMs)
    .up({ button: 0 })
    .pause(postMs)
    .perform()
  return el
}

// For the moments a viewer should be able to watch happen, not just glimpse.
export async function slowHumanClick(elementOrSelector) {
  return humanClick(elementOrSelector, {
    moveMs: SLOW_CLICK_MOVE_MS,
    settleMs: SLOW_CLICK_SETTLE_MS,
    holdMs: SLOW_CLICK_HOLD_MS,
    postMs: SLOW_CLICK_POST_MS,
  })
}

// Glide to an element and rest there without clicking — for pointing at something the video
// talks about but must not press (a button that opens a native OS dialog, say, which WebDriver
// can't drive; see setup-wizard.spec.js).
export async function hover(elementOrSelector, { moveMs = SLOW_CLICK_MOVE_MS } = {}) {
  const el = typeof elementOrSelector === 'string' ? await $(elementOrSelector) : elementOrSelector
  await el.waitForExist({ timeout: 15000 })
  await pointAt(el, moveMs)
  return el
}

// Drags `from` up or down onto `to`, for a sortable list. Those lists use the browser's native
// drag and drop, which WebDriver's pointer doesn't start, so this one uses the real mouse button.
export async function humanDrag(from, to) {
  await pointAt(from, SLOW_CLICK_MOVE_MS)
  const start = await screenCenterOf(from)
  const end = await screenCenterOf(to)
  await browser.pause(SLOW_CLICK_SETTLE_MS)
  await mouseButton('down')
  try {
    await browser.pause(250)
    // A nudge first: the browser only starts a drag once the pressed mouse has moved a little.
    await glideCursorTo(start.x, start.y + Math.sign(end.y - start.y) * 10, 200)
    await glideCursorTo(end.x, end.y, 1300)
    await browser.pause(500)
  } finally {
    await mouseButton('up')
  }
  await browser.pause(SLOW_CLICK_POST_MS)
}

// Types one character at a time so the text visibly appears, rather than setValue's instant
// paste. Clicks the field first so the caret is where the viewer expects it; `replace` selects
// what's already there first, the way a person retypes a default like "New Part".
export async function humanType(elementOrSelector, text, { charMs = TYPE_CHAR_MS, replace = false } = {}) {
  const el = await humanClick(elementOrSelector)
  if (replace) await browser.keys(['Control', 'a'])
  for (const ch of text) {
    await browser.keys(ch === '\n' ? 'Enter' : ch)
    await browser.pause(charMs)
  }
  return el
}

// Puts a block of text in at once, the way a paste looks — for lyrics too long to sit through
// being typed.
export async function humanPaste(elementOrSelector, text) {
  const el = await humanClick(elementOrSelector)
  await el.setValue(text)
  return el
}

// `selector` inside the most recently opened `scope` — e.g. an option in the dropdown that is
// open right now (".v-overlay--active"), when a dialog's own overlay is active underneath it.
// WebdriverIO's text selectors ("*=Text") can't be nested in CSS (".menu .item*=Text" is an
// invalid selector), so the scope is found first and searched from.
export async function inLatest(scope, selector) {
  const scopes = await $$(scope)
  if (scopes.length === 0) throw new Error(`Nothing matches ${scope}`)
  const el = await scopes[scopes.length - 1].$(selector)
  await el.waitForExist({ timeout: 15000 })
  return el
}

// A Vuetify text field's <input> found by its visible label, scoped to `root` when given —
// labels like "Search songs…" are stable user-facing copy, where generated ids are not.
export async function fieldByLabel(labelText, root) {
  const scope = root ?? browser
  const label = await scope.$(`label*=${labelText}`)
  await label.waitForExist({ timeout: 15000 })
  const field = await label.parentElement()
  const input = await field.$('input, textarea')
  return (await input.isExisting()) ? input : $(`[aria-labelledby="${await label.getAttribute('id')}"]`)
}

// --- Window placement -----------------------------------------------------------------------

// WebDriver's setWindowRect uses OS logical/DPI-scaled coordinates, which don't reliably line
// up with the raw physical pixels ffmpeg's gdigrab captures on a scaled or multi-monitor
// desktop (the first attempt at this left the operator's other windows visible at the edges).
// Pinning the window with a DPI-aware native Win32 call instead guarantees it lands at the
// exact physical (0,0)-(1920,1080) region gdigrab reads, regardless of the operator's own
// monitor size/scaling/arrangement.
//
// Matches on any top-level window whose title contains "Worship Studio" (an exact FindWindow
// match came back empty against the running app). `exclude` skips the audience window, whose
// title also contains it, so pinning never grabs the wrong one while presenting.
//
// A plain MoveWindow(0,0,1920,1080) left a ~10px band of desktop visible on every edge —
// Windows gives even borderless windows an invisible resize-border/drop-shadow margin.
// DWMWA_EXTENDED_FRAME_BOUNDS reports the actual *visible* frame; measuring the gap between the
// two and compensating lets the visible content land exactly at (0,0)-(1920,1080).
// The audience window is titled "Worship Studio — Presentation", hence the default exclude.
export function pinWindowToTopLeft() {
  placeWindow({ include: 'Worship Studio', exclude: 'Presentation', x: 0, y: 0, width: 1920, height: 1080, focus: true })
}

// Moves the audience window out of the captured region — for a single-monitor machine, where
// Start Presenting fills the only screen, including the part being recorded. `x` defaults to
// just right of the capture; fine on any screen wider than 1920 physical pixels.
export function parkPresentationWindow({ x = 1920, y = 0 } = {}) {
  placeWindow({ include: 'Presentation', exclude: '', x, y, width: 1920, height: 1080, focus: false })
}

// Finds the first visible top-level window whose title contains `include` (and not `exclude`)
// and puts its *visible* frame at exactly (x, y, width, height) in physical pixels.
export function placeWindow({ include, exclude, x, y, width, height, focus }) {
  const quote = (text) => `'${String(text).replace(/'/g, "''")}'`
  const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public struct WsVideoRect { public int Left; public int Top; public int Right; public int Bottom; }
public class WsVideoWin32 {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc enumProc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out WsVideoRect lpRect);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out WsVideoRect pvAttribute, int cbAttribute);
}
"@
[WsVideoWin32]::SetProcessDPIAware() | Out-Null
$include = ${quote(include)}
$exclude = ${quote(exclude)}
$script:target = [IntPtr]::Zero
$proc = [WsVideoWin32+EnumWindowsProc]{
  param($hWnd, $lParam)
  if (-not [WsVideoWin32]::IsWindowVisible($hWnd)) { return $true }
  $sb = New-Object System.Text.StringBuilder 256
  [WsVideoWin32]::GetWindowText($hWnd, $sb, 256) | Out-Null
  $title = $sb.ToString()
  if ($title.Length -gt 0) { Write-Host "window: $title" }
  if ($script:target -eq [IntPtr]::Zero -and $title -like "*$include*" -and -not ($exclude -and $title -like "*$exclude*")) { $script:target = $hWnd }
  return $true
}
[WsVideoWin32]::EnumWindows($proc, [IntPtr]::Zero) | Out-Null
$target = $script:target
if ($target -eq [IntPtr]::Zero) { throw "Couldn't find a visible window titled '*$include*' to position." }
[WsVideoWin32]::ShowWindow($target, 9) | Out-Null
[WsVideoWin32]::MoveWindow($target, ${x}, ${y}, ${width}, ${height}, $true) | Out-Null

$DWMWA_EXTENDED_FRAME_BOUNDS = 9
$windowRect = New-Object WsVideoRect
$frameRect = New-Object WsVideoRect
[WsVideoWin32]::GetWindowRect($target, [ref]$windowRect) | Out-Null
[WsVideoWin32]::DwmGetWindowAttribute($target, $DWMWA_EXTENDED_FRAME_BOUNDS, [ref]$frameRect, [Runtime.InteropServices.Marshal]::SizeOf([type][WsVideoRect])) | Out-Null
$leftInset = $frameRect.Left - $windowRect.Left
$topInset = $frameRect.Top - $windowRect.Top
$rightInset = $windowRect.Right - $frameRect.Right
$bottomInset = $windowRect.Bottom - $frameRect.Bottom
Write-Host "insets: left=$leftInset top=$topInset right=$rightInset bottom=$bottomInset"
[WsVideoWin32]::MoveWindow($target, ${x} - $leftInset, ${y} - $topInset, ${width} + $leftInset + $rightInset, ${height} + $topInset + $bottomInset, $true) | Out-Null
if (${focus ? '$true' : '$false'}) { [WsVideoWin32]::SetForegroundWindow($target) | Out-Null }
`
  execFileSync('powershell', ['-NoProfile', '-Command', script], { stdio: 'inherit' })
}

// --- Capture and narration marks ------------------------------------------------------------

/**
 * Starts ffmpeg on the pinned 1920x1080 region and returns a session whose `say(id)` marks
 * where a narration line begins and then holds for that line's length, and whose `stop()`
 * finishes the capture and writes marks.json beside it.
 */
export async function startRecording(topic) {
  // record.mjs --rehearse: every step for real, but barely stopping for the narration, which
  // needn't exist yet.
  const rehearsing = Boolean(process.env.VIDEO_REHEARSE)
  const lineMs = (beat) => (rehearsing ? 700 : (beat.durationSeconds + BUFFER_SECONDS) * 1000)
  const outDir = topicOutDir(topic)
  const narrationDir = path.join(outDir, 'narration')
  const timingsPath = path.join(narrationDir, 'timings.json')
  if (!rehearsing && !fs.existsSync(timingsPath)) {
    throw new Error(`${timingsPath} is missing — generate the narration first (video/record.mjs does).`)
  }
  const scriptPath = path.join(videoRoot, 'topics', topic, 'script.json')
  const timings = rehearsing
    ? Object.fromEntries(JSON.parse(fs.readFileSync(scriptPath, 'utf-8')).map((line) => [line.id, line]))
    : JSON.parse(fs.readFileSync(timingsPath, 'utf-8'))

  pinWindowToTopLeft()
  // Start the cursor somewhere neutral inside the frame, rather than wherever the operator's
  // own mouse was left (possibly off the recorded region entirely).
  await glideCursorTo(1400, 600, 0)

  fs.mkdirSync(outDir, { recursive: true })
  const capturePath = path.join(outDir, 'capture.mp4')
  fs.rmSync(capturePath, { force: true })

  // gdigrab's window-title capture (`-i title=...`) BitBlts that HWND directly, which often
  // fails to reflect updates for GPU-composited WebView2 windows — the first attempt froze on
  // its opening frame. Capturing the pinned screen *region* reads the real DWM-composited image.
  //
  // crf 0 forces x264 into High 4:4:4 Predictive even for 4:2:0 input, which most players
  // silently fail to decode (a white frame with the audio playing). crf 1 stays in the normal
  // High profile and is visually lossless for desktop content.
  const spawnedAt = Date.now()
  const ffmpeg = spawn(
    'ffmpeg',
    [
      '-y',
      '-f', 'gdigrab',
      '-framerate', '30',
      '-draw_mouse', '1',
      '-offset_x', '0',
      '-offset_y', '0',
      '-video_size', '1920x1080',
      '-i', 'desktop',
      // Convert the desktop's RGB with the HD (BT.709) matrix and say so in the file. Left to
      // defaults, ffmpeg converts with the SD matrix and tags nothing; players then guess HD,
      // and the dark UI comes out washed-out and dull ("muted") compared to the real screen.
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-color_range', 'tv',
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '1',
      '-pix_fmt', 'yuv420p',
      capturePath,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  )

  // The capture's own clock starts at its first frame, not at spawn — gdigrab can take a few
  // hundred milliseconds to attach. ffmpeg's first progress line ("frame=   14 ... time=...")
  // says how far in it already is, which pins time zero to within a frame.
  let captureStartedAt = null
  ffmpeg.stderr.setEncoding('utf-8')
  ffmpeg.stderr.on('data', (chunk) => {
    if (captureStartedAt !== null) return
    const match = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(chunk)
    if (!match) return
    const elapsedMs = ((Number(match[1]) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000
    captureStartedAt = Date.now() - elapsedMs
  })
  let spawnError = null
  ffmpeg.on('error', (error) => {
    spawnError = error
  })

  await browser.waitUntil(() => captureStartedAt !== null || spawnError !== null, {
    timeout: 15000,
    timeoutMsg: 'ffmpeg never reported its first frame',
  })
  if (spawnError) throw new Error(`ffmpeg failed to start (is it on PATH?): ${spawnError.message}`)
  // A beat of stillness before anything moves, so the video doesn't open mid-motion.
  await browser.pause(1000)

  const marks = []

  async function say(id) {
    const beat = timings[id]
    if (!beat) throw new Error(`No narration timing for "${id}" — is it in ${topic}/script.json?`)
    marks.push({ id, startMs: Date.now() - captureStartedAt })
    await browser.pause(Math.round(lineMs(beat)))
  }

  // For a line that should run *while* something happens on screen (typing a title as the
  // narrator describes it): marks the start, returns immediately, and `waitFor` holds only for
  // whatever is left of the line once the action is done.
  function sayDuring(id) {
    const beat = timings[id]
    if (!beat) throw new Error(`No narration timing for "${id}" — is it in ${topic}/script.json?`)
    const startedAt = Date.now()
    marks.push({ id, startMs: startedAt - captureStartedAt })
    return {
      async waitFor() {
        const remaining = startedAt + lineMs(beat) - Date.now()
        if (remaining > 0) await browser.pause(Math.round(remaining))
      },
    }
  }

  async function stop() {
    await browser.pause(1000)
    ffmpeg.stdin.write('q')
    ffmpeg.stdin.end()
    await new Promise((resolve) => ffmpeg.once('close', resolve))
    stopCursorHelper()
    fs.writeFileSync(
      path.join(outDir, 'marks.json'),
      JSON.stringify({ captureStartedAt, spawnedAt, marks }, null, 2),
    )
    console.log(`Recorded ${capturePath} (${marks.length} narration marks)`)
  }

  return { say, sayDuring, stop }
}

/**
 * The shape every topic's record.js shares: seed, record, always stop the capture even when a
 * step fails (an unfinished mp4 is unreadable), and fail loudly so the orchestrator stops.
 */
export function recordTopic(title, body) {
  describe(`${title} (recording, not a test)`, () => {
    it('drives the app while ffmpeg records', async () => {
      const topic = topicFromEnv()
      const context = await body.setup?.()
      const session = await startRecording(topic)
      try {
        await body.run(session, context)
      } finally {
        await session.stop()
      }
    })
  })
}
