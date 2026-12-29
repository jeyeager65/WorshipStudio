<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { VueDraggable } from 'vue-draggable-plus'
import { useAnnouncementsStore } from '@/stores/announcements'
import { useConfirmDialogStore } from '@/stores/confirmDialog'
import { useServicesStore } from '@/stores/services'
import { useServiceTypesStore } from '@/stores/serviceTypes'
import AsyncLoadState from '@/components/AsyncLoadState.vue'
import AnnouncementDialog from '@/components/bulletin/AnnouncementDialog.vue'
import type { Announcement } from '@/models/announcement'
import {
  announcementPlacement,
  isEventDated,
  laterSundays,
  splitForBulletin,
  type AnnouncementPlacement,
} from '@/utils/announcementVisibility'
import { announcementLead } from '@/utils/bulletinPage2'
import { addCalendarDays, localCalendarDate, sundayOnOrAfter } from '@/utils/calendarDate'
import { returnPath, routeWithReturnTo } from '@/utils/returnNavigation'

const route = useRoute()
const router = useRouter()
const announcementsStore = useAnnouncementsStore()
const confirmDialog = useConfirmDialogStore()
const servicesStore = useServicesStore()
const serviceTypesStore = useServiceTypesStore()

onMounted(() => {
  void announcementsStore.load()
  if (!servicesStore.loaded) void servicesStore.load()
  if (!serviceTypesStore.loaded) void serviceTypesStore.load()
})

// The bulletin being worked on. In the address rather than local state so coming back from the
// Bulletin page returns to the same one — and so that page can link here for a service that isn't
// on a Sunday, which the arrows alone would never land on.
const nextSunday = sundayOnOrAfter(localCalendarDate())
const serviceDate = computed(() => {
  const value = route.query.date
  const valid =
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(new Date(`${value}T00:00:00`).getTime())
  return valid ? value : nextSunday
})
function goTo(date: string) {
  void router.replace({ query: { ...route.query, date } })
}
function goToPrevious() {
  goTo(addCalendarDays(sundayOnOrAfter(serviceDate.value), -7))
}
function goToNext() {
  goTo(sundayOnOrAfter(addCalendarDays(serviceDate.value, 1)))
}

function formatDate(date: string, options: Intl.DateTimeFormatOptions = {}): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    ...options,
  })
}
// The year only when it isn't the bulletin's own.
function shortDate(date: string): string {
  const sameYear = date.slice(0, 4) === serviceDate.value.slice(0, 4)
  return formatDate(date, sameYear ? {} : { year: 'numeric' })
}

const onBulletin = computed(() =>
  splitForBulletin(announcementsStore.announcements, serviceDate.value),
)
const general = computed({
  get: () => onBulletin.value.general,
  set: (ordered: Announcement[]) => {
    announcementsStore.reorder(ordered).catch(() => {
      // The store keeps the message, which the alert below shows.
    })
  },
})

function placed(placement: AnnouncementPlacement): Announcement[] {
  return announcementsStore.announcements.filter(
    (a) => announcementPlacement(a, serviceDate.value) === placement,
  )
}
const startsLater = computed(() =>
  placed('later').sort((a, b) => (a.showFrom ?? '').localeCompare(b.showFrom ?? '')),
)
const takenOff = computed(() =>
  placed('taken-off').sort((a, b) => (b.showUntil ?? '').localeCompare(a.showUntil ?? '')),
)

const SHORT_LIST = 3
const showAllLater = ref(false)
const showAllTakenOff = ref(false)
const shownLater = computed(() =>
  showAllLater.value ? startsLater.value : startsLater.value.slice(0, SHORT_LIST),
)
const shownTakenOff = computed(() =>
  showAllTakenOff.value ? takenOff.value : takenOff.value.slice(0, SHORT_LIST),
)

