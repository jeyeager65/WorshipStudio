import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { useLiveTransport } from '../useLiveTransport'
import { withBlanks, type FlatSlide } from '@/utils/flattenService'
import { useSettingsStore } from '@/stores/settings'
import { useThemesStore } from '@/stores/themes'
import type { LiveSlideContent } from '@/adapters/types'
import type { SlideScene } from '@/models/library'

const { getAdapter } = vi.hoisted(() => ({ getAdapter: vi.fn() }))
vi.mock('@/adapters', () => ({ getAdapter }))

/**
 * Next and Previous around the two ways of having nothing on screen: the blank stops between items
 * (LibrarySettings.blankBetweenItems) and Blank Screen.
 */

const scene = (color: string) =>
  ({ background: { color, fit: 'cover' }, elements: [{ id: 'words' }] }) as unknown as SlideScene

const slide = (itemIndex: number, part: number, extra: Partial<FlatSlide> = {}): FlatSlide => ({
  key: `i${itemIndex}:${part}`,
  itemIndex,
  itemId: `i${itemIndex}`,
  itemLabel: `Item ${itemIndex}`,
  subLabel: `Part ${part}`,
  text: 'words',
  ...extra,
})

const twoItems = [
  slide(0, 0, { scene: scene('#111111') }),
  slide(0, 1, { scene: scene('#111111') }),
  slide(1, 0, { scene: scene('#222222') }),
  slide(1, 1, { scene: scene('#222222') }),
]

const setLiveContent = vi.fn()

// Each one listens for keys on the window, so one left mounted would answer the next test's too.
enableAutoUnmount(afterEach)

function mountTransport(slides: FlatSlide[], items: unknown[] = [{}, {}, {}]) {
  const flatSlides = ref(slides)
  const selectedItemIndex = ref(0)
  let api: ReturnType<typeof useLiveTransport> | undefined
  const wrapper = mount(
    defineComponent({
      setup() {
        api = useLiveTransport({
          service: ref({ id: 's', items }),
          selectedItemIndex,
          flatSlides: computed(() => flatSlides.value),
          mediaById: computed(() => new Map()),
          mediaUrlById: new Map([['clip', 'clip.mp4']]),
          slidesById: computed(() => new Map()),
          themesStore: useThemesStore(),
          settingsStore: useSettingsStore(),
          isPresenting: ref(true),
          readiness: computed(() => ({ blockers: [], warnings: [] })),
          readinessDialogOpen: ref(false),
          externalAppProfilesById: computed(() => new Map()),
          tryForwardKeydown: () => false,
          retryExternalApp: async () => {},
          closeExternalApp: async () => {},
          sendManualCommand: async () => {},
        } as unknown as Parameters<typeof useLiveTransport>[0])
        return () => h('div')
      },
    }),
  )
  return { api: api!, flatSlides, selectedItemIndex, wrapper }
}

const current = (api: ReturnType<typeof useLiveTransport>) =>
  api.previewSlots.value[1]!.content as LiveSlideContent | undefined

