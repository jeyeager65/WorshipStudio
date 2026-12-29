import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { useLiveTransport } from '../useLiveTransport'
import { withBlanks, type FlatSlide } from '@/utils/flattenService'
import { useSettingsStore } from '@/stores/settings'
import { useThemesStore } from '@/stores/themes'

const { getAdapter } = vi.hoisted(() => ({ getAdapter: vi.fn() }))
vi.mock('@/adapters', () => ({ getAdapter }))
// Each one listens for keys on the window, so one left mounted would answer the next test's too.
enableAutoUnmount(afterEach)

const slide = (itemIndex: number, key: string, extra: Partial<FlatSlide> = {}): FlatSlide => ({
  key: `i${itemIndex}:${key}`,
  itemIndex,
  itemId: `i${itemIndex}`,
  itemLabel: `Item ${itemIndex}`,
  subLabel: key,
  text: 'words',
  ...extra,
})

/** A song, then a sermon: main passage (two pages), a point, another passage. Then a song. */
const slides = withBlanks([
  slide(0, 'verse'),
  slide(1, 'main:0', { passageId: 'main' }),
  slide(1, 'main:1', { passageId: 'main' }),
  slide(1, 'outline:point'),
  slide(1, 'john:0', { passageId: 'john' }),
  slide(2, 'verse'),
])
const MAIN = 'passage:main'
const POINT = 'outline:point'
const JOHN = 'passage:john'

describe('moving around in a sermon', () => {
  let api: ReturnType<typeof useLiveTransport>
  const flatSlides = ref<FlatSlide[]>([])
  const selectedItemIndex = ref(0)

  const press = (key: string, shiftKey = false) =>
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }),
    )
  const live = () => api.liveSlide.value?.key
  const show = (key: string) => api.goLive(flatSlides.value.findIndex((s) => s.key === key))

  beforeEach(async () => {
    setActivePinia(createPinia())
    getAdapter.mockReturnValue({
      kind: 'mock',
      live: {
        setLiveContent: vi.fn().mockResolvedValue(undefined),
        stopPresenting: vi.fn().mockResolvedValue(undefined),
        getPresentationSize: vi.fn().mockResolvedValue(undefined),
        sendVideoCommand: vi.fn().mockResolvedValue(undefined),
        onVideoStatus: vi.fn().mockResolvedValue(() => {}),
      },
    })
    flatSlides.value = slides
    selectedItemIndex.value = 0
    mount(
      defineComponent({
        setup() {
          api = useLiveTransport({
            service: ref({ id: 's', items: [{}, {}, {}] }),
            selectedItemIndex,
            flatSlides: computed(() => flatSlides.value),
            mediaById: computed(() => new Map()),
            mediaUrlById: new Map(),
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
    await flushPromises()
  })

  it('picks from what is on screen without changing it, then Enter shows the pick', () => {
    show('i1:main:1')
    press('ArrowDown', true)
    expect(api.pickedSermonEntry.value).toBe(POINT)
    press('ArrowDown', true)
    expect(api.pickedSermonEntry.value).toBe(JOHN)
    expect(live()).toBe('i1:main:1')

    press('Enter')
    expect(live()).toBe('i1:john:0')
    expect(api.pickedSermonEntry.value).toBeUndefined()
  })

  it('goes back to the first page of an earlier passage, and Next carries on from there', () => {
    show('i1:john:0')
    press('ArrowUp', true)
    press('ArrowUp', true)
    press('Enter')
    expect(live()).toBe('i1:main:0')
    press('ArrowRight')
    expect(live()).toBe('i1:main:1')
  })

  it('stops at both ends and never leaves the sermon', () => {
    show('i1:john:0')
    press('ArrowDown', true)
    expect(api.pickedSermonEntry.value).toBeUndefined()
    for (let i = 0; i < 5; i++) press('ArrowUp', true)
    expect(api.pickedSermonEntry.value).toBe(MAIN)
    expect(selectedItemIndex.value).toBe(1)
  })

  it('starts at the main passage before the sermon, and at the last one just after it', () => {
    show('i0:verse')
    selectedItemIndex.value = 1
    press('ArrowUp', true)
    expect(api.pickedSermonEntry.value).toBe(MAIN)

    show('i1:john:0')
    press('ArrowRight')
    expect(api.liveSlide.value?.blank).toBe('after')
    press('ArrowUp', true)
    expect(api.pickedSermonEntry.value).toBe(JOHN)
    press('Enter')
    expect(live()).toBe('i1:john:0')
  })

  it('leaves the passage on screen where it is when that is the one picked', () => {
    show('i1:main:1')
    press('ArrowDown', true)
    press('ArrowUp', true)
    expect(api.pickedIsCurrent.value).toBe(true)
    press('Enter')
    expect(live()).toBe('i1:main:1')

    api.toggleBlankScreen()
    press('ArrowDown', true)
    press('ArrowUp', true)
    press('Enter')
    expect(api.isBlankScreen.value).toBe(false)
    expect(live()).toBe('i1:main:1')
  })

  it('shows the pick from Blank Screen', () => {
    show('i1:main:1')
    api.toggleBlankScreen()
    press('ArrowDown', true)
    press('Enter')
    expect(api.isBlankScreen.value).toBe(false)
    expect(live()).toBe('i1:outline:point')
  })

  it('drops the pick when Next is pressed, another item is selected, or it is deleted', () => {
    show('i1:main:0')
    press('ArrowDown', true)
    press('ArrowRight')
    expect(api.pickedSermonEntry.value).toBeUndefined()

    press('ArrowDown', true)
    press('ArrowDown')
    press('ArrowUp')
    expect(selectedItemIndex.value).toBe(1)
    expect(api.pickedSermonEntry.value).toBeUndefined()

    press('ArrowDown', true)
    flatSlides.value = slides.filter((s) => s.key !== 'i1:outline:point')
    expect(api.pickedSermonEntry.value).toBeUndefined()
    press('Enter')
    expect(live()).toBe('i1:main:1')
  })

  it('does nothing in a song', () => {
    show('i0:verse')
    press('ArrowDown', true)
    expect(api.pickedSermonEntry.value).toBeUndefined()
    expect(selectedItemIndex.value).toBe(0)
  })
})
