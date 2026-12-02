import { difficulties, isDifficulty, type Difficulty } from './game/game.ts';
import { button, el, write } from './world/dom.ts';
import { savePointName } from './world/harbor.ts';
import type { World } from './world/types.ts';

export type MenuPage = 'title' | 'difficulty';
export type Screen = MenuPage | 'game';

export function createTitleMenu(navigate: (page: MenuPage) => void, resume: () => void, start: (difficulty: Difficulty) => void) {
  const root = el('start-screen');
  const menu = el('title-menu');
  const form = el<HTMLFormElement>('start-form');
  const continueButton = button('continue-game');
  const newButton = button('choose-game');
  let displayed: Screen | undefined;

  continueButton.onclick = resume;
  newButton.onclick = () => navigate('difficulty');
  button('setup-back').onclick = () => navigate('title');
  form.onsubmit = event => {
    event.preventDefault();
    const difficulty = new FormData(form).get('difficulty');
    if (isDifficulty(difficulty)) start(difficulty);
  };
  root.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (displayed === 'difficulty' && event.key === 'Escape') {
      event.preventDefault();
      navigate('title');
    } else if (displayed === 'title' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      const next = continueButton.disabled || document.activeElement === continueButton ? newButton : continueButton;
      next.focus();
    }
  });

  return function render(screen: Screen, world: World) {
    const changed = screen !== displayed;
    displayed = screen;
    root.hidden = screen === 'game';
    if (root.hidden) return;

    root.dataset.page = screen;
    menu.hidden = screen !== 'title';
    form.hidden = screen !== 'difficulty';
    el('title-keys').hidden = menu.hidden;
    if (screen === 'difficulty') {
      if (changed) {
        form.reset();
        form.querySelector<HTMLInputElement>('input:checked')?.focus({preventScroll: true});
      }
      return;
    }
    const ship = world.ship;
    continueButton.disabled = ship.phase === 'setup';
    newButton.disabled = false;
    write('continue-detail', continueButton.disabled ? '暂无航程记录' : '存档点 · ' + savePointName(world) + ' · ' + difficulties[ship.difficulty].name);
    if (changed) (continueButton.disabled ? newButton : continueButton).focus({preventScroll: true});
  };
}