function lead(a: Announcement): string | undefined {
  return announcementLead(a, serviceDate.value)
}
// showUntil is the last day on; people think in terms of the day it was taken off.
function offFrom(a: Announcement): string {
  return shortDate(addCalendarDays(a.showUntil!, 1))
}
function stayNote(a: Announcement): string {
  if (a.showUntil) return `Off from ${offFrom(a)}`
  if (a.eventDate) return `Drops off after ${shortDate(a.eventEndDate || a.eventDate)}`
  if (a.showFrom && a.showFrom < serviceDate.value) {
    return `On since ${shortDate(a.showFrom)} · stays until you take it off`
  }
  return 'Stays until you take it off'
}

const servicesThatDay = computed(() =>
  servicesStore.services.filter((service) => service.date === serviceDate.value),
)
function serviceName(serviceTypeId: string): string {
  return serviceTypesStore.serviceTypes.find((t) => t.id === serviceTypeId)?.name ?? serviceTypeId
}
function bulletinRoute(serviceId: string) {
  return routeWithReturnTo(`/service/${serviceId}/bulletin`, route.fullPath)
}

// Set when this page was opened from a service's bulletin. It stays put while looking at other
// Sundays; Open Bulletin is only offered alongside it for those, since on the original date it
// would be a second button to the same place.
const backToBulletin = computed(() => returnPath(route.query.returnTo, ''))
const offersOpenBulletin = computed(
  () =>
    !servicesThatDay.value.some((service) =>
      backToBulletin.value.startsWith(`/service/${service.id}/bulletin`),
    ),
)

const dialogOpen = ref(false)
const editing = ref<Announcement>()
function openAdd() {
  editing.value = undefined
  dialogOpen.value = true
}
function openEdit(announcement: Announcement) {
  editing.value = announcement
  dialogOpen.value = true
}

async function update(announcement: Announcement, changes: Partial<Announcement>) {
  try {
    await announcementsStore.save({ ...announcement, ...changes })
  } catch {
    // The store keeps the message, which the alert below shows.
  }
}
function takeOff(announcement: Announcement) {
  return update(announcement, { showUntil: addCalendarDays(serviceDate.value, -1) })
}
// "Not on this one" often means "too early" for an event, so the Sundays it could wait for are
// offered next to taking it off altogether.
const LATER_CHOICES = 4
function laterChoices(announcement: Announcement) {
  const sundays = laterSundays(announcement, serviceDate.value)
  return { sundays: sundays.slice(0, LATER_CHOICES), hasMore: sundays.length > LATER_CHOICES }
}
function showLater(announcement: Announcement, sunday: string) {
  return update(announcement, { showFrom: sunday, showUntil: undefined })
}
function putBack(announcement: Announcement) {
  // Clears the first Sunday too when that's still ahead, or it would only move to Starts later.
  const { showFrom } = announcement
  return update(announcement, {
    showUntil: undefined,
    showFrom: showFrom && showFrom > serviceDate.value ? serviceDate.value : showFrom,
  })
}
function showNow(announcement: Announcement) {
  return update(announcement, { showFrom: serviceDate.value })
}

async function remove(announcement: Announcement) {
  const name = lead(announcement) || announcement.text
  const label = name.length > 60 ? `${name.slice(0, 60)}…` : name
  const message = `Delete "${label}" for good?`
  if (!(await confirmDialog.confirm(message, 'Delete'))) return
  try {
    await announcementsStore.remove(announcement.id)
  } catch {
    // The store keeps the message, which the alert below shows.
  }
}
</script>