describe('useLiveTransport blanks', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    setLiveContent.mockReset().mockResolvedValue(undefined)
    getAdapter.mockReturnValue({
      kind: 'mock',
      live: {
        setLiveContent,
        stopPresenting: vi.fn().mockResolvedValue(undefined),
        getPresentationSize: vi.fn().mockResolvedValue(undefined),
        sendVideoCommand: vi.fn().mockResolvedValue(undefined),
        onVideoStatus: vi.fn().mockResolvedValue(() => {}),
      },
    })
  })

  describe('between items', () => {
    const slides = withBlanks(twoItems)

    it('stops on a blank, showing the finished item’s background without its words', async () => {
      const { api, selectedItemIndex } = mountTransport(slides)
      api.goLive(2)
      expect(api.nextDestination.value).toEqual({ label: 'Blank', newItem: false })

      await api.next()
      await nextTick()
      expect(current(api)).toMatchObject({
        backgroundOnly: true,
        text: '',
        scene: scene('#111111'),
      })
      expect(setLiveContent).toHaveBeenLastCalledWith(current(api))
      expect(api.currentSlideLabel.value).toBe('Blank after Item 0')
      expect(selectedItemIndex.value).toBe(0)
      expect(api.nextDestination.value).toEqual({ label: 'Item 1', newItem: true })
      expect(api.previousDestination.value).toEqual({ label: 'Part 1', newItem: false })

      await api.next()
      expect(current(api)).toMatchObject({ backgroundOnly: false, itemLabel: 'Item 1' })
      await api.previous()
      expect(api.liveSlide.value?.blank).toBe('after')
    })

    it('opens the service on a blank, with the first item’s background', async () => {
      const { api, selectedItemIndex } = mountTransport(slides)
      api.goLive(0)
      expect(current(api)).toMatchObject({
        backgroundOnly: true,
        text: '',
        scene: scene('#111111'),
      })
      expect(api.currentSlideLabel.value).toBe('Blank before Item 0')
      expect(selectedItemIndex.value).toBe(0)
      expect(api.previousDisabled.value).toBe(true)
      expect(api.nextDestination.value).toEqual({ label: 'Item 0', newItem: true })

      await api.next()
      expect(api.liveSlide.value?.key).toBe('i0:0')
      expect(api.previousDestination.value).toEqual({ label: 'Blank', newItem: false })
    })

    it('stays on the opening blank when the first item changes, or shows nothing without it', () => {
      const { api, flatSlides } = mountTransport(slides)
      api.goLive(0)
      flatSlides.value = withBlanks([slide(0, 0, { key: 'new:0', itemId: 'new' }), slide(1, 0)])
      expect(api.liveSlide.value?.blank).toBe('before')
      flatSlides.value = twoItems
      expect(api.liveSlide.value).toBeUndefined()
      expect(api.nextDestination.value).toEqual({ label: 'Item 0', newItem: true })
    })

    it('ends the service on a blank, and goes back from it to the last slide', async () => {
      const { api } = mountTransport(slides)
      api.goLive(slides.length - 2)
      expect(api.liveSlide.value?.key).toBe('i1:1')
      expect(api.nextDestination.value).toEqual({ label: 'Blank', newItem: false })

      await api.next()
      expect(current(api)).toMatchObject({
        backgroundOnly: true,
        text: '',
        scene: scene('#222222'),
      })
      expect(api.nextDisabled.value).toBe(true)

      await api.previous()
      expect(api.liveSlide.value?.key).toBe('i1:1')
    })

    it('brings the next item up with its words after Background Only', async () => {
      const { api } = mountTransport(slides)
      api.goLive(2)
      api.toggleBackgroundOnly()
      await api.next()
      // Nothing to hide on a blank, so pressing it here must not hide what comes next either.
      api.toggleBackgroundOnly()
      await api.next()
      expect(current(api)?.backgroundOnly).toBe(false)
    })

    it('finds a background to show after a video, which has none', async () => {
      const { api } = mountTransport(
        withBlanks([
          slide(0, 0, { scene: scene('#111111') }),
          slide(1, 0, { mediaId: 'clip', mediaKind: 'video', mediaFit: 'contain' }),
          slide(2, 0, { scene: scene('#222222') }),
        ]),
      )
      api.goLive(3)
      expect(current(api)?.media).toBeDefined()
      await api.next()
      expect(current(api)).toMatchObject({ backgroundOnly: true, scene: scene('#111111') })
      expect(current(api)?.media).toBeUndefined()
    })

    it('keeps its place when the blank it is on goes away', async () => {
      const { api, flatSlides } = mountTransport(slides)
      api.goLive(3)
      flatSlides.value = twoItems
      expect(api.liveSlide.value?.key).toBe('i0:1')
      expect(api.nextDestination.value).toEqual({ label: 'Item 1', newItem: true })
    })

    it('never auto-advances onto a blank, or off one', async () => {
      vi.useFakeTimers()
      try {
        const { api } = mountTransport(slides, [
          { autoAdvance: { intervalSeconds: 1, loop: false } },
          {},
        ])
        api.goLive(0)
        await vi.advanceTimersByTimeAsync(5000)
        expect(api.liveSlide.value?.blank).toBe('before')
        await api.next()
        await nextTick()
        await vi.advanceTimersByTimeAsync(5000)
        expect(api.liveSlide.value?.key).toBe('i0:1')
        await api.next()
        await vi.advanceTimersByTimeAsync(5000)
        expect(api.liveSlide.value?.blank).toBe('after')
      } finally {
        vi.useRealTimers()
      }
    })
  })

  describe('from Blank Screen', () => {
    it('carries on from the hidden slide in either direction', async () => {
      const { api } = mountTransport(twoItems)
      api.goLive(1)
      api.toggleBlankScreen()
      expect(api.nextDisabled.value).toBe(false)
      expect(api.nextDestination.value).toEqual({ label: 'Item 1', newItem: true })
      await api.next()
      expect(api.isBlankScreen.value).toBe(false)
      expect(api.liveSlide.value?.key).toBe('i1:0')

      api.toggleBlankScreen()
      await api.previous()
      expect(api.liveSlide.value?.key).toBe('i0:1')
    })

    it('passes over a blank between items, since the screen has already been blank', async () => {
      const { api } = mountTransport(withBlanks(twoItems))
      api.goLive(2)
      api.toggleBlankScreen()
      await api.next()
      expect(api.liveSlide.value?.key).toBe('i1:0')
    })

    it('still restores the same slide when pressed again', async () => {
      const { api } = mountTransport(twoItems)
      api.goLive(3)
      api.toggleBlankScreen()
      expect(api.nextDisabled.value).toBe(true)
      api.toggleBlankScreen()
      await flushPromises()
      expect(api.liveSlide.value?.key).toBe('i1:1')
    })
  })
})

