import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getAdapter } from '@/adapters'
import { useAsyncStoreState } from '@/composables/useAsyncStoreState'
import type { Announcement } from '@/models/announcement'
import { withoutBlankFields } from '@/utils/announcementVisibility'

export const useAnnouncementsStore = defineStore('announcements', () => {
  const announcements = ref<Announcement[]>([])
  const asyncState = useAsyncStoreState('announcements')

  async function load() {
    return asyncState.runLoad(async () => {
      announcements.value = await getAdapter().announcements.list()
    })
  }

  async function save(announcement: Announcement) {
    await asyncState.runMutation(() =>
      getAdapter().announcements.save(withoutBlankFields(announcement)),
    )
    await load()
  }

  /** Saves `ordered` (the Announcements section, in its new order) with matching positions. Shown
   *  straight away so a dragged row doesn't spring back while it saves. */
  async function reorder(ordered: Announcement[]) {
    const changed = ordered
      .map((announcement, index) => ({ announcement, sortOrder: index + 1 }))
      .filter(({ announcement, sortOrder }) => announcement.sortOrder !== sortOrder)
      .map(({ announcement, sortOrder }) => ({ ...announcement, sortOrder }))
    if (!changed.length) return
    const byId = new Map(changed.map((announcement) => [announcement.id, announcement]))
    announcements.value = announcements.value.map((a) => byId.get(a.id) ?? a)
    try {
      await asyncState.runMutation(async () => {
        for (const announcement of changed) {
          await getAdapter().announcements.save(withoutBlankFields(announcement))
        }
      })
    } finally {
      await load()
    }
  }

  async function remove(id: string) {
    await asyncState.runMutation(() => getAdapter().announcements.delete(id))
    await load()
  }

  return { announcements, ...asyncState, load, save, reorder, remove }
})
