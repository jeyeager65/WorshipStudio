import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openUpdateWhatsNew } from '../openHelpTopic'

const { getAdapter, openUrl } = vi.hoisted(() => ({ getAdapter: vi.fn(), openUrl: vi.fn() }))
vi.mock('@/adapters', () => ({ getAdapter }))
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl }))

describe('openUpdateWhatsNew', () => {
  const openBundled = vi.fn()

  beforeEach(() => {
    openUrl.mockReset().mockResolvedValue(undefined)
    openBundled.mockReset().mockResolvedValue(undefined)
    getAdapter.mockReturnValue({ kind: 'tauri', help: { open: openBundled } })
  })

  it('opens the online page on the desktop, since the bundled one predates the update', async () => {
    await openUpdateWhatsNew()
    expect(openUrl).toHaveBeenCalledWith(
      'https://jeyeager65.github.io/WorshipStudio/whats-new.html',
    )
    expect(openBundled).not.toHaveBeenCalled()
  })

  it('falls back to the bundled page when the browser cannot be opened', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    openUrl.mockRejectedValue(new Error('no browser'))
    await openUpdateWhatsNew()
    expect(openBundled).toHaveBeenCalledWith('whats-new')
  })

  it('opens the page beside the app in the browser build', async () => {
    getAdapter.mockReturnValue({ kind: 'web' })
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    await openUpdateWhatsNew()
    expect(open).toHaveBeenCalledWith('../whats-new.html', '_blank', 'noopener')
    expect(openUrl).not.toHaveBeenCalled()
  })
})
