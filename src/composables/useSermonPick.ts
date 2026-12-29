import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { FlatSlide } from '@/utils/flattenService'

/** Which passage or outline point of a sermon a slide shows, as "passage:<id>" or "outline:<id>".
 *  Undefined for a slide of anything else. */
export function sermonEntryKey(slide: FlatSlide): string | undefined {
  if (slide.passageId) return `passage:${slide.passageId}`
  const outlinePrefix = `${slide.itemId}:outline:`
  return slide.key.startsWith(outlinePrefix)
    ? `outline:${slide.key.slice(outlinePrefix.length)}`
    : undefined
}

/**
 * Moving around within the selected sermon (Shift+Up/Down) without changing what's on screen: one
 * of its passages or outline points is picked, and Enter shows it. The same split between looking
 * and showing that Up/Down and Enter make for whole service items.
 */
export function useSermonPick(options: {
  flatSlides: ComputedRef<FlatSlide[]>
  selectedItemIndex: Ref<number>
  /** Where the presentation is, even while Blank Screen hides it; -1 before anything is live. */
  positionIndex: ComputedRef<number>
}) {
  const { flatSlides, selectedItemIndex, positionIndex } = options

  /** The selected sermon's passages and points in the order they present, each with where its first
   *  slide is. Empty for any other item. */
  const entries = computed(() => {
    const found = new Map<string, number>()
    flatSlides.value.forEach((slide, index) => {
      if (slide.itemIndex !== selectedItemIndex.value || slide.blank) return
      const key = sermonEntryKey(slide)
      if (key && !found.has(key)) found.set(key, index)
    })
    return [...found].map(([key, flatIndex]) => ({ key, flatIndex }))
  })

  const pickedKey = ref<string>()
  const picked = computed(() => entries.value.find((entry) => entry.key === pickedKey.value))
  const pickedSermonEntry = computed(() => picked.value?.key)

  function pickSermonEntry(key: string | undefined) {
    pickedKey.value = key
  }
  // A pick is only for the item being looked at: coming back to the sermon later, Enter must not
  // show something picked long before.
  watch(selectedItemIndex, () => pickSermonEntry(undefined), { flush: 'sync' })

  /** The entry the presentation is on, or undefined when it's elsewhere (or on a blank). */
  const currentEntryIndex = computed(() => {
    const slide = flatSlides.value[positionIndex.value]
    if (!slide || slide.blank || slide.itemIndex !== selectedItemIndex.value) return -1
    const key = sermonEntryKey(slide)
    return entries.value.findIndex((entry) => entry.key === key)
  })
  const pickedIsCurrent = computed(
    () => !!picked.value && entries.value[currentEntryIndex.value] === picked.value,
  )

  /** Moves the pick, starting from what's on screen, and stopping at either end. */
  function stepSermonPick(direction: 1 | -1) {
    const list = entries.value
    if (!list.length) return
    let from = picked.value ? list.indexOf(picked.value) : currentEntryIndex.value
    if (from < 0) {
      const slide = flatSlides.value[positionIndex.value]
      const finished = slide?.blank === 'after' && slide.itemIndex === selectedItemIndex.value
      // Not in the sermon yet: start at its first entry. Just past it: at its last.
      from = finished ? list.length : direction === 1 ? -1 : 1
    }
    const to = Math.min(list.length - 1, Math.max(0, from + direction))
    if (to !== from) pickSermonEntry(list[to]!.key)
  }

  return { picked, pickedSermonEntry, pickedIsCurrent, pickSermonEntry, stepSermonPick }
}
