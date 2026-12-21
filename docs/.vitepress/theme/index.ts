import DefaultTheme from 'vitepress/theme'
import { nextTick, onMounted, watch } from 'vue'
import { useRoute } from 'vitepress'
import mediumZoom from 'medium-zoom'
import './custom.css'

// Inside the desktop app the help site runs in its own window, which has no tabs and no back
// button, so a link out (YouTube, GitHub, the web demo) would strand the reader on that site.
// Hand those to the system browser instead, through the opener permission
// src-tauri/capabilities/help.json grants this window (on a tablet, the system may then open a
// YouTube link in the YouTube app). On the public help site (no Tauri) links behave normally. A URL the
// capability doesn't allow is refused by the opener, and falls back to ordinary navigation.
type TauriInternals = { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> }

function openExternalLinksInBrowser() {
  const tauri = (window as unknown as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__
  if (!tauri) return
  window.addEventListener(
    'click',
    (event) => {
      if (event.defaultPrevented || event.button !== 0) return
      const link = (event.target as Element | null)?.closest?.(
        'a[href]',
      ) as HTMLAnchorElement | null
      if (!link) return
      const url = new URL(link.href, location.href)
      if (!['http:', 'https:'].includes(url.protocol) || url.host === location.host) return
      event.preventDefault()
      event.stopPropagation()
      tauri
        .invoke('plugin:opener|open_url', { url: url.href })
        .catch(() => location.assign(url.href))
    },
    true,
  )
}

// Default theme, plus click-to-zoom on every screenshot in the actual page content (`.main img`
// — deliberately excludes the hero logo, which lives outside `.main`). Re-initialized on every
// client-side route change (VitePress navigates as an SPA, so `onMounted` alone would only ever
// see the very first page's images) — `nextTick` so the new page's <img> elements actually exist
// in the DOM before medium-zoom scans for them.
export default {
  ...DefaultTheme,
  setup() {
    const route = useRoute()
    const zoom = () => mediumZoom('.main img', { background: 'var(--vp-c-bg)' })
    onMounted(zoom)
    onMounted(openExternalLinksInBrowser)
    watch(
      () => route.path,
      () => nextTick(zoom),
    )
  },
}
