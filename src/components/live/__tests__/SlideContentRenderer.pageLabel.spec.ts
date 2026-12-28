import { beforeAll, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SlideContentRenderer from '@/components/live/SlideContentRenderer.vue'

describe('SlideContentRenderer page number', () => {
  beforeAll(() => {
    // Neither exists in jsdom, and the component uses both on mount.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    if (!document.fonts) {
      Object.defineProperty(document, 'fonts', {
        configurable: true,
        value: { addEventListener() {}, removeEventListener() {} },
      })
    }
  })

  const fullText = { itemLabel: 'John 8:12-32', subLabel: 'ESV', text: '12 Again Jesus spoke' }
  const referenceOnly = {
    itemLabel: 'John 8:12-32',
    subLabel: 'Reference Only',
    text: '',
    bibleProgress: 0.8,
    wayfindingBooks: [
      { name: 'Luke', distance: -1 },
      { name: 'Acts', distance: 1 },
    ],
  }

  it('joins the reference in the header of a full-text slide', () => {
    const wrapper = mount(SlideContentRenderer, {
      props: { content: { ...fullText, pageLabel: 'Page 894' } },
    })
    expect(wrapper.find('.slide-header').text()).toBe('John 8:12-32 · Page 894')
    expect(wrapper.find('.slide-footer').text()).toBe('ESV')
  })

  it('sits in the progress bar panel on a reference-only slide', () => {
    const wrapper = mount(SlideContentRenderer, {
      props: { content: { ...referenceOnly, pageLabel: 'Page 894' } },
    })
    expect(wrapper.find('.wayfinding-progress-labels .wayfinding-page').text()).toBe('Page 894')
    expect(wrapper.find('.wayfinding-reference').text()).toBe('John 8:12-32')
  })

  it('leaves both alone without one', () => {
    expect(
      mount(SlideContentRenderer, { props: { content: fullText } })
        .find('.slide-header')
        .text(),
    ).toBe('John 8:12-32')
    expect(
      mount(SlideContentRenderer, { props: { content: referenceOnly } })
        .find('.wayfinding-page')
        .exists(),
    ).toBe(false)
  })
})
