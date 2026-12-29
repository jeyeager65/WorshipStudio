<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAnnouncementsStore } from '@/stores/announcements'
import { useConfirmDialogStore } from '@/stores/confirmDialog'
import type { Announcement } from '@/models/announcement'
import { isEventDated, withoutBlankFields } from '@/utils/announcementVisibility'
import { announcementLead } from '@/utils/bulletinPage2'
import { addCalendarDays } from '@/utils/calendarDate'

const props = defineProps<{
  /** The entry being edited, or undefined to add a new one. */
  announcement?: Announcement
  /** The bulletin being worked on — a new entry starts showing here by default. */
  serviceDate: string
}>()
const open = defineModel<boolean>({ required: true })

const announcementsStore = useAnnouncementsStore()
const confirmDialog = useConfirmDialogStore()

type Section = 'upcoming' | 'announcements'
const section = ref<Section>('upcoming')
const draft = ref<Announcement>(blank())
const saveError = ref('')
const saving = ref(false)

function blank(): Announcement {
  return {
    id: crypto.randomUUID(),
    text: '',
    showFrom: props.serviceDate,
    updatedAt: '',
    updatedByDevice: '',
  }
}

watch(open, (isOpen) => {
  if (!isOpen) return
  draft.value = props.announcement ? { ...props.announcement } : blank()
  section.value =
    props.announcement && !isEventDated(props.announcement) ? 'announcements' : 'upcoming'
  saveError.value = ''
})

const sections: { value: Section; title: string; hint: string }[] = [
  { value: 'upcoming', title: 'Upcoming', hint: 'Starts with a date' },
  { value: 'announcements', title: 'Announcements', hint: 'Starts with a topic' },
]

// What would be saved right now. The fields of the section not chosen are left out here rather
// than cleared when switching, so switching back and forth doesn't lose what was typed.
const result = computed<Announcement>(() =>
  withoutBlankFields({
    ...draft.value,
    text: draft.value.text.trim(),
    ...(section.value === 'upcoming'
      ? { topic: undefined }
      : { eventDate: undefined, eventEndDate: undefined, eventTime: undefined }),
  }),
)

const validationMessage = computed(() => {
  const { topic, text, eventDate, eventEndDate, showFrom } = result.value
  if (section.value === 'upcoming') {
    if (!eventDate) return 'Enter the date.'
    if (eventEndDate && eventEndDate < eventDate) return 'The Through date is before the date.'
    if (showFrom && (eventEndDate || eventDate) < showFrom) {
      return 'This would be over before the first Sunday it shows.'
    }
    // Entries saved before topics existed don't have one, and may be edited without adding it.
  } else if (!topic && !(props.announcement && !props.announcement.topic)) {
    return 'Enter a topic.'
  }
  return text ? '' : 'Enter the text.'
})

function parse(date: string): Date {
  return new Date(`${date}T00:00:00`)
}
function weekday(date: string | undefined): string {
  return date ? parse(date).toLocaleDateString(undefined, { weekday: 'long' }) : ''
}
function monthDay(date: string): string {
  return parse(date).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })
}

const endHint = computed(() => {
  const { eventDate, eventEndDate, showUntil } = result.value
  if (showUntil) return `Off from ${monthDay(addCalendarDays(showUntil, 1))}.`
  if (section.value === 'announcements') return 'Stays on until you take it off.'
  return eventDate ? `Drops off by itself after ${monthDay(eventEndDate || eventDate)}.` : ''
})

const previewDate = computed(() => {
  const { showFrom, eventDate } = result.value
  const date = showFrom && showFrom > props.serviceDate ? showFrom : props.serviceDate
  // Shown separately below, so the main line is how it reads on the Sundays before.
  return date === eventDate ? '' : date
})
const previewLead = computed(() => announcementLead(result.value, previewDate.value))
// Only a one-day event on a Sunday has a bulletin of its own to say "Today" on.
const sameDayLead = computed(() => {
  const { eventDate, eventEndDate } = result.value
  if (!eventDate || (eventEndDate && eventEndDate !== eventDate)) return ''
  if (parse(eventDate).getDay() !== 0) return ''
  return announcementLead(result.value, eventDate) ?? ''
})

async function save() {
  saveError.value = validationMessage.value
  if (saveError.value) return
  saving.value = true
  try {
    const announcement = { ...result.value }
    if (section.value === 'announcements' && announcement.sortOrder === undefined) {
      const isNewHere = !props.announcement || isEventDated(props.announcement)
      if (isNewHere) announcement.sortOrder = nextSortOrder()
    }
    await announcementsStore.save(announcement)
    open.value = false
  } catch {
    saveError.value = `Not saved: ${announcementsStore.mutationError}`
  } finally {
    saving.value = false
  }
}

function nextSortOrder(): number {
  return Math.max(0, ...announcementsStore.announcements.map((a) => a.sortOrder ?? 0)) + 1
}

