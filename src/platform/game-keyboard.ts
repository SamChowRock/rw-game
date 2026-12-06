type KeyFocus = 'text' | 'select' | 'choice' | 'button' | 'scene';
type KeyStroke = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;
const caretKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
const navigationKeys = [...caretKeys, 'PageUp', 'PageDown'];
const editKeys = [...navigationKeys, 'Backspace', 'Delete', 'Insert'];

function keyCode(event: KeyStroke) {
  if (event.code && event.code !== 'Unidentified') return event.code;
  if (/^[a-z]$/i.test(event.key)) return 'Key' + event.key.toUpperCase();
  return event.key === ' ' ? 'Space' : event.key;
}

function keyFocus(target: HTMLElement | null): KeyFocus {
  // Vimium passes letters through to a focused textarea, even when it listens before the game.
  if (target instanceof HTMLTextAreaElement) return target.classList.contains('game-keys') ? 'scene' : 'text';
  if (target?.isContentEditable) return 'text';
  if (target instanceof HTMLInputElement) {
    return ['text', 'search', 'url', 'tel', 'email', 'password', 'number'].includes(target.type) ? 'text' : 'choice';
  }
  if (target instanceof HTMLSelectElement) return 'select';
  return target?.closest('button, summary, a[href]') ? 'button' : 'scene';
}

export function usesNativeControl(event: KeyStroke, focus: KeyFocus, inPanel: boolean) {
  const code = keyCode(event);
  if (event.altKey) {
    if (event.ctrlKey || event.metaKey) return false;
    if (focus === 'select' && (code === 'ArrowDown' || code === 'ArrowUp')) return true;
    return focus === 'text' && navigator.platform.startsWith('Mac') &&
      (event.key.length === 1 || event.key === 'Dead' || caretKeys.includes(code) || code === 'Backspace');
  }
  if (event.ctrlKey || event.metaKey) {
    if (focus !== 'text' || event.ctrlKey && event.metaKey) return false;
    if (caretKeys.includes(code)) return true;
    const editing = event.shiftKey ? ['KeyV', 'KeyZ'] :
      ['KeyA', 'KeyC', 'KeyV', 'KeyX', 'KeyY', 'KeyZ', 'Backspace', 'Delete', 'Insert'];
    return editing.includes(code);
  }
  if (code === 'Tab' || code === 'Escape' && !event.shiftKey) return true;
  const enter = code === 'Enter' || code === 'NumpadEnter';
  if (focus === 'text' || focus === 'select') return enter || event.key.length === 1 || event.key === 'Dead' ||
    editKeys.includes(code) || focus === 'select' && code === 'F4';
  if ((focus === 'button' || focus === 'choice') && (enter || code === 'Space')) return true;
  if (focus === 'choice' && navigationKeys.includes(code)) return true;
  return inPanel && (navigationKeys.includes(code) || code === 'Space');
}

export function bindGameKeyboard(
  isPlaying: () => boolean,
  press: (code: string, target: HTMLElement | null, shiftKey: boolean) => boolean,
  release: (code: string) => void,
) {
  const claimed = new Set<string>();
  window.addEventListener('keydown', event => {
    const code = keyCode(event);
    if (!event.repeat) claimed.delete(code);
    if (!isPlaying() || event.defaultPrevented || event.isComposing || event.key === 'Process') return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    const focus = keyFocus(target);
    const altGraph = event.getModifierState('AltGraph');
    if (altGraph && focus === 'text') return;
    const browserModifier = event.altKey || event.ctrlKey || event.metaKey || altGraph;
    // A held action can open a dialog. Its repeats and keyup still belong to the original press.
    if (!claimed.has(code)) {
      const handled = !browserModifier && focus !== 'text' && !event.repeat && press(code, target, event.shiftKey);
      if (!handled && usesNativeControl(event, focus, !!target?.closest('#station-panel, dialog'))) return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    claimed.add(code);
  }, { capture: true });
  window.addEventListener('keyup', event => {
    const code = keyCode(event);
    release(code);
    if (!claimed.delete(code)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true });
  window.addEventListener('blur', () => claimed.clear());
}