describe('Enter, to show the selected item', () => {
  let mounted: ReturnType<typeof mountTransport>
  const press = (key: string, target: EventTarget = document.body, init = {}) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    )
  const liveKey = () => mounted.api.liveSlide.value?.key

  beforeEach(async () => {
    setActivePinia(createPinia())
    setLiveContent.mockReset().mockResolvedValue(undefined)
    getAdapter.mockReturnValue({
      kind: 'mock',
      live: {
        setLiveContent,
        stopPresenting: vi.fn().mockResolvedValue(undefined),
        getPresentationSize: vi.fn().mockResolvedValue(undefined),
        sendVideoCommand: vi.fn().mockResolvedValue(undefined),
        onVideoStatus: vi.fn().mockResolvedValue(() => {}),
      },
    })
    // The third item is bulletin-only: no slides.
    mounted = mountTransport(withBlanks(twoItems))
    await flushPromises()
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('goes to the first slide of the item picked with the arrows, which only select', () => {
    mounted.api.goLive(2)
    press('ArrowDown')
    expect(liveKey()).toBe('i0:1')
    press('Enter')
    expect(liveKey()).toBe('i1:0')
  })

  it('leaves right moving on from what is on screen', () => {
    mounted.api.goLive(1)
    press('ArrowDown')
    press('ArrowRight')
    expect(liveKey()).toBe('i0:1')
  })

  it('does not restart the item on screen, but starts it from the opening blank', () => {
    mounted.api.goLive(0)
    press('Enter')
    expect(liveKey()).toBe('i0:0')
    mounted.api.goLive(2)
    press('Enter')
    expect(liveKey()).toBe('i0:1')
  })

  it('brings back the slide Blank Screen is hiding', () => {
    mounted.api.goLive(2)
    mounted.api.toggleBlankScreen()
    press('Enter')
    expect(mounted.api.isBlankScreen.value).toBe(false)
    expect(liveKey()).toBe('i0:1')
  })

  it('does nothing for an item with no slides', () => {
    mounted.api.goLive(2)
    mounted.selectedItemIndex.value = 2
    press('Enter')
    expect(liveKey()).toBe('i0:1')
  })

  it('leaves Enter to a focused control, an open dialog, and shortcuts using it', () => {
    document.body.innerHTML =
      '<button></button><input><div class="v-overlay"><p></p></div><a href="#"></a>'
    mounted.api.goLive(2)
    mounted.selectedItemIndex.value = 1
    for (const selector of ['button', 'input', 'p', 'a']) {
      press('Enter', document.querySelector(selector)!)
    }
    press('Enter', document.body, { ctrlKey: true })
    press('Enter', document.body, { repeat: true })
    expect(liveKey()).toBe('i0:1')
  })

  it('takes focus off a clicked button once the arrows are used', () => {
    document.body.innerHTML = '<button></button>'
    const button = document.querySelector('button')!
    button.focus()
    press('ArrowDown', button)
    expect(document.activeElement).toBe(document.body)
  })
})

describe('withBlanks', () => {
  const keys = (slides: FlatSlide[]) => withBlanks(slides).map((s) => s.key)

  it('puts one at the start and after each item, not within them', () => {
    expect(keys(twoItems)).toEqual([
      'opening-blank',
      'i0:0',
      'i0:1',
      'i0:blank',
      'i1:0',
      'i1:1',
      'i1:blank',
    ])
    expect(keys([])).toEqual([])
  })

  it('puts a single blank across bulletin-only items, which have no slides', () => {
    expect(keys([slide(0, 0), slide(3, 0)])).toEqual([
      'opening-blank',
      'i0:0',
      'i0:blank',
      'i3:0',
      'i3:blank',
    ])
  })

  it('leaves an external app hand-off alone on both sides', () => {
    const app = slide(1, 0, { externalApp: { profileId: 'ppt' } })
    expect(keys([slide(0, 0), app, slide(2, 0)])).toEqual([
      'opening-blank',
      'i0:0',
      'i1:0',
      'i2:0',
      'i2:blank',
    ])
    expect(keys([app, slide(2, 0)])).toEqual(['i1:0', 'i2:0', 'i2:blank'])
  })
})
