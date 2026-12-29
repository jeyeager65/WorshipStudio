<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { LiveSlideContent } from '@/adapters/types'
import SlideContentRenderer from '@/components/live/SlideContentRenderer.vue'

/** A miniature of one song slide, as wide as its container (see SlideContentRenderer's fixedSize). */
const props = defineProps<{
  content: LiveSlideContent
  slideSize: { width: number; height: number }
}>()

const thumbRef = ref<HTMLElement>()
const thumbWidth = ref(0)
const scale = computed(() => thumbWidth.value / props.slideSize.width)
let observer: ResizeObserver | undefined

onMounted(() => {
  if (!thumbRef.value) return
  thumbWidth.value = thumbRef.value.clientWidth
  observer = new ResizeObserver(() => {
    thumbWidth.value = thumbRef.value?.clientWidth ?? 0
  })
  observer.observe(thumbRef.value)
})
onUnmounted(() => observer?.disconnect())
</script>

<template>
  <div
    ref="thumbRef"
    class="song-slide-thumb"
    :style="{ aspectRatio: `${slideSize.width} / ${slideSize.height}` }"
  >
    <SlideContentRenderer
      :content="content"
      :fixed-size="slideSize"
      :video-autoplay="false"
      video-muted
      class="song-slide-thumb__slide"
      :style="{ transform: `scale(${scale})` }"
    />
  </div>
</template>

<style scoped>
.song-slide-thumb {
  position: relative;
  overflow: hidden;
  width: 100%;
  border-radius: 7px;
  background: #000;
}

/* Out of flow, so the slide's full size never counts toward the thumb's own. */
.song-slide-thumb__slide {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: top left;
}
</style>
