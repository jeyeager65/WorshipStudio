import { computed, onMounted, onUnmounted, ref, watch, type ComputedRef, type Ref } from 'vue'
import { getAdapter } from '@/adapters'
import { useSettingsStore } from '@/stores/settings'
import { useThemesStore } from '@/stores/themes'
import { cssFontFamily, resolvePresentationFontFamily } from '@/utils/presentationFonts'
import { presentationTextEffect } from '@/utils/presentationTextEffect'
import { resolvePresentationTheme } from '@/utils/presentationTheme'
import { logger } from '@/utils/logger'
import { operatorSlideLabel, pageReference } from '@/utils/slideLabel'
import { BLANK_KEY_SUFFIX, type FlatSlide } from '@/utils/flattenService'
import { useSermonPick } from './useSermonPick'
import type { Service } from '@/models/service'
import type { MediaItem, SlideLibraryItem } from '@/models/library'
import type { ServiceReadinessResult } from '@/utils/serviceReadiness'
import { pageNumberLabel } from '@/utils/pageNumber'
import type {
  DisplayInfo,
  ExternalAppProfile,
  LivePresentationTheme,
  LiveSlideContent,
  LiveVideoCommand,
  LiveVideoStatus,
  RemoteCommand,
} from '@/adapters/types'

/** What Previous or Next will move to, as the transport bar names it (see describeDestination). */
export interface TransportDestination {
  label: string
  /** Shown before `label` only where the bar has room (its wide tier) — a scripture page's book,
   *  so "Romans 8:31–35" there and "8:31–35" below it. */
  prefix?: string
  /** Moving there leaves the live item for another one. */
  newItem: boolean
}

function errorMessage(e: unknown, fallback: string): string {
  if (typeof e === 'string') return e
  if (e instanceof Error) return e.message
  return fallback
}

interface UseLiveTransportOptions {
  service: Ref<Service | undefined>
  selectedItemIndex: Ref<number>
  flatSlides: ComputedRef<FlatSlide[]>
  mediaById: ComputedRef<Map<string, MediaItem>>
  mediaUrlById: Map<string, string>
  /** slide-ref items only — resolves each ServiceItem.slideId to its library item, so a
   *  slide-ref with no autoAdvance override of its own can fall back to the library item's own
   *  default (see the liveItemAutoAdvance computed below). */
  slidesById: ComputedRef<Map<string, SlideLibraryItem>>
  themesStore: ReturnType<typeof useThemesStore>
  settingsStore: ReturnType<typeof useSettingsStore>
  isPresenting: Ref<boolean>
  readiness: ComputedRef<ServiceReadinessResult>
  readinessDialogOpen: Ref<boolean>
  externalAppProfilesById: ComputedRef<Map<string, ExternalAppProfile>>
  /** Synchronous — see useExternalAppHandoff.ts's own doc comment for why (onKeydown needs the
   *  match result before calling preventDefault(), even though the actual send is async). */
  tryForwardKeydown: (event: KeyboardEvent) => boolean
  /** Remote Control (spec section 4/12): a Full Control device gets the same "Reopen App" /
   *  "Close App" buttons, and the same per-command buttons, the operator's own transport bar
   *  shows while an External App Hand-off item is live — same underlying calls, just triggered
   *  remotely. */
  retryExternalApp: () => Promise<void>
  closeExternalApp: () => Promise<void>
  sendManualCommand: (profileId: string, commandId: string) => Promise<void>
}

/**
 * The live-presentation engine: flattened Next/Prev transport across the whole service (spec
 * section 3), start/stop presenting, blank/background-only overrides, the audience-display
 * picker, and the operator's preview thumbnails. Also owns the keyboard shortcuts and the
 * Remote Control command listener, since both just call the transport functions below.
 *
 * The live position is tracked by the *stable* FlatSlide key rather than a raw array index —
 * reordering or deleting service items while presenting re-derives the working index fresh from
 * the current `flatSlides` on every read, so the live output can never silently drift to a
 * different item's slide the way a stored raw index could after the array shape changes.
 */
