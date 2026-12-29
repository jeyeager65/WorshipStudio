import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { useLiveTransport } from '../useLiveTransport'
import { withBlanksBetweenItems, type FlatSlide } from '@/utils/flattenService'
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
    const slides = withBlanksBetweenItems(twoItems)

    it('stops on a blank, showing the finished item’s background without its words', async () => {
      const { api, selectedItemIndex } = mountTransport(slides)
      api.goLive(1)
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
      expect(api.liveSlide.value?.blank).toBe(true)
    })

    it('brings the next item up with its words after Background Only', async () => {
      const { api } = mountTransport(slides)
      api.goLive(1)
      api.toggleBackgroundOnly()
      await api.next()
      // Nothing to hide on a blank, so pressing it here must not hide what comes next either.
      api.toggleBackgroundOnly()
      await api.next()
      expect(current(api)?.backgroundOnly).toBe(false)
    })

    it('finds a background to show after a video, which has none', async () => {
      const { api } = mountTransport(
        withBlanksBetweenItems([
          slide(0, 0, { scene: scene('#111111') }),
          slide(1, 0, { mediaId: 'clip', mediaKind: 'video', mediaFit: 'contain' }),
          slide(2, 0, { scene: scene('#222222') }),
        ]),
      )
      api.goLive(2)
      expect(current(api)?.media).toBeDefined()
      await api.next()
      expect(current(api)).toMatchObject({ backgroundOnly: true, scene: scene('#111111') })
      expect(current(api)?.media).toBeUndefined()
    })

    it('keeps its place when the blank it is on goes away', async () => {
      const { api, flatSlides } = mountTransport(slides)
      api.goLive(2)
      flatSlides.value = twoItems
      expect(api.liveSlide.value?.key).toBe('i0:1')
      expect(api.nextDestination.value).toEqual({ label: 'Item 1', newItem: true })
    })

    it('never auto-advances onto a blank, or off one', async () => {
      vi.useFakeTimers()
      try {
        const { api, wrapper } = mountTransport(slides, [
          { autoAdvance: { intervalSeconds: 1, loop: false } },
          {},
        ])
        api.goLive(0)
        await nextTick()
        await vi.advanceTimersByTimeAsync(5000)
        expect(api.liveSlide.value?.key).toBe('i0:1')
        await api.next()
        await vi.advanceTimersByTimeAsync(5000)
        expect(api.liveSlide.value?.blank).toBe(true)
        wrapper.unmount()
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
      const { api } = mountTransport(withBlanksBetweenItems(twoItems))
      api.goLive(1)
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

describe('withBlanksBetweenItems', () => {
  const keys = (slides: FlatSlide[]) => withBlanksBetweenItems(slides).map((s) => s.key)

  it('puts one between items only, not within them or at either end', () => {
    expect(keys(twoItems)).toEqual(['i0:0', 'i0:1', 'i0:blank', 'i1:0', 'i1:1'])
    expect(keys([])).toEqual([])
  })

  it('puts a single blank across bulletin-only items, which have no slides', () => {
    expect(keys([slide(0, 0), slide(3, 0)])).toEqual(['i0:0', 'i0:blank', 'i3:0'])
  })

  it('leaves an external app hand-off alone on both sides', () => {
    const app = slide(1, 0, { externalApp: { profileId: 'ppt' } })
    expect(keys([slide(0, 0), app, slide(2, 0)])).toEqual(['i0:0', 'i1:0', 'i2:0'])
  })
})
