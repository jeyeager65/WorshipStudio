<script setup lang="ts">
import { ref, watch } from 'vue'
import { normalizePageNumber } from '@/utils/pageNumber'

// Sits beside every place a scripture reference is edited, so a page number is always in view
// when the passage it belongs to changes.
const model = defineModel<string | undefined>()

// What's in the box while typing; the model only ever gets the cleaned-up value.
const draft = ref(model.value ?? '')
watch(model, (value) => {
  if (value !== normalizePageNumber(draft.value)) draft.value = value ?? ''
})
function update(value: string | null) {
  draft.value = value ?? ''
  model.value = normalizePageNumber(draft.value)
}
</script>

<template>
  <v-text-field
    :model-value="draft"
    label="Page Number"
    placeholder="e.g. 611 or 610-611"
    variant="outlined"
    @update:model-value="update"
    @blur="draft = model ?? ''"
  />
</template>