export function useLiveTransport(options: UseLiveTransportOptions) {
  const {
    service,
    selectedItemIndex,
    flatSlides,
    mediaById,
    mediaUrlById,
    slidesById,
    themesStore,
    settingsStore,
    isPresenting,
    readiness,
    readinessDialogOpen,
    externalAppProfilesById,
    tryForwardKeydown,
    retryExternalApp,
    closeExternalApp,
    sendManualCommand,
  } = options

  const liveSlideKey = ref<string>()
  const isBlankScreen = ref(false)
  const keyBeforeBlank = ref<string>()
  const backgroundOnly = ref(false)
  /** Where each video was when it last left the audience output, by media id, for this run of
   *  presenting — see the liveVideoMediaId watch. */
  const videoPlaces = new Map<string, { currentTime: number; resumePlaying: boolean }>()

  /** Where the operator is in the service, whether or not Blank Screen is hiding it: -1 = nothing
   *  live yet. Always re-derived from the current `flatSlides` — see the module doc comment above
   *  for why this is a computed rather than a stored index. */
  const positionIndex = computed(() => {
    const key = liveSlideKey.value
    if (key === undefined) return -1
    const index = flatSlides.value.findIndex((s) => s.key === key)
    if (index >= 0 || !key.endsWith(BLANK_KEY_SUFFIX)) return index
    // The blank that was live is gone (the item after it was deleted, say): carry on from the end
    // of the item it followed, rather than losing the place and having Next start over.
    const itemId = key.slice(0, -BLANK_KEY_SUFFIX.length)
    return flatSlides.value.map((s) => s.itemId).lastIndexOf(itemId)
  })
  /** What's on screen: `flatSlides.length` = Blank Screen, otherwise the same as positionIndex. */
  const flatIndex = computed(() =>
    isBlankScreen.value ? flatSlides.value.length : positionIndex.value,
  )

  const liveSlide = computed(() => {
    const index = flatIndex.value
    return index >= 0 && index < flatSlides.value.length ? flatSlides.value[index] : undefined
  })

  const { picked, pickedSermonEntry, pickedIsCurrent, pickSermonEntry, stepSermonPick } =
    useSermonPick({ flatSlides, selectedItemIndex, positionIndex })

  function describeSlide(index: number): string {
    const slide = flatSlides.value[index]
    if (slide) return operatorSlideLabel(slide)
    return flatSlides.value.length === 0 ? 'Service is empty' : 'End of service'
  }
  // Where Next and Previous go, or undefined at the ends. From Blank Screen they carry on from the
  // slide it's hiding, passing over a blank between items — the screen has already been blank, and
  // the press is there to bring something up.
  function stepFrom(direction: 1 | -1): number | undefined {
    let index = positionIndex.value + direction
    while (isBlankScreen.value && flatSlides.value[index]?.blank) index += direction
    return flatSlides.value[index] ? index : undefined
  }
  const nextIndex = computed(() => stepFrom(1))
  const prevIndex = computed(() => stepFrom(-1))
  const previousDisabled = computed(() => prevIndex.value === undefined)
  const nextDisabled = computed(() => nextIndex.value === undefined)
  // Within the live item, only the part that differs ("Verse 3") — the item's own name is
  // already the live label in the middle of the bar, and repeating it is what made these cut off.
  // Crossing into another item names that item instead and says so ("Next item"), since that
  // press leaves the song or passage on screen.
  function describeDestination(index: number | undefined, edge: string) {
    const target = index === undefined ? undefined : flatSlides.value[index]
    if (!target) return { label: edge, newItem: false }
    if (target.blank) return { label: 'Blank', newItem: false }
    const live = flatSlides.value[positionIndex.value]
    // From the opening blank too, though it counts as part of the first item.
    if (target.itemIndex !== live?.itemIndex || live.blank === 'before') {
      return { label: target.itemLabel, newItem: true }
    }
    // A scripture page: its own chapter and verses, the book only where there's room — unless
    // it's a different passage within the same sermon, where "3:16" alone wouldn't say which.
    const reference = pageReference(target)
    if (reference) {
      return target.itemLabel === live.itemLabel
        ? { label: target.verseRange!, prefix: target.verseBook, newItem: false }
        : { label: reference, newItem: false }
    }
    return { label: target.subLabel || target.itemLabel, newItem: false }
  }
  const nextDestination = computed<TransportDestination>(() =>
    describeDestination(nextIndex.value, 'End of service'),
  )
  const previousDestination = computed<TransportDestination>(() =>
    describeDestination(prevIndex.value, 'Beginning of service'),
  )

  function goLive(index: number) {
    isBlankScreen.value = false
    pickSermonEntry(undefined)
    // Moving live makes any return to a video a deliberate one, so it comes back paused — even
    // one Blank Screen or Background Only had taken down mid-play.
    for (const place of videoPlaces.values()) place.resumePlaying = false
    const slide = flatSlides.value[index]
    liveSlideKey.value = slide?.key
    // A blank between items does what Background Only does, so the next item always arrives with
    // its words showing rather than still hidden by a Background Only pressed on the last one.
    if (slide?.blank) backgroundOnly.value = false
    // The order list follows the live position. Every way of moving live lands here — Prev/Next,
    // the left/right arrows, a slide row, the phone remote, the audience window's tap zones — so
    // after any of them the operator is looking at the item now on screen instead of wherever
    // they last clicked.
    //
    // The reverse is deliberately not true: selecting an item never changes what is live, so an
    // operator can still go and work on a later item mid-service (adding a passage to the sermon
    // while a song is up) without disturbing the presentation. Moving live is what re-syncs them.
    //
    // Auto-advance also routes through here, but only ever within the item already live — it
    // stops at the item boundary by design (see the timer below) — so an unattended slide loop
    // can never pull the operator off what they are editing.
    if (slide) selectedItemIndex.value = slide.itemIndex
  }

  // Basic Remote Controls forwarding (spec section 12) is keyboard-only (see onKeydown below,
  // tryForwardKeydown) — not tied to next()/previous() themselves, so clicking Worship Studio's
  // own on-screen Next/Previous (or the phone remote's) always does the normal thing.
  async function next() {
    if (nextIndex.value === undefined) return
    goLive(nextIndex.value)
  }
  async function previous() {
    if (prevIndex.value === undefined) return
    goLive(prevIndex.value)
  }

  // Slide auto-advance/looping (spec: notes/slide-auto-advance-plan.md) — every slide change is
  // otherwise operator-triggered; this is the one place a timer can move the live position on
  // its own. One self-rescheduling setTimeout, not a persistent setInterval: each tick either
  // calls the existing `next()` (safe — see below, only ever called while still short of the
  // item's own last slide) or jumps back to the item's first slide when looping, both of which
  // change `flatIndex`/`liveSlideKey` and so re-trigger the watch below, which schedules the
  // *next* tick fresh off the new slide's own remaining time. An operator navigating away
  // manually (previous/next, jumping to a different item, stopping presentation) changes
  // `flatIndex`/`isPresenting` the same way, so the watch clears the old timer exactly the same
  // as any other reschedule — no separate "cancel auto-advance" path needed.
  //
  // A dedicated computed (rather than watching `service` directly, or relying on `flatSlides`)
  // so toggling autoAdvance on/off for the item that's *already* live takes effect immediately
  // — flattenService never reads autoAdvance, so flatSlides itself wouldn't otherwise change
  // shape just because this one field on the live item was edited. A slide-ref item with no
  // override of its own falls back to the referenced SlideLibraryItem's own default (see
  // AutoAdvanceConfig's doc comment, models/library.ts) — text-slide has no library item to
  // fall back to, so it's override-only there.
  const liveItemAutoAdvance = computed(() => {
    const slide = liveSlide.value
    const item = slide && !slide.blank ? service.value?.items[slide.itemIndex] : undefined
    if (!item) return undefined
    if (item.autoAdvance) return item.autoAdvance
    if (item.type === 'slide-ref') return slidesById.value.get(item.slideId)?.autoAdvance
    return undefined
  })
  let autoAdvanceTimer: ReturnType<typeof setTimeout> | undefined
  watch(
    [flatIndex, isPresenting, liveItemAutoAdvance],
    () => {
      if (autoAdvanceTimer) {
        clearTimeout(autoAdvanceTimer)
        autoAdvanceTimer = undefined
      }
      if (!isPresenting.value) return
      const slide = liveSlide.value
      const autoAdvance = liveItemAutoAdvance.value
      if (!slide || !autoAdvance || autoAdvance.intervalSeconds <= 0) return
      const itemIndex = slide.itemIndex
      autoAdvanceTimer = setTimeout(() => {
        autoAdvanceTimer = undefined
        // Re-derived fresh rather than captured at schedule time — flatSlides could have
        // changed (an edit mid-presentation) without flatIndex itself moving.
        const itemFlatIndices = flatSlides.value.reduce<number[]>((acc, s, i) => {
          if (s.itemIndex === itemIndex && !s.blank) acc.push(i)
          return acc
        }, [])
        const lastItemFlatIndex = itemFlatIndices[itemFlatIndices.length - 1]
        if (flatIndex.value === lastItemFlatIndex) {
          if (autoAdvance.loop) goLive(itemFlatIndices[0]!)
          // Not looping: stop here rather than spilling into the next item — crossing an item
          // boundary stays an operator decision, same as it always has been.
        } else {
          next()
        }
      }, autoAdvance.intervalSeconds * 1000)
    },
    { immediate: true },
  )

  function toggleBlankScreen() {
    if (isBlankScreen.value) {
      isBlankScreen.value = false
      liveSlideKey.value = keyBeforeBlank.value
      return
    }
    keyBeforeBlank.value = liveSlideKey.value
    backgroundOnly.value = false
    isBlankScreen.value = true
  }
  function toggleBackgroundOnly() {
    if (!liveSlide.value || liveSlide.value.blank) return
    backgroundOnly.value = !backgroundOnly.value
  }
  // Bundles the fields every pushLiveState call site needs — the two that vary per call
  // (content, isPresenting) stay explicit params; externalAppActive also varies (the stop
  // branch deliberately forces it false rather than trusting liveSlide, which isn't cleared on
  // stop) so it stays a param too, while isBlankScreen/backgroundOnly/displaySize are always
  // read fresh off their own refs.
  function pushRemoteLiveState(
    content: LiveSlideContent | undefined,
    presenting: boolean,
    externalAppActive: boolean,
  ) {
    // Same button set the operator's own workspace shows (ServiceWorkspaceView's live-item
    // panel) — every command on the live external-app profile, id+label only (never the key
    // combos themselves, meaningless off the operator's own machine).
    const profileId = externalAppActive ? liveSlide.value?.externalApp?.profileId : undefined
    const externalAppCommands = profileId
      ? (externalAppProfilesById.value
          .get(profileId)
          ?.keyCommands.map((c) => ({ id: c.id, label: c.label })) ?? [])
      : []
    getAdapter().remote?.pushLiveState({
      content,
      isPresenting: presenting,
      externalAppActive,
      externalAppCommands,
      displaySize: presentationSize.value,
      isBlankScreen: isBlankScreen.value,
      backgroundOnly: backgroundOnly.value,
      video:
        presenting && liveVideo.value
          ? {
              playing: liveVideo.value.playing,
              currentTime: liveVideo.value.currentTime,
              duration: liveVideo.value.duration,
            }
          : undefined,
    })
  }

  // Starting takes seconds (measuring displays, opening and placing the window) and isPresenting
  // only flips at the end, so a second toggle arriving meanwhile — a double tap on the phone,
  // whose button re-enables as soon as its request is sent — would see "not presenting" and start
  // a second time, the two attempts tripping over each other's window. One change at a time; a
  // toggle that arrives mid-change is dropped, not queued, since it was aimed at a state that no
  // longer holds.
  let presentingChange: Promise<void> | undefined
  function togglePresenting(): Promise<void> {
    if (!presentingChange)
      presentingChange = changePresenting().finally(() => {
        presentingChange = undefined
      })
    return presentingChange
  }
  async function changePresenting() {
    if (!isPresenting.value) {
      await loadPresentationSize()
      if (readiness.value.blockers.length) {
        readinessDialogOpen.value = true
        return
      }
      if (!audienceDisplayAvailable.value) {
        await openPresentationDisplayDialog()
        return
      }
      await startPresentation()
    } else {
      await getAdapter().live.stopPresenting()
      isPresenting.value = false
      // Places only last one run of presenting; the next run of the service starts fresh.
      videoPlaces.clear()
      logger.info('presentation', 'Stopped presenting')
      pushRemoteLiveState(undefined, false, false)
    }
  }

  async function startPresentation() {
    try {
      if (flatIndex.value === -1 && flatSlides.value.length > 0) goLive(0)
      await getAdapter().live.startPresenting()
      isPresenting.value = true
      logger.info('presentation', 'Started presenting')
      // Explicit send in addition to the watch below — if flatIndex was already at this value
      // (e.g. the operator had already clicked this slide before pressing Start Presenting),
      // the watch alone wouldn't fire since liveContentPayload wouldn't actually change.
      await getAdapter().live.setLiveContent(liveContentPayload.value)
      pushRemoteLiveState(liveContentPayload.value, true, !!liveSlide.value?.externalApp)
    } catch (e) {
      logger.error('presentation', 'Failed to start presentation', e)
      audienceDisplayAvailable.value = false
      presentationDisplayError.value = errorMessage(
        e,
        'The audience display could not be opened. Check the connection and try again.',
      )
      await openPresentationDisplayDialog(false)
    }
  }

  function buildPresentationTheme(slide: FlatSlide): LivePresentationTheme | undefined {
    const theme = resolvePresentationTheme(
      service.value?.items[slide.itemIndex],
      slide.themeTarget,
      themesStore.themes,
    )
    if (!theme) return undefined
    const branding = settingsStore.librarySettings?.branding
    let backgroundColor = theme.backgroundColor ?? '#000000'
    if (theme.backgroundId === 'brand-primary')
      backgroundColor = branding?.primaryColor ?? '#3B5BDB'
    else if (theme.backgroundId === 'brand-secondary')
      backgroundColor = branding?.secondaryColor ?? '#8A5BD6'

    const backgroundMediaItem = theme.backgroundId
      ? mediaById.value.get(theme.backgroundId)
      : undefined
    const backgroundMediaUrl = backgroundMediaItem
      ? mediaUrlById.get(backgroundMediaItem.id)
      : undefined
    return {
      fontFamily: cssFontFamily(resolvePresentationFontFamily(theme.font)),
      textColor: theme.textColor,
      textEffect: presentationTextEffect(theme),
      backgroundColor,
      backgroundMedia:
        backgroundMediaItem && backgroundMediaUrl
          ? {
              url: backgroundMediaUrl,
              mediaId: backgroundMediaItem.id,
              // A theme background can only ever be an image or video — the picker that assigns
              // one already excludes the 'document' kind (MediaPickerDialog's 'background'
              // purpose), so this narrows what's structurally still a wider MediaItem.kind.
              kind: backgroundMediaItem.kind === 'video' ? 'video' : 'image',
              fit: 'cover',
            }
          : undefined,
    }
  }

  // Shared by the live payload (sent to the presentation window/remote) and the Previous/Next
  // preview thumbnails below — same slide data, same settings, just a different destination.
  function showsPageNumber(slide: FlatSlide): boolean {
    const settings = settingsStore.librarySettings
    // Only reference-only slides carry the surrounding books.
    return !!(slide.wayfindingBooks
      ? settings?.showPageNumberOnReferenceOnly
      : settings?.showPageNumberOnFullText)
  }

  function buildLiveContent(slide: FlatSlide | undefined): LiveSlideContent | undefined {
    if (!slide) return undefined
    if (slide.blank) return buildBlankContent(slide)
    const mediaUrl = slide.mediaId ? mediaUrlById.get(slide.mediaId) : undefined
    return {
      itemLabel: slide.audienceLabel ?? slide.itemLabel,
      subLabel: slide.subLabel,
      slideLabel: operatorSlideLabel(slide),
      text: slide.text,
      verseSegments: slide.verseSegments,
      presentationTheme: buildPresentationTheme(slide),
      scene: slide.scene,
      serviceDateTime: slide.serviceDateTime,
      wayfindingBooks: slide.wayfindingBooks,
      bibleProgress: slide.bibleProgress,
      pageLabel: showsPageNumber(slide) ? pageNumberLabel(slide.pageNumber) : undefined,
      media:
        mediaUrl && slide.mediaId && slide.mediaKind && slide.mediaFit
          ? { url: mediaUrl, mediaId: slide.mediaId, kind: slide.mediaKind, fit: slide.mediaFit }
          : undefined,
      fontRange: slide.fontRange,
      lineWrap: slide.lineWrap,
      footerText: slide.footerText,
      repeatLabel: slide.repeatLabel,
      outlineTitle: slide.outlineTitle,
      headerFontSizePx: settingsStore.librarySettings?.fontSizesPx.slide.header,
      footerFontSizePx: settingsStore.librarySettings?.fontSizesPx.slide.footer,
      wayfindingMinFontSizePx: settingsStore.librarySettings?.fontSizesPx.wayfinding.min,
      wayfindingMaxFontSizePx: settingsStore.librarySettings?.fontSizesPx.wayfinding.max,
    }
  }
  const liveContentPayload = computed<LiveSlideContent | undefined>(() => {
    const content = buildLiveContent(liveSlide.value)
    if (!content) return undefined
    if (content.backgroundOnly) return content
    if (backgroundOnly.value && content.media) return mediaBackgroundStandIn(content)
    return { ...content, backgroundOnly: backgroundOnly.value }
  })
  // Background Only on a full-screen video/image. The media is the whole picture — there's no
  // background layer behind it to keep — so hiding it would just go dark, which is Blank Screen
  // again. What an operator wants here is "take the video down but don't go dark": the nearest
  // slide in service order that has a background of its own (a theme, or an advanced slide's own
  // background), looking back first so the screen returns to the look the room just had, then
  // forward. Black only when nothing in the service has a background. By service order rather
  // than what was last on screen, so it's predictable and the same however the operator got here.
  function mediaBackgroundStandIn(content: LiveSlideContent): LiveSlideContent {
    const neighbor = nearestBackground(flatIndex.value)
    if (neighbor) return { ...neighbor, backgroundOnly: true }
    return {
      itemLabel: content.itemLabel,
      subLabel: content.subLabel,
      text: '',
      backgroundOnly: true,
    }
  }
  /** The nearest slide to `index` with a background of its own, before it first. */
  function nearestBackground(index: number): LiveSlideContent | undefined {
    const slides = flatSlides.value
    const nearestFirst = [
      ...slides.slice(0, Math.max(index, 0)).reverse(),
      ...slides.slice(index + 1),
    ]
    for (const slide of nearestFirst) {
      if (slide.blank) continue
      const neighbor = buildLiveContent(slide)
      if (neighbor && !neighbor.media && (neighbor.presentationTheme || neighbor.scene))
        return neighbor
    }
    return undefined
  }
  // The blank between two items: the look the room just had, without the words. Searching from the
  // blank's own position starts with the item that just finished; after a video or full-screen
  // image, which has no background behind it, it's whatever mediaBackgroundStandIn would find.
  function buildBlankContent(blank: FlatSlide): LiveSlideContent {
    const background = nearestBackground(flatSlides.value.indexOf(blank))
    return {
      itemLabel: blank.itemLabel,
      subLabel: blank.subLabel,
      slideLabel: operatorSlideLabel(blank),
      text: '',
      presentationTheme: background?.presentationTheme,
      scene: background?.scene,
      backgroundOnly: true,
    }
  }
  // A fade now plays across every slide change on the audience-facing output (see
  // SlideContentRenderer.vue's `transition` prop / notes/slide-transitions-plan.md). A
  // background image/video that hasn't finished loading by the time its slide goes live would
  // otherwise pop in mid-fade, reading as a stutter — backgrounds load lazily today, only
  // exactly when a slide carrying a new url first becomes live. This does a one-time browser
  // cache warm-up for every distinct background/media url in the service whenever the slide
  // list changes; `warmedMediaUrls` persists across calls so an already-warmed url is a cheap
  // Set lookup, not a repeat fetch. Distinct urls per service are typically few (most slides in
  // an item share one background), so this is a small, one-time cost, not a per-slide one.
  const warmedMediaUrls = new Set<string>()
  function warmMediaUrl(url: string | undefined, kind: 'image' | 'video' | undefined) {
    if (!url || !kind || warmedMediaUrls.has(url)) return
    warmedMediaUrls.add(url)
    if (kind === 'image') {
      new Image().src = url
    } else {
      const video = document.createElement('video')
      video.preload = 'auto'
      video.src = url
    }
  }
  function warmBackgroundMediaCache(slides: FlatSlide[]) {
    for (const slide of slides) {
      const theme = buildPresentationTheme(slide)
      warmMediaUrl(theme?.backgroundMedia?.url, theme?.backgroundMedia?.kind)
      warmMediaUrl(slide.mediaId ? mediaUrlById.get(slide.mediaId) : undefined, slide.mediaKind)
    }
  }
  // Deliberately separate from liveContentPayload's watch below — this only needs to re-fire
  // when the service's own slide list changes (load, edit, reorder), not on every single slide
  // advance, unlike the moment-to-moment live-position push. `immediate` so a Full Control
  // phone gets the outline as soon as a service is loaded, not only after its first edit.
  watch(
    flatSlides,
    (slides) => {
      getAdapter().remote?.pushServiceOutline(
        slides.map((_, index) => ({ index, label: describeSlide(index) })),
      )
      warmBackgroundMediaCache(slides)
    },
    { immediate: true },
  )
  watch(liveContentPayload, (content) => {
    if (isPresenting.value) {
      // While an External App Hand-off item is live, Worship Studio's own presentation window
      // deliberately shows nothing new — the external app's window is what's actually on the
      // audience display now, covering ours by virtue of being brought to the foreground,
      // positioned over that same monitor.
      if (!liveSlide.value?.externalApp) getAdapter().live.setLiveContent(content)
      pushRemoteLiveState(content, true, !!liveSlide.value?.externalApp)
    }
  })

  // Operator transport controls for a live video (Media/Video items — never a theme's looping
  // background). The audience output only ever starts one paused on its first frame (see
  // SlideContentRenderer.vue); everything from there is an explicit command from here or the
  // phone remote, and the audience output reports back where the video actually is.
  const liveVideoMediaId = computed(() => {
    const media = liveContentPayload.value?.media
    if (!isPresenting.value || liveSlide.value?.externalApp || media?.kind !== 'video')
      return undefined
    return media.mediaId
  })
  const liveVideoStatus = ref<LiveVideoStatus>()
  /** The live video's state, or undefined when no video is live. Before the audience output's
   *  first report it's the state every video goes live in: paused at the start. */
  const liveVideo = computed<LiveVideoStatus | undefined>(() => {
    const mediaId = liveVideoMediaId.value
    if (!mediaId) return undefined
    const status = liveVideoStatus.value
    if (status?.mediaId === mediaId) return status
    return { mediaId, playing: false, currentTime: 0, duration: 0 }
  })
  // A video leaving the audience output — for any reason: Next/Previous, a jump, Blank Screen,
  // Background Only — comes back as a fresh element at the start, so its place is remembered
  // here and restored when it's live again (see the onVideoStatus subscription below).
  //
  // How it comes back depends on how it left. Blank Screen and Background Only are brief
  // interruptions of the same slide, so a video they took down mid-play picks up playing. Any
  // other return is a deliberate move that could be seconds or twenty minutes later, and a video
  // starting mid-sentence on its own is exactly what shouldn't happen — so it comes back paused,
  // one Space from carrying on. A video that had finished isn't remembered: its last frame is no
  // use to come back to, so it starts over.
  watch(liveVideoMediaId, (_, leftMediaId) => {
    const status = liveVideoStatus.value
    liveVideoStatus.value = undefined
    // Stopping presenting clears every place (see changePresenting) — nothing to save.
    if (!leftMediaId || !isPresenting.value) return
    // Still waiting to restore it (it left again before loading far enough to seek): keep the
    // place it has rather than overwrite it with the fresh element's zero.
    if (videoPlaces.has(leftMediaId)) return
    if (status?.mediaId !== leftMediaId || status.currentTime <= 0) return
    const finished = status.duration > 0 && status.currentTime >= status.duration - 0.5
    if (finished) return
    videoPlaces.set(leftMediaId, {
      currentTime: status.currentTime,
      resumePlaying: status.playing && (isBlankScreen.value || backgroundOnly.value),
    })
  })
  // Mirrors play/pause and position to the phone as they change, not only on slide changes.
  watch(liveVideoStatus, () => {
    if (isPresenting.value && liveVideo.value)
      pushRemoteLiveState(liveContentPayload.value, true, false)
  })
  function sendVideoCommand(command: LiveVideoCommand) {
    if (!liveVideoMediaId.value) return
    void getAdapter().live.sendVideoCommand(command)
  }
  function toggleVideoPlayback() {
    sendVideoCommand({ type: liveVideo.value?.playing ? 'pause' : 'play' })
  }

  // Previous/current/next preview thumbnails (right-hand column) — relative to the live
  // position, i.e. exactly what Previous/Next in the footer would move to/from, not whatever's
  // merely selected in the left panel.
  const previewAt = (index: number | undefined) =>
    index === undefined ? undefined : buildLiveContent(flatSlides.value[index])
  const previousPreview = computed(() => previewAt(prevIndex.value))
  const nextPreview = computed(() => previewAt(nextIndex.value))
  const previewSlots = computed(() => [
    { label: 'Previous', content: previousPreview.value, live: false },
    { label: 'Current', content: liveContentPayload.value, live: true },
    { label: 'Next', content: nextPreview.value, live: false },
  ])

  // The preview thumbnails render SlideContentRenderer at a fixed "virtual" size and visually
  // shrink the whole thing down via CSS transform, so the exact same auto-fit math that runs on
  // the real presentation window decides font sizes/wrapping here too — an absolute px font
  // range (e.g. scripture's 28-72px) would mean almost nothing if computed directly against a
  // box this small. On the booth computer the virtual size is the configured audience display's
  // exact logical size, matching live wrapping. A planning computer without an audience display
  // deliberately falls back to a stable 16:9 approximation; it cannot start presenting locally.
  const DEFAULT_PREVIEW_VIRTUAL_SIZE = { width: 1920, height: 1080 }
  const presentationSize = ref(DEFAULT_PREVIEW_VIRTUAL_SIZE)
  const audienceDisplayAvailable = ref(getAdapter().kind !== 'tauri')
  const presentationDisplayDialogOpen = ref(false)
  const presentationDisplays = ref<DisplayInfo[]>([])
  const presentationDisplaysLoading = ref(false)
  const selectedAudienceDisplayId = ref('')
  const presentationDisplayError = ref('')
  async function loadPresentationSize() {
    try {
      const measured = await getAdapter().live.getPresentationSize?.()
      presentationSize.value = measured ?? DEFAULT_PREVIEW_VIRTUAL_SIZE
      audienceDisplayAvailable.value = !!measured || getAdapter().kind !== 'tauri'
    } catch (e) {
      console.error('Failed to measure the presentation window size:', e)
      presentationSize.value = DEFAULT_PREVIEW_VIRTUAL_SIZE
      audienceDisplayAvailable.value = getAdapter().kind !== 'tauri'
    }
  }

  async function refreshPresentationDisplays(clearError = true) {
    presentationDisplaysLoading.value = true
    if (clearError) presentationDisplayError.value = ''
    try {
      presentationDisplays.value = (await getAdapter().displays?.list()) ?? []
      const selectable = presentationDisplays.value.filter((display) => display.role !== 'operator')
      const configured = selectable.find((display) => display.role === 'audience')
      if (configured) selectedAudienceDisplayId.value = configured.id
      else if (selectable.length === 1) selectedAudienceDisplayId.value = selectable[0]!.id
      else if (!selectable.some((display) => display.id === selectedAudienceDisplayId.value))
        selectedAudienceDisplayId.value = ''
    } catch (e) {
      presentationDisplays.value = []
      presentationDisplayError.value = errorMessage(e, 'Connected displays could not be detected.')
    } finally {
      presentationDisplaysLoading.value = false
    }
  }

  async function openPresentationDisplayDialog(clearError = true) {
    if (clearError) presentationDisplayError.value = ''
    presentationDisplayDialogOpen.value = true
    await refreshPresentationDisplays(clearError)
  }

  async function identifyPresentationDisplay(displayId: string) {
    try {
      await getAdapter().displays?.identify(displayId)
    } catch (e) {
      presentationDisplayError.value = errorMessage(e, 'The display could not be identified.')
    }
  }

  async function useAudienceDisplayAndStart() {
    const selected = presentationDisplays.value.find(
      (display) => display.id === selectedAudienceDisplayId.value,
    )
    if (!selected || selected.role === 'operator' || presentationDisplaysLoading.value) return
    presentationDisplaysLoading.value = true
    presentationDisplayError.value = ''
    try {
      const roleMap = settingsStore.machineSettings?.displayRoles ?? {}
      for (const [displayId, role] of Object.entries(roleMap)) {
        if (role === 'audience' && displayId !== selected.id) {
          await getAdapter().displays?.assignRole(displayId, 'not-used')
          roleMap[displayId] = 'not-used'
        }
      }
      await getAdapter().displays?.assignRole(selected.id, 'audience')
      roleMap[selected.id] = 'audience'
      await loadPresentationSize()
      if (!audienceDisplayAvailable.value)
        throw new Error('The selected display is no longer available.')
      presentationDisplayDialogOpen.value = false
      if (readiness.value.blockers.length) {
        readinessDialogOpen.value = true
        return
      }
      await startPresentation()
    } catch (e) {
      presentationDisplayError.value = errorMessage(
        e,
        'The audience display could not be configured.',
      )
    } finally {
      presentationDisplaysLoading.value = false
    }
  }
  const PREVIEW_VIRTUAL_SIZE = computed(() => presentationSize.value)
  // Bound to the outer .preview-panel (ServiceWorkspaceView.vue) — a single, always-present
  // element, simpler and more reliably observable than trying to target one specific thumbnail
  // out of the v-for below. The callback below measures .preview-item's real rendered rect, not
  // .preview-thumb's — deliberately the *available space*, not the thumb itself. Measuring the
  // thumb only ever shrinks: its own width is driven by previewThumbWidth in the first place, so
  // once clamped down by a narrow container, growing the container back doesn't change what the
  // thumb is currently requesting — nothing would ever ask it to request more. .preview-item has
  // no width of its own (a flex item stretching to fill .preview-list), so its rect always
  // reflects the true available space independent of whatever the thumb currently is, and tracks
  // correctly in both directions.
  const previewPanelRef = ref<HTMLElement>()
  const previewThumbWidth = ref(340)
  let previewResizeObserver: ResizeObserver | undefined
  const previewScale = computed(() => previewThumbWidth.value / PREVIEW_VIRTUAL_SIZE.value.width)
  /** Called by the caller once its own template has actually rendered the real workspace (not
   *  just once the service data has loaded) — the preview panel sits behind
   *  `v-if="workspaceLoading || workspaceLoadError"` up higher in that template, which only
   *  flips over once loading is fully done, so calling this any earlier finds
   *  previewPanelRef.value still unset and silently observes nothing, forever (this is only
   *  ever called once). */
  function observePreviewPanel() {
    if (typeof ResizeObserver === 'undefined') return
    if (!previewResizeObserver) {
      previewResizeObserver = new ResizeObserver(([entry]) => {
        const item = entry?.target.querySelector('.preview-item')
        if (!item) return
        // No floor beyond a small legibility minimum — on a narrow drawer (see
        // ServiceWorkspaceView.vue's compact layout), a thumbnail sized to a wider floor than
        // the panel actually has room for spills past its edge instead of just rendering
        // smaller, which is the behavior actually wanted here.
        previewThumbWidth.value = Math.max(120, Math.floor(item.getBoundingClientRect().width))
      })
    }
    if (previewPanelRef.value) previewResizeObserver.observe(previewPanelRef.value)
  }

  const currentSlideLabel = computed(() => {
    if (isBlankScreen.value) return 'Blank Screen'
    if (!liveSlide.value) return 'No Slide Selected'
    return operatorSlideLabel(liveSlide.value)
  })
  const liveContextSnippet = computed(() => {
    const firstLine = liveSlide.value?.text.split('\n')[0]
    return firstLine ? `"${firstLine}"` : ''
  })

  /** Enter: puts the selected item on screen from its first slide. The deliberate counterpart to
   *  the up/down arrows, which only select. Does nothing for an item already on screen, so a stray
   *  press can't restart it, or one with no slides. In a sermon, a picked passage or point (see
   *  useSermonPick) is shown instead, by the same rules. */
  function showSelectedItem() {
    const itemIndex = selectedItemIndex.value
    if (picked.value && !pickedIsCurrent.value) {
      goLive(picked.value.flatIndex)
      return
    }
    pickSermonEntry(undefined)
    if (isBlankScreen.value && flatSlides.value[positionIndex.value]?.itemIndex === itemIndex) {
      // Hidden partway through: bring that slide back rather than starting the item over.
      toggleBlankScreen()
      return
    }
    if (liveSlide.value && !liveSlide.value.blank && liveSlide.value.itemIndex === itemIndex) return
    const first = flatSlides.value.findIndex((s) => s.itemIndex === itemIndex && !s.blank)
    if (first >= 0) goLive(first)
  }
  // A button clicked earlier (Next, say) keeps focus, and would take the Enter that follows picking
  // an item with the arrows.
  function releaseFocusedButton() {
    const focused = document.activeElement
    if (focused instanceof HTMLButtonElement && !focused.closest('.v-overlay')) focused.blur()
  }

  function onKeydown(event: KeyboardEvent) {
    const target = event.target as HTMLElement
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) return
    if (!service.value) return
    // Basic Remote Controls (spec section 12) takes priority over every shortcut below — a
    // command bound to, say, the arrows/B/G/Ctrl+S overrides Worship Studio's own handling for
    // that key entirely while its item is live and presenting (preventDefault+stopPropagation
    // suppresses this same event reaching any other listener, e.g. App.vue's save/undo/help
    // shortcuts, so it doesn't also fire alongside the external command).
    if (tryForwardKeydown(event)) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    switch (event.key) {
      case 'ArrowUp':
        event.preventDefault()
        releaseFocusedButton()
        if (event.shiftKey) {
          stepSermonPick(-1)
          break
        }
        selectedItemIndex.value = Math.max(0, selectedItemIndex.value - 1)
        break
      case 'ArrowDown':
        event.preventDefault()
        releaseFocusedButton()
        if (event.shiftKey) {
          stepSermonPick(1)
          break
        }
        selectedItemIndex.value = Math.min(
          service.value.items.length - 1,
          selectedItemIndex.value + 1,
        )
        break
      case 'Enter':
        // Left alone wherever Enter already means something: a focused control, a dialog or menu.
        if (event.defaultPrevented || event.repeat) break
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) break
        if (
          target instanceof Element &&
          target.closest('button, a, summary, [role], [tabindex], .v-overlay')
        ) {
          break
        }
        event.preventDefault()
        showSelectedItem()
        break
      case 'ArrowLeft':
        event.preventDefault()
        previous()
        break
      case 'ArrowRight':
        event.preventDefault()
        next()
        break
      case 'b':
      case 'B':
        event.preventDefault()
        toggleBlankScreen()
        break
      case 'g':
      case 'G':
        event.preventDefault()
        toggleBackgroundOnly()
        break
      case ' ':
        // Only while a video is live — otherwise Space keeps doing whatever it normally would.
        if (!liveVideo.value) break
        event.preventDefault()
        spaceTookVideo = true
        if (!event.repeat) toggleVideoPlayback()
        break
    }
  }
  // A focused button activates on Space's keyup, not keydown, so preventing the keydown above
  // isn't enough to stop the button just clicked (Next, say) from also firing.
  let spaceTookVideo = false
  function onKeyup(event: KeyboardEvent) {
    if (event.key !== ' ' || !spaceTookVideo) return
    spaceTookVideo = false
    event.preventDefault()
  }

  let unlistenRemoteCommand: (() => void) | undefined
  let unlistenAudienceNavigate: (() => void) | undefined
  let unlistenAudienceClosed: (() => void) | undefined
  let unlistenVideoStatus: (() => void) | undefined
  // Every subscription below is made after an await, so this view can unmount before one
  // resolves — onUnmounted has then already run with nothing to remove, and the listener
  // outlives it for good. Confirmed live in dev: a hot reload mid-mount left a second
  // remote-command listener behind, so every phone button ran twice (two Starts racing for one
  // window). Unsubscribe straight away instead if that happened.
  let unmounted = false
  function unlessUnmounted(unlisten: (() => void) | undefined) {
    if (!unmounted) return unlisten
    unlisten?.()
    return undefined
  }
  onMounted(async () => {
    window.addEventListener('keydown', onKeydown)
    window.addEventListener('keyup', onKeyup)
    window.addEventListener('focus', loadPresentationSize)
    await loadPresentationSize()
    if (unmounted) return
    // This composable only exists while ServiceWorkspaceView has a service open — a remote
    // device shouldn't see Start Presenting/Prev/Next/the slide picker before that's true, so
    // mount/unmount is exactly the right signal (see SharedLiveState::service_open's own doc
    // comment in remote_server.rs).
    getAdapter().remote?.pushServiceOpen(true)
    // Remote Control (spec section 4): a paired phone's button press arrives here the same
    // way the presentation window receives slide changes — as a Tauri event, not a direct
    // function call, since the HTTP server lives entirely on the Rust side.
    unlistenRemoteCommand = unlessUnmounted(
      await getAdapter().remote?.onCommand((command: RemoteCommand) => {
        if (command.action === 'next') next()
        else if (command.action === 'previous') previous()
        else if (command.action === 'goto' && command.index !== undefined) goLive(command.index)
        else if (command.action === 'toggle-presenting') togglePresenting()
        else if (command.action === 'toggle-blank-screen') toggleBlankScreen()
        else if (command.action === 'toggle-background-only') toggleBackgroundOnly()
        else if (command.action === 'external-app-relaunch') void retryExternalApp()
        else if (command.action === 'external-app-close') void closeExternalApp()
        else if (command.action === 'external-app-command' && command.commandId) {
          const profileId = liveSlide.value?.externalApp?.profileId
          if (profileId) void sendManualCommand(profileId, command.commandId)
        } else if (command.action === 'video-toggle-play') toggleVideoPlayback()
        else if (command.action === 'video-restart') sendVideoCommand({ type: 'restart' })
      }),
    )
    unlistenVideoStatus = unlessUnmounted(
      await getAdapter().live.onVideoStatus((status) => {
        liveVideoStatus.value = status
        // Back on a video with a remembered place (see the liveVideoMediaId watch): once the
        // fresh element has loaded enough to seek (a duration means its metadata is in), put it
        // back where it was. Checked against what's live *now*, not just the report, since the
        // old element can still report during its fade-out right after it left.
        const place = videoPlaces.get(status.mediaId)
        if (place && liveVideoMediaId.value === status.mediaId && status.duration > 0) {
          videoPlaces.delete(status.mediaId)
          sendVideoCommand({ type: 'seek', time: place.currentTime })
          if (place.resumePlaying) sendVideoCommand({ type: 'play' })
        }
      }),
    )
    // Presenting from a tablet with no separate operator screen to switch back to (spec:
    // tap zones on WebAudienceView.vue's own audience window) — same shape as the Remote Control
    // subscription just above, just a different transport (BroadcastChannel, not a Tauri event).
    unlistenAudienceNavigate = unlessUnmounted(
      await getAdapter().live.onNavigateRequest?.((direction) => {
        if (direction === 'next') next()
        else previous()
      }),
    )
    // The audience window closing on its own (its own Close button, the browser's tab close, the
    // OS closing it) — without this, the operator side would keep believing it's still
    // presenting, with Stop Presenting sitting there as if there were still something to stop.
    // Guarded on isPresenting so this can't re-fire the stop path a second time when the
    // *operator's own* Stop Presenting already set isPresenting false and closed the window
    // itself — that close also triggers the audience window's own 'closed' broadcast moments
    // later (see WebAudienceView.vue's pagehide listener), just after it's already a no-op here.
    unlistenAudienceClosed = unlessUnmounted(
      await getAdapter().live.onAudienceClosed?.(() => {
        if (isPresenting.value) togglePresenting()
      }),
    )
  })
  onUnmounted(() => {
    unmounted = true
    window.removeEventListener('keydown', onKeydown)
    window.removeEventListener('keyup', onKeyup)
    window.removeEventListener('focus', loadPresentationSize)
    // Safety net: the router guard (router/index.ts) is what normally prevents leaving while
    // presenting, but if this view ever unmounts some other way, don't leave the app
    // permanently believing a torn-down workspace is still live — or a presentation window
    // open with nothing left able to close it.
    if (isPresenting.value) {
      logger.warn('presentation', 'Workspace unmounted while still presenting -- stopping now')
      getAdapter().live.stopPresenting()
    }
    isPresenting.value = false
    getAdapter().remote?.pushServiceOpen(false)
    unlistenRemoteCommand?.()
    unlistenAudienceNavigate?.()
    unlistenAudienceClosed?.()
    unlistenVideoStatus?.()
    previewResizeObserver?.disconnect()
    if (autoAdvanceTimer) clearTimeout(autoAdvanceTimer)
  })

  return {
    flatIndex,
    liveSlide,
    isBlankScreen,
    backgroundOnly,
    previousDisabled,
    nextDisabled,
    previousDestination,
    nextDestination,
    goLive,
    pickedSermonEntry,
    pickedIsCurrent,
    pickSermonEntry,
    next,
    previous,
    toggleBlankScreen,
    toggleBackgroundOnly,
    togglePresenting,
    startPresentation,
    liveContentPayload,
    liveVideo,
    sendVideoCommand,
    toggleVideoPlayback,
    previewSlots,
    currentSlideLabel,
    liveContextSnippet,
    audienceDisplayAvailable,
    presentationDisplayDialogOpen,
    presentationDisplays,
    presentationDisplaysLoading,
    selectedAudienceDisplayId,
    presentationDisplayError,
    loadPresentationSize,
    refreshPresentationDisplays,
    openPresentationDisplayDialog,
    identifyPresentationDisplay,
    useAudienceDisplayAndStart,
    PREVIEW_VIRTUAL_SIZE,
    previewPanelRef,
    previewThumbWidth,
    previewScale,
    observePreviewPanel,
  }
}
