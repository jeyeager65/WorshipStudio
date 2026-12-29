<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useSettingsStore } from '@/stores/settings'
import SettingsPanel from '@/components/settings/SettingsPanel.vue'

const { librarySettings } = storeToRefs(useSettingsStore())
</script>

<template>
  <SettingsPanel
    title="Between items"
    description="Applies to every service, on every computer that shares this library."
    icon="mdi-rectangle-outline"
  >
    <div class="settings-toggle-row">
      <div>
        <strong>Add a blank slide between service items</strong>
        <p>
          Next clears the words when an item ends and keeps the background up. Pressing it again
          starts the next item. The service opens and ends on a blank too.
        </p>
      </div>
      <v-switch
        v-model="librarySettings!.blankBetweenItems"
        color="primary"
        hide-details
        aria-label="Add a blank slide between service items"
      />
    </div>
  </SettingsPanel>
</template>

<style scoped>
.settings-toggle-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 18px;
}
.settings-toggle-row strong {
  display: block;
  font-size: 0.82rem;
}
.settings-toggle-row p {
  margin: 3px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.52);
  font-size: 0.69rem;
  line-height: 1.45;
}
</style>
