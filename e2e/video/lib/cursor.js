import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

// Moves the *real* Windows cursor, which is what ffmpeg's gdigrab draws into the recording.
//
// WebDriver's pointer actions drive a virtual pointer inside the webview: hover styles and
// clicks happen, but the OS cursor never moves. The first full overview recording showed
// exactly that — pages changing by themselves under a cursor parked in one spot. So each
// click/hover first glides the OS cursor onto its target here, then lets WebDriver do the click.
//
// One long-lived PowerShell process does the animating: starting PowerShell and compiling the
// Win32 bindings takes about a second, far too slow to pay per move. Node writes
// "x y durationMs" lines to it (or "down" / "up", for a drag) and waits for "ok".

const SCRIPT = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public struct WsCursorPoint { public int X; public int Y; }
public class WsCursor {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out WsCursorPoint p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
}
"@
[WsCursor]::SetProcessDPIAware() | Out-Null
[Console]::Out.WriteLine("ready")
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ($line -eq 'down' -or $line -eq 'up') {
    $flag = if ($line -eq 'down') { 2 } else { 4 }
    [WsCursor]::mouse_event($flag, 0, 0, 0, [UIntPtr]::Zero)
    [Console]::Out.WriteLine("ok")
    continue
  }
  $parts = $line.Split(' ')
  $tx = [int]$parts[0]; $ty = [int]$parts[1]; $ms = [int]$parts[2]
  $p = New-Object WsCursorPoint
  [WsCursor]::GetCursorPos([ref]$p) | Out-Null
  $sx = $p.X; $sy = $p.Y
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($sw.ElapsedMilliseconds -lt $ms) {
    $t = $sw.ElapsedMilliseconds / $ms
    # ease-in-out, so the move starts and lands gently like a hand would
    $e = if ($t -lt 0.5) { 2 * $t * $t } else { 1 - [Math]::Pow(-2 * $t + 2, 2) / 2 }
    [WsCursor]::SetCursorPos([int]($sx + ($tx - $sx) * $e), [int]($sy + ($ty - $sy) * $e)) | Out-Null
    Start-Sleep -Milliseconds 8
  }
  [WsCursor]::SetCursorPos($tx, $ty) | Out-Null
  [Console]::Out.WriteLine("ok")
}
`

let helper = null

function startHelper() {
  const scriptPath = path.join(os.tmpdir(), 'worship-studio-video-cursor.ps1')
  fs.writeFileSync(scriptPath, SCRIPT)
  const child = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], {
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  child.stdout.setEncoding('utf-8')
  const waiting = []
  let buffer = ''
  child.stdout.on('data', (chunk) => {
    buffer += chunk
    let newline
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (line) waiting.shift()?.(line)
    }
  })
  const ready = new Promise((resolve) => waiting.push(resolve))
  return { child, waiting, ready }
}

function nextLine(h) {
  return new Promise((resolve) => h.waiting.push(resolve))
}

/** Glides the OS cursor to physical screen pixel (x, y) over `durationMs`. */
export async function glideCursorTo(x, y, durationMs) {
  await send(`${Math.round(x)} ${Math.round(y)} ${Math.max(0, Math.round(durationMs))}`)
}

/** Presses or releases the real left mouse button where the cursor is ("down" / "up"). Only for
 *  drags: ordinary clicks go through WebDriver, which can't miss the window. */
export async function mouseButton(direction) {
  await send(direction)
}

async function send(line) {
  if (process.platform !== 'win32') return
  if (!helper) helper = startHelper()
  await helper.ready
  const done = nextLine(helper)
  helper.child.stdin.write(`${line}\n`)
  await done
}

/**
 * Where `el`'s center is on screen, in physical pixels. The main window is pinned with its
 * visible frame at physical (0,0) (recorder.js's pinWindowToTopLeft) and has no OS title bar,
 * so the webview's own viewport origin is the screen origin; devicePixelRatio converts the
 * webview's CSS pixels to physical ones on a scaled display.
 */
export async function screenCenterOf(el) {
  return browser.execute((node) => {
    const r = node.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    return { x: (r.left + r.width / 2) * dpr, y: (r.top + r.height / 2) * dpr }
  }, el)
}

export function stopCursorHelper() {
  helper?.child.stdin.end()
  helper = null
}
