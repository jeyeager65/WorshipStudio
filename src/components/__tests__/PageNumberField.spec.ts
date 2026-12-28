import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import PageNumberField from '@/components/PageNumberField.vue'

const VTextField = {
  name: 'VTextField',
  props: ['modelValue'],
  emits: ['update:modelValue', 'blur'],
  template: '<input :value="modelValue" />',
}

describe('PageNumberField', () => {
  it('stores the bare number while leaving what was typed alone until the box is left', async () => {
    const wrapper = mount(PageNumberField, {
      props: {
        modelValue: undefined,
        'onUpdate:modelValue': (value: string | undefined) =>
          wrapper.setProps({ modelValue: value }),
      },
      global: { stubs: { VTextField } },
    })
    const box = wrapper.findComponent(VTextField)

    box.vm.$emit('update:modelValue', '(p. 611)')
    await nextTick()
    expect(wrapper.props('modelValue')).toBe('611')
    expect(box.props('modelValue')).toBe('(p. 611)')

    box.vm.$emit('blur')
    await nextTick()
    expect(box.props('modelValue')).toBe('611')
  })

  it('follows a different passage being selected', async () => {
    const wrapper = mount(PageNumberField, {
      props: { modelValue: '611' },
      global: { stubs: { VTextField } },
    })
    await wrapper.setProps({ modelValue: undefined })
    expect(wrapper.findComponent(VTextField).props('modelValue')).toBe('')
  })
})
