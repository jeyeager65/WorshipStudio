import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { convertFileSrc } from '@tauri-apps/api/core'
import { getAdapter } from '@/adapters'
import type { LivePresentationTheme, LiveSlideContent } from '@/adapters/types'
import type { SongCollectionDefinition } from '@/models/settings'
import type { Song, SongBlock } from '@/models/song'
import { useMediaStore } from '@/stores/media'
import { useSettingsStore } from '@/stores/settings'
import { useThemesStore } from '@/stores/themes'
import { formatSongFooter } from '@/utils/flattenService'
import { logger } from '@/utils/logger'
import { cssFontFamily, resolvePresentationFontFamily } from '@/utils/presentationFonts'
import { presentationTextEffect } from '@/utils/presentationTextEffect'
import { resolvePresentationTheme } from '@/utils/presentationTheme'
import { linesHoldingBackSize, type LyricBox } from '@/utils/songLineFit'

// Same stand-in as the service previews, for a computer with no audience display.
const DEFAULT_SLIDE_SIZE = { width: 1920, height: 1080 }

// Text this fraction of the slide's height or less is hard to read from the back of a room.
const SMALL_TEXT_HEIGHT_FRACTION = 0.06

/**
 * What a song's blocks look like on screen, for the song editor: the same slide content a service
 * would send to the audience display, in the default song theme. A service can still give the song
 * a theme of its own.
 */
export function useSongSlidePreview(
  song: Ref<Song | undefined>,
  collections: Ref<SongCollectionDefinition[]>,
) {
  const themesStore = useThemesStore()
  const settingsStore = useSettingsStore()
  const mediaStore = useMediaStore()

  const ready = ref(false)
  const slideSize = ref(DEFAULT_SLIDE_SIZE)
  const backgroundUrl = ref<string>()
  // Bumped when a font finishes loading. Until then the canvas measures a fallback.
  const fontVersion = ref(0)

  const theme = computed(() => resolvePresentationTheme(undefined, 'songs', themesStore.themes))
  const fontFamily = computed(() =>
    cssFontFamily(resolvePresentationFontFamily(theme.value?.font ?? '')),
  )
  const backgroundItem = computed(() =>
    mediaStore.items.find((item) => item.id === theme.value?.backgroundId),
  )

  const presentationTheme = computed<LivePresentationTheme | undefined>(() => {
    if (!theme.value) return undefined
    const branding = settingsStore.librarySettings?.branding
    let backgroundColor = theme.value.backgroundColor ?? '#000000'
    if (theme.value.backgroundId === 'brand-primary')
      backgroundColor = branding?.primaryColor ?? '#3B5BDB'
    else if (theme.value.backgroundId === 'brand-secondary')
      backgroundColor = branding?.secondaryColor ?? '#8A5BD6'
    return {
      fontFamily: fontFamily.value,
      textColor: theme.value.textColor,
      textEffect: presentationTextEffect(theme.value),
      backgroundColor,
      backgroundMedia:
        backgroundItem.value && backgroundUrl.value
          ? {
              url: backgroundUrl.value,
              mediaId: backgroundItem.value.id,
              kind: backgroundItem.value.kind === 'video' ? 'video' : 'image',
              fit: 'cover',
            }
          : undefined,
    }
  })

  const footerText = computed(() =>
    song.value ? formatSongFooter(song.value, collections.value) : '',
  )
  const fontSizes = computed(() => settingsStore.librarySettings?.fontSizesPx)

  function contentFor(block: SongBlock): LiveSlideContent {
    return {
      itemLabel: song.value?.title ?? '',
      subLabel: block.label,
      text: block.text,
      presentationTheme: presentationTheme.value,
      fontRange: {
        minPx: fontSizes.value?.song.min ?? 16,
        maxPx: fontSizes.value?.song.max ?? 120,
      },
      lineWrap: true,
      footerText: footerText.value,
      headerFontSizePx: fontSizes.value?.slide.header,
      footerFontSizePx: fontSizes.value?.slide.footer,
    }
  }

  // Close to the space SlideContentRenderer leaves between the title and the footer. It measures
  // the real labels; this only decides whether to suggest splitting a line, so near is enough.
  const lyricBox = computed<LyricBox>(() => {
    const { width, height } = slideSize.value
    const breathing = height * 0.04
    const label = (configuredPx = 48) =>
      Math.min(height * 0.08, width * 0.05, configuredPx) * 1.3 + Math.min(height * 0.04, 40)
    const reserved =
      breathing * 2 +
      label(fontSizes.value?.slide.header) +
      (footerText.value ? label(fontSizes.value?.slide.footer) : 0)
    return {
      widthPx: width * 0.9,
      heightPx: height - reserved,
      maxPx: fontSizes.value?.song.max ?? 120,
      smallPx: height * SMALL_TEXT_HEIGHT_FRACTION,
    }
  })

  let context: CanvasRenderingContext2D | null | undefined
  // Width grows in step with font size, so each piece of text is measured once and scaled.
  const measureText = computed(() => {
    void fontVersion.value
    const font = `600 100px ${fontFamily.value}`
    const widths = new Map<string, number>()
    return (text: string, sizePx: number) => {
      let width = widths.get(text)
      if (width === undefined) {
        if (context === undefined) context = document.createElement('canvas').getContext('2d')
        if (!context) return 0
        context.font = font
        width = context.measureText(text).width
        widths.set(text, width)
      }
      return (width * sizePx) / 100
    }
  })

  /** Block id → its lines that are too long to break, for blocks whose text comes out small. */
  const longLines = computed(() => {
    const result = new Map<string, string[]>()
    if (!ready.value) return result
    for (const block of song.value?.blocks ?? []) {
      const lines = linesHoldingBackSize(block.text, lyricBox.value, measureText.value)
      if (lines.length) result.set(block.id, lines)
    }
    return result
  })

  watch(
    () => backgroundItem.value?.id,
    async (id) => {
      backgroundUrl.value = undefined
      if (!id) return
      try {
        const { media } = getAdapter()
        const url = media.getFilePath
          ? convertFileSrc(await media.getFilePath(id))
          : await media.getPreviewUrl(id)
        if (backgroundItem.value?.id === id) backgroundUrl.value = url
      } catch (error) {
        // The preview still shows the words, which are what it's for.
        logger.warn('songs', 'Could not load the song theme background for the preview', error)
      }
    },
    { immediate: true },
  )

  const onFontLoaded = () => fontVersion.value++
  watch(
    fontFamily,
    (family) => {
      document.fonts?.load?.(`600 100px ${family}`).then(onFontLoaded, () => {})
    },
    { immediate: true },
  )

  onMounted(async () => {
    document.fonts?.addEventListener('loadingdone', onFontLoaded)
    // Each store keeps its own load error, and lyrics can be edited without a preview.
    await Promise.allSettled([themesStore.load(), settingsStore.load(), mediaStore.load()])
    try {
      slideSize.value = (await getAdapter().live.getPresentationSize?.()) ?? DEFAULT_SLIDE_SIZE
    } catch (error) {
      logger.warn('songs', 'Could not measure the audience display for the preview', error)
    }
    ready.value = true
  })
  onUnmounted(() => document.fonts?.removeEventListener('loadingdone', onFontLoaded))

  return { ready, slideSize, contentFor, longLines }
}