async function remove() {
  if (!props.announcement) return
  if (!(await confirmDialog.confirm('Delete this for good?', 'Delete'))) return
  try {
    await announcementsStore.remove(props.announcement.id)
    open.value = false
  } catch {
    saveError.value = `Not deleted: ${announcementsStore.mutationError}`
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="580" scrollable>
    <v-card>
      <v-card-title>{{ announcement ? 'Edit' : 'Add to Bulletin' }}</v-card-title>
      <v-card-text>
        <div id="announcement-section-label" class="section-label">Where does this go?</div>
        <div class="section-choice" role="radiogroup" aria-labelledby="announcement-section-label">
          <label
            v-for="option in sections"
            :key="option.value"
            class="section-option"
            :class="{ 'section-option--active': section === option.value }"
          >
            <input
              v-model="section"
              type="radio"
              name="announcement-section"
              :value="option.value"
              class="section-radio"
            />
            <strong>{{ option.title }}</strong>
            <span>{{ option.hint }}</span>
          </label>
        </div>

        <template v-if="section === 'upcoming'">
          <div class="field-row">
            <v-text-field
              v-model="draft.eventDate"
              type="date"
              label="Date"
              variant="outlined"
              density="compact"
              hide-details="auto"
              persistent-hint
              :hint="weekday(draft.eventDate)"
            />
            <v-text-field
              v-model="draft.eventEndDate"
              type="date"
              label="Through (optional)"
              variant="outlined"
              density="compact"
              clearable
              hide-details="auto"
              persistent-hint
              :hint="weekday(draft.eventEndDate)"
            />
          </div>
          <v-text-field
            v-model="draft.eventTime"
            label="Time (optional, e.g. 4:30pm or 1–6pm)"
            variant="outlined"
            density="compact"
            hide-details
            class="mb-4"
          />
        </template>
        <v-text-field
          v-else
          v-model="draft.topic"
          label="Topic (prints in bold)"
          variant="outlined"
          density="compact"
          hide-details
          class="mb-4"
        />

        <v-textarea
          v-model="draft.text"
          label="Text"
          variant="outlined"
          rows="3"
          auto-grow
          hide-details
          class="mb-4"
        />

        <v-text-field
          v-model="draft.showFrom"
          type="date"
          label="First Sunday to show it"
          variant="outlined"
          density="compact"
          clearable
          hide-details
        />
        <p v-if="endHint" class="end-hint">
          {{ endHint }}
          <button v-if="draft.showUntil" type="button" @click="draft.showUntil = undefined">
            Keep it on
          </button>
        </p>

        <div v-if="result.text" class="print-preview">
          <div class="print-preview-label">How it prints</div>
          <p v-if="previewDate">
            <strong v-if="previewLead">{{ previewLead }} – </strong>{{ result.text }}
          </p>
          <template v-if="sameDayLead">
            <div v-if="previewDate" class="print-preview-label">
              On the {{ monthDay(result.eventDate!) }} bulletin
            </div>
            <p>
              <strong>{{ sameDayLead }} – </strong>{{ result.text }}
            </p>
          </template>
        </div>

        <v-alert v-if="saveError" type="error" variant="tonal" density="compact" class="mt-4">
          {{ saveError }}
        </v-alert>
      </v-card-text>
      <v-card-actions>
        <v-btn v-if="announcement" variant="text" color="error" @click="remove">Delete</v-btn>
        <v-spacer />
        <v-btn variant="text" @click="open = false">Cancel</v-btn>
        <v-btn variant="flat" color="primary" :loading="saving" @click="save">Save</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.section-label {
  margin-bottom: 7px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 0.82rem;
}
.section-choice,
.field-row {
  display: flex;
  gap: 12px;
  margin-bottom: 18px;
}
.field-row {
  align-items: flex-start;
}
.section-choice > *,
.field-row > * {
  min-width: 0;
  flex: 1;
}
.section-option {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 10px 13px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 8px;
  cursor: pointer;
}
.section-option span {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 0.8rem;
}
.section-option--active {
  border-color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.12);
}
.section-option:focus-within {
  outline: 2px solid rgba(var(--v-theme-primary), 0.6);
  outline-offset: 1px;
}
/* Visually hidden, but still a real radio for the keyboard and screen readers. */
.section-radio {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}
.end-hint {
  margin: 7px 2px 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 0.8rem;
}
.end-hint button {
  margin-left: 4px;
  border: 0;
  background: none;
  color: rgb(var(--v-theme-primary));
  cursor: pointer;
  font: inherit;
  font-weight: 600;
}
/* Paper, whatever the app's own theme — it's showing the printed line. */
.print-preview {
  margin-top: 16px;
  padding: 11px 14px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  border-radius: 7px;
  background: #fff;
  color: #111;
  font-size: 0.88rem;
}
.print-preview p {
  margin: 0;
  white-space: pre-wrap;
}
.print-preview-label {
  color: #666;
  font-size: 0.7rem;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}
.print-preview p + .print-preview-label {
  margin-top: 9px;
  padding-top: 8px;
  border-top: 1px solid #ddd;
}
@media (max-width: 700px) {
  .field-row {
    flex-direction: column;
  }
}
</style>