<template>
  <main class="announcements-page app-page">
    <header class="announcements-hero app-page-hero">
      <div class="page-eyebrow">Bulletin</div>
      <h1>Upcoming &amp; Announcements</h1>
      <p>
        What prints on the bulletin's second page, one Sunday at a time — separate from Slide
        Library announcement slides, since print entries usually say more than an on-screen slide
        does.
      </p>
    </header>

    <!-- Outside the hero, which is hidden on small screens. -->
    <div class="announcements-toolbar">
      <div class="date-stepper">
        <v-btn
          icon="mdi-chevron-left"
          variant="text"
          density="comfortable"
          aria-label="Previous Sunday"
          @click="goToPrevious"
        />
        <div class="date-current" aria-live="polite">
          <h2>{{ formatDate(serviceDate, { weekday: 'long', year: 'numeric' }) }}</h2>
          <span v-if="serviceDate === nextSunday">Next Sunday</span>
          <button v-else type="button" @click="goTo(nextSunday)">Go to next Sunday</button>
        </div>
        <v-btn
          icon="mdi-chevron-right"
          variant="text"
          density="comfortable"
          aria-label="Next Sunday"
          @click="goToNext"
        />
      </div>
      <div class="toolbar-actions">
        <v-btn
          v-if="backToBulletin"
          variant="tonal"
          prepend-icon="mdi-chevron-left"
          :to="backToBulletin"
        >
          Back to Bulletin
        </v-btn>
        <span v-if="servicesStore.loaded && !servicesThatDay.length" class="no-service">
          No service planned yet
        </span>
        <v-btn
          v-else-if="offersOpenBulletin && servicesThatDay.length === 1"
          variant="tonal"
          prepend-icon="mdi-printer-outline"
          :to="bulletinRoute(servicesThatDay[0]!.id)"
        >
          Open Bulletin
        </v-btn>
        <v-menu v-else-if="offersOpenBulletin && servicesThatDay.length > 1">
          <template #activator="{ props: menuProps }">
            <v-btn
              v-bind="menuProps"
              variant="tonal"
              prepend-icon="mdi-printer-outline"
              append-icon="mdi-menu-down"
            >
              Open Bulletin
            </v-btn>
          </template>
          <v-list density="compact">
            <v-list-item
              v-for="service in servicesThatDay"
              :key="service.id"
              :title="serviceName(service.serviceTypeId)"
              :to="bulletinRoute(service.id)"
            />
          </v-list>
        </v-menu>
        <v-btn variant="flat" color="primary" prepend-icon="mdi-plus" @click="openAdd">Add</v-btn>
      </div>
    </div>

    <AsyncLoadState
      v-if="!announcementsStore.loaded"
      :loading="announcementsStore.loading"
      :error="announcementsStore.loadError"
      label="announcements"
      @retry="announcementsStore.load"
    />
    <div v-else class="announcements-scroll app-page-scroll">
      <v-alert
        v-if="announcementsStore.mutationError && !dialogOpen"
        type="error"
        variant="tonal"
        closable
        class="mb-4"
        @click:close="announcementsStore.clearMutationError"
      >
        Changes were not saved: {{ announcementsStore.mutationError }}
      </v-alert>

      <div class="announcements-columns">
        <section class="column" aria-labelledby="on-bulletin-heading">
          <h2 id="on-bulletin-heading" class="column-heading">On this bulletin</h2>

          <div class="panel" data-section="upcoming">
            <header class="panel-heading">
              <h3>Upcoming</h3>
              <span v-if="onBulletin.upcoming.length > 1">In date order</span>
            </header>
            <article v-for="a in onBulletin.upcoming" :key="a.id" class="entry">
              <div class="entry-body">
                <p class="entry-text">
                  <strong>{{ lead(a) }} – </strong>{{ a.text }}
                </p>
                <p class="entry-note">{{ stayNote(a) }}</p>
              </div>
              <div class="entry-actions">
                <v-btn
                  icon="mdi-pencil-outline"
                  variant="text"
                  size="small"
                  aria-label="Edit"
                  @click="openEdit(a)"
                />
                <v-menu v-if="laterChoices(a).sundays.length" location="bottom end">
                  <template #activator="{ props: menuProps }">
                    <v-btn
                      v-bind="menuProps"
                      variant="text"
                      size="small"
                      color="primary"
                      append-icon="mdi-menu-down"
                    >
                      Take off
                    </v-btn>
                  </template>
                  <v-list density="compact">
                    <v-list-item
                      v-for="sunday in laterChoices(a).sundays"
                      :key="sunday"
                      :title="`Until ${shortDate(sunday)}`"
                      @click="showLater(a, sunday)"
                    />
                    <v-list-item
                      v-if="laterChoices(a).hasMore"
                      title="Until another Sunday…"
                      @click="openEdit(a)"
                    />
                    <v-divider class="my-1" />
                    <v-list-item title="Until I put it back" @click="takeOff(a)" />
                  </v-list>
                </v-menu>
                <v-btn v-else variant="text" size="small" color="primary" @click="takeOff(a)">
                  Take off
                </v-btn>
              </div>
            </article>
            <p v-if="!onBulletin.upcoming.length" class="panel-empty">No upcoming events.</p>
          </div>

          <div class="panel" data-section="announcements">
            <header class="panel-heading">
              <h3>Announcements</h3>
              <span v-if="general.length > 1">Drag to reorder</span>
            </header>
            <VueDraggable v-model="general" handle=".entry-grip" :animation="150">
              <article v-for="a in general" :key="a.id" class="entry">
                <v-icon
                  v-if="general.length > 1"
                  icon="mdi-drag"
                  size="20"
                  class="entry-grip"
                  aria-hidden="true"
                />
                <div class="entry-body">
                  <p class="entry-text">
                    <strong v-if="lead(a)">{{ lead(a) }} – </strong>{{ a.text }}
                  </p>
                  <p class="entry-note">{{ stayNote(a) }}</p>
                </div>
                <div class="entry-actions">
                  <v-btn
                    icon="mdi-pencil-outline"
                    variant="text"
                    size="small"
                    aria-label="Edit"
                    @click="openEdit(a)"
                  />
                  <v-btn variant="text" size="small" color="primary" @click="takeOff(a)">
                    Take off
                  </v-btn>
                </div>
              </article>
            </VueDraggable>
            <p v-if="!general.length" class="panel-empty">No announcements.</p>
          </div>
        </section>

        <section class="column" aria-labelledby="not-on-bulletin-heading">
          <h2 id="not-on-bulletin-heading" class="column-heading">Not on this bulletin</h2>

          <div class="panel" data-section="later">
            <header class="panel-heading"><h3>Starts later</h3></header>
            <article v-for="a in shownLater" :key="a.id" class="entry entry--compact">
              <button type="button" class="entry-body entry-open" @click="openEdit(a)">
                <span class="entry-text">
                  <strong v-if="lead(a)">{{ lead(a) }} – </strong>{{ a.text }}
                </span>
                <span class="entry-note">Shows from {{ shortDate(a.showFrom!) }}</span>
              </button>
              <v-btn variant="text" size="small" color="primary" @click="showNow(a)">
                Show now
              </v-btn>
            </article>
            <p v-if="!startsLater.length" class="panel-empty">
              Nothing waiting for a later Sunday.
            </p>
            <button
              v-if="startsLater.length > SHORT_LIST"
              type="button"
              class="panel-more"
              @click="showAllLater = !showAllLater"
            >
              {{ showAllLater ? 'Show fewer' : `Show all ${startsLater.length}` }}
            </button>
          </div>

          <div class="panel" data-section="taken-off">
            <header class="panel-heading"><h3>Taken off</h3></header>
            <article v-for="a in shownTakenOff" :key="a.id" class="entry entry--compact">
              <button type="button" class="entry-body entry-open" @click="openEdit(a)">
                <span class="entry-text">
                  <strong v-if="lead(a)">{{ lead(a) }}{{ isEventDated(a) ? ' – ' : '' }}</strong>
                  <template v-if="isEventDated(a) || !lead(a)">{{ a.text }}</template>
                </span>
                <span class="entry-note">Off since {{ offFrom(a) }}</span>
              </button>
              <v-btn variant="text" size="small" color="primary" @click="putBack(a)">
                Put back
              </v-btn>
              <v-btn
                icon="mdi-delete-outline"
                variant="text"
                size="x-small"
                aria-label="Delete"
                @click="remove(a)"
              />
            </article>
            <p v-if="!takenOff.length" class="panel-empty">
              Anything you take off waits here in case you want it back.
            </p>
            <button
              v-if="takenOff.length > SHORT_LIST"
              type="button"
              class="panel-more"
              @click="showAllTakenOff = !showAllTakenOff"
            >
              {{ showAllTakenOff ? 'Show fewer' : `Show all ${takenOff.length}` }}
            </button>
          </div>
        </section>
      </div>
    </div>

    <AnnouncementDialog v-model="dialogOpen" :announcement="editing" :service-date="serviceDate" />
  </main>
