import assert from 'node:assert/strict';
import test from 'node:test';
import { usesNativeControl } from '../src/platform/game-keyboard.ts';

function stroke(code: string, key = code, modifiers: Partial<KeyboardEvent> = {}) {
  return { code, key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...modifiers };
}

test('game controls suppress browser commands even while naming a marker or choosing equipment', () => {
  const shortcuts = [
    stroke('F5'), stroke('KeyR', 'r', { ctrlKey: true }), stroke('KeyR', 'R', { metaKey: true, shiftKey: true }),
    stroke('KeyF', 'f', { metaKey: true }), stroke('KeyP', 'p', { ctrlKey: true }),
    stroke('Digit2', '2', { metaKey: true }), stroke('Equal', '+', { ctrlKey: true }),
    stroke('PageDown', 'PageDown', { ctrlKey: true }), stroke('Delete', 'Delete', { ctrlKey: true, shiftKey: true }),
  ];
  for (const event of shortcuts) {
    for (const focus of ['scene', 'button', 'text', 'select'] as const) {
      assert.equal(usesNativeControl(event, focus, true), false, event.code + ' on ' + focus);
    }
  }
});

test('editing, picking options and reading a panel retain their native keyboard actions', () => {
  const editing = [
    stroke('KeyR', 'r'), stroke('Backspace'), stroke('ArrowLeft', 'ArrowLeft', { shiftKey: true }),
    stroke('KeyA', 'a', { ctrlKey: true }), stroke('KeyV', 'v', { metaKey: true }),
    stroke('', 'Z', { metaKey: true, shiftKey: true }),
  ];
  for (const event of editing) {
    assert.ok(usesNativeControl(event, 'text', true), event.code || event.key);
  }
  assert.ok(usesNativeControl(stroke('Digit2', '2'), 'select', true));
  assert.ok(usesNativeControl(stroke('ArrowDown'), 'choice', true));
  assert.ok(usesNativeControl(stroke('Space', ' '), 'button', false));
  assert.ok(usesNativeControl(stroke('PageDown'), 'button', true));
  assert.equal(usesNativeControl(stroke('PageDown'), 'scene', false), false);
  assert.ok(usesNativeControl(stroke('Tab', 'Tab', { shiftKey: true }), 'scene', false));
});
