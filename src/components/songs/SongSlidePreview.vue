<script setup lang="ts">
import { computed, ref } from 'vue'
import type { LiveSlideContent } from '@/adapters/types'
import SongSlideThumb from '@/components/songs/SongSlideThumb.vue'
import type { SongBlock } from '@/models/song'

const props = defineProps<{
  title: string
  blocks: SongBlock[]
  /** The block on show. Falls back to the first when it's been removed. */
  selectedId?: string
  slideSize: { width: number; height: number }
  contentFor: (block: SongBlock) => LiveSlideContent
  /** Blocks whose text comes out small (see useSongSlidePreview's longLines). */
  longLines: Map<string, string[]>
}>()
const emit = defineEmits<{
  select: [id: string]
  /** A slide was picked from Preview All, to go and edit its lyrics. */
  edit: [id: string]
}>()

const allOpen = ref(false)
let pickedId: string | undefined

const index = computed(() =>
  Math.max(
    0,
    props.blocks.findIndex((block) => block.id === props.selectedId),
  ),
)
const block = computed(() => props.blocks[index.value])

function step(by: number) {
  const target = props.blocks[index.value + by]
  if (target) emit('select', target.id)
}

function pick(id: string) {
  pickedId = id
  allOpen.value = false
}

// Waits for the dialog to finish closing, which puts focus back on the Preview All button and
// would take it away from the lyrics again.
function afterClosed() {
  if (pickedId) emit('edit', pickedId)
  pickedId = undefined
}
</script>

<template>
  <section v-if="block" class="slide-preview">
    <div class="preview-heading">
      <h2>Slide Preview</h2>
      <v-btn
        size="small"
        variant="tonal"
        color="primary"
        prepend-icon="mdi-view-grid-outline"
        class="preview-all-button"
        @click="allOpen = true"
        >Preview All</v-btn
      >
    </div>
    <SongSlideThumb :content="contentFor(block)" :slide-size="slideSize" />
    <div class="preview-stepper">
      <v-btn
        icon="mdi-chevron-left"
        size="small"
        variant="text"
        aria-label="Previous slide"
        :disabled="index === 0"
        @click="step(-1)"
      />
      <span class="preview-label">
        <span class="preview-name">{{ block.label }}</span>
        <v-chip
          v-if="longLines.has(block.id)"
          size="small"
          color="warning"
          prepend-icon="mdi-format-size"
          >Text is small</v-chip
        >
      </span>
      <v-btn
        icon="mdi-chevron-right"
        size="small"
        variant="text"
        aria-label="Next slide"
        :disabled="index === blocks.length - 1"
        @click="step(1)"
      />
    </div>

    <v-dialog v-model="allOpen" max-width="1140" scrollable @after-leave="afterClosed">
      <v-card class="preview-all">
        <v-card-title class="preview-all-title">
          <span>{{ title || 'Untitled Song' }}</span>
          <v-btn icon="mdi-close" variant="text" aria-label="Close" @click="allOpen = false" />
        </v-card-title>
        <v-card-subtitle>How each block looks on screen. Click one to edit it.</v-card-subtitle>
        <v-card-text>
          <div class="preview-grid">
            <button
              v-for="item in blocks"
              :key="item.id"
              type="button"
              class="preview-tile"
              :class="{ 'preview-tile--small': longLines.has(item.id) }"
              @click="pick(item.id)"
            >
              <span class="preview-tile-heading">
                <span class="preview-name">{{ item.label }}</span>
                <v-chip
                  v-if="longLines.has(item.id)"
                  size="small"
                  color="warning"
                  prepend-icon="mdi-format-size"
                  >Text is small</v-chip
                >
              </span>
              <SongSlideThumb
                class="preview-tile-thumb"
                :content="contentFor(item)"
                :slide-size="slideSize"
              />
            </button>
          </div>
        </v-card-text>
      </v-card>
    </v-dialog>
  </section>
</template>

<style scoped>
.preview-heading,
.preview-stepper,
.preview-all-title,
.preview-tile-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.preview-heading {
  margin-bottom: 12px;
}

.preview-heading h2 {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.95);
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.35;
}

.preview-all-button {
  font-size: 0.8rem;
}

.preview-stepper {
  margin-top: 8px;
}

.preview-label {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  gap: 10px;
}

.preview-name {
  overflow: hidden;
  min-width: 0;
  font-size: 0.81rem;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-label .v-chip,
.preview-tile-heading .v-chip {
  flex: none;
}

.preview-all-title > span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.preview-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr));
  gap: 18px;
}

.preview-tile {
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.preview-tile-heading {
  min-height: 32px;
}

.preview-tile-thumb {
  outline: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.preview-tile--small .preview-tile-thumb {
  outline: 2px solid rgb(var(--v-theme-warning));
}

.preview-tile:hover .preview-tile-thumb,
.preview-tile:focus-visible .preview-tile-thumb {
  outline: 3px solid rgb(var(--v-theme-primary));
}
</style>