</template>

<style scoped>
.announcements-page {
  padding: 24px clamp(24px, 3vw, 48px);
  background:
    radial-gradient(circle at 24% 0, rgba(var(--v-theme-rose), 0.055), transparent 420px),
    rgb(var(--v-theme-background));
}
/* width: 100% because the page is a flex column (.app-page) — auto side margins on a flex item
   shrink it to its content width instead of filling the line. */
.announcements-hero,
.announcements-toolbar,
.announcements-scroll {
  width: 100%;
  max-width: 1240px;
  margin-right: auto;
  margin-left: auto;
}
.announcements-hero,
.announcements-toolbar,
.panel {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 11px;
  background: rgba(var(--v-theme-surface), 0.76);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.08);
}
.announcements-hero {
  margin-bottom: 18px;
  padding: 22px 28px 24px;
}
.page-eyebrow {
  margin-bottom: 4px;
  color: rgb(var(--v-theme-rose));
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}
.announcements-hero h1 {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.95);
  font-size: 1.75rem;
  font-weight: 680;
  letter-spacing: -0.025em;
  line-height: 1.15;
}
.announcements-hero p {
  max-width: 660px;
  margin: 9px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 0.84rem;
  line-height: 1.5;
}
.announcements-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 20px;
  margin-bottom: 18px;
  padding: 10px 18px 10px 10px;
}
.date-stepper,
.toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 9px;
}
.date-current {
  min-width: 250px;
  text-align: center;
}
.date-current h2 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 680;
}
.date-current span,
.no-service {
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 0.78rem;
}
.date-current button,
.panel-more {
  border: 0;
  background: none;
  color: rgb(var(--v-theme-primary));
  cursor: pointer;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 600;
}
.announcements-columns {
  display: grid;
  align-items: start;
  gap: 18px;
  grid-template-columns: minmax(0, 1fr) 370px;
}
.column {
  display: grid;
  min-width: 0;
  gap: 14px;
}
.column-heading {
  margin: 0 2px;
  font-size: 1.05rem;
  font-weight: 680;
}
.panel {
  overflow: hidden;
}
.panel-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 12px 16px;
}
.panel-heading h3 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 680;
}
.panel-heading span,
.panel-empty,
.entry-note {
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 0.78rem;
}
.entry,
.panel-empty {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.07);
}
.panel-empty {
  margin: 0;
  padding: 13px 16px;
}
.entry {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 10px 12px 16px;
}
.entry-grip {
  margin-top: 1px;
  color: rgba(var(--v-theme-on-surface), 0.45);
  cursor: grab;
  touch-action: none;
}
.entry-body {
  min-width: 0;
  flex: 1;
}
.entry-text {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.9);
  font-size: 0.92rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
  white-space: pre-line;
}
.entry-note {
  margin: 4px 0 0;
}
.entry-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
}
/* Wide enough for the menu arrow, so the pencils line up whether or not a row has one. */
.entry-actions > .v-btn:last-child {
  min-width: 114px;
  justify-content: flex-start;
}
.entry--compact {
  align-items: center;
  gap: 2px;
  padding: 10px 6px 10px 16px;
}
.entry-open {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: left;
}
.entry-open:hover .entry-text {
  text-decoration: underline;
}
.entry--compact .entry-text {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  font-size: 0.86rem;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}
.entry--compact .entry-note {
  display: block;
  margin-top: 2px;
}
.panel-more {
  width: 100%;
  padding: 10px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.07);
}
/* 900px = the shared "compact" breakpoint (see assets/base.css). */
@media (max-width: 900px) {
  .announcements-columns {
    grid-template-columns: minmax(0, 1fr);
  }
}
/* 700px = the shared "phone" breakpoint (see assets/base.css). */
@media (max-width: 700px) {
  .announcements-page {
    padding: 10px;
  }
  .announcements-toolbar {
    margin-bottom: 12px;
    padding: 8px;
  }
  .date-stepper {
    width: 100%;
    justify-content: space-between;
  }
  .date-current {
    min-width: 0;
  }
  .toolbar-actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
