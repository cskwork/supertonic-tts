import assert from 'node:assert/strict';
import { test } from 'node:test';

// Just enough DOM to build the rows and press their buttons.
class FakeNode {
  constructor(tag) { Object.assign(this, { tag, children: [], attributes: {}, dataset: {}, handlers: {} }); }
  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name === 'data-voice-id') this.dataset.voiceId = value;
  }
  addEventListener(type, handler) { this.handlers[type] = handler; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  querySelector(selector) {
    for (const child of this.children) {
      if (!(child instanceof FakeNode)) continue;
      const matches = selector.startsWith('.')
        ? child.attributes.class?.split(' ').includes(selector.slice(1))
        : child.tag === selector;
      const found = matches ? child : child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
}
globalThis.document = {
  createElement: (tag) => new FakeNode(tag),
  createElementNS: (_, tag) => new FakeNode(tag)
};
const { createVoicePicker } = await import('../app/ui/voice-picker.js');

test('the voice that was listened to is the one that is used', () => {
  const root = new FakeNode('div');
  const selected = [];
  const previewed = [];
  const picker = createVoicePicker(root, {
    onSelect: (voiceId) => { selected.push(voiceId); picker.update({ voiceId }); },
    onPreview: (voiceId) => previewed.push(voiceId)
  });
  picker.update({ voiceId: 'F1' });
  picker.render();
  const row = (id) => root.children.find((node) => node.dataset.voiceId === id);
  const press = (id) => row(id).querySelector('.voice-preview').handlers.click();

  press('F2');
  assert.deepEqual([selected, previewed], [['F2'], ['F2']]);
  assert.equal(row('F2').querySelector('input').checked, true);
  assert.equal(row('F1').querySelector('input').checked, false);

  // Another voice chosen while the sample plays survives stopping the sample.
  picker.update({ voiceId: 'M1', preview: { voiceId: 'F2', phase: 'playing' } });
  press('F2');
  assert.deepEqual([selected, previewed], [['F2'], ['F2', 'F2']]);
});
