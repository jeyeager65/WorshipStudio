import { beforeAll, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import SongSlidePreview from '@/components/songs/SongSlidePreview.vue'
import type { SongBlock } from '@/models/song'

const blocks: SongBlock[] = [
  { id: 'v1', label: 'Verse 1', text: 'First verse' },
  { id: 'v2', label: 'Verse 2', text: 'Second verse' },
]

function mountPreview(props: { selectedId?: string; longLines?: Map<string, string[]> } = {}) {
  return mount(SongSlidePreview, {
    props: {
      title: 'A Song',
      blocks,
      slideSize: { width: 1920, height: 1080 },
      contentFor: (block: SongBlock) => ({
        itemLabel: 'A Song',
        subLabel: block.label,
        text: block.text,
      }),
      longLines: new Map(),
      ...props,
    },
    global: {
      plugins: [createVuetify()],
      stubs: {
        SongSlideThumb: {
          props: ['content'],
          template: '<div class="thumb">{{ content.text }}</div>',
        },
        VBtn: { template: '<button><slot /></button>' },
        VChip: { template: '<span class="chip"><slot /></span>' },
        VDialog: true,
      },
    },
  })
}

describe('SongSlidePreview', () => {
  beforeAll(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
  })

  it('shows the selected block', () => {
    expect(mountPreview({ selectedId: 'v2' }).find('.thumb').text()).toBe('Second verse')
  })

  it('falls back to the first block when the selected one was removed', () => {
    expect(mountPreview({ selectedId: 'gone' }).find('.thumb').text()).toBe('First verse')
  })

  it('steps to the next block', async () => {
    const wrapper = mountPreview({ selectedId: 'v1' })
    await wrapper.find('[aria-label="Next slide"]').trigger('click')
    expect(wrapper.emitted('select')).toEqual([['v2']])
  })

  it('marks only a block with a line that is too long', () => {
    const longLines = new Map([['v2', ['Second verse']]])
    expect(mountPreview({ selectedId: 'v1', longLines }).find('.chip').exists()).toBe(false)
    expect(mountPreview({ selectedId: 'v2', longLines }).find('.chip').text()).toBe('Text is small')
  })
})
