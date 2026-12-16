import { difficulties, isDifficulty, type Difficulty } from './game/game.ts';
import { button, el, write } from './world/dom.ts';
import { savePointName } from './world/harbor.ts';
import { recoveryInfo, damagedSave } from './world/storage.ts';
import type { World } from './world/types.ts';

export type MenuPage = 'title' | 'difficulty';
export type Screen = MenuPage | 'game';

export function createTitleMenu(navigate: (page: MenuPage) => void, resume: () => void, start: (difficulty: Difficulty) => void) {
  const root = el('start-screen');
  const menu = el('title-menu');
  const form = el<HTMLFormElement>('start-form');
  const continueButton = button('continue-game');
  const newButton = button('choose-game');
  const recoveryPanel = el('save-recovery');
  const download = button('export-damaged');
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
    const recovery = recoveryInfo(world);
    recoveryPanel.hidden = menu.hidden || !recovery;
    el('title-keys').hidden = menu.hidden;
    if (screen === 'difficulty') {
      if (changed) {
        form.reset();
        form.querySelector<HTMLInputElement>('input:checked')?.focus({preventScroll: true});
      }
      return;
    }
    const ship = recovery?.candidate?.ship ?? world.ship;
    continueButton.disabled = ship.phase === 'setup';
    newButton.disabled = false;
    write('continue-game', recovery?.source === 'backup' ? '恢复备份' : recovery?.source === 'island' ? '恢复旧友岛档' : '继续游戏');
    write('continue-detail', continueButton.disabled ? (recovery ? '未找到同一局的有效备份' : '暂无航程记录') :
      '存档点 · ' + (recovery?.place ?? savePointName(world)) + ' · ' + difficulties[ship.difficulty].name);
    if (recovery) {
      write('save-recovery-note', recovery.source ?
        '已找到同一局的' + (recovery.source === 'island' ? '旧友岛档' : '备份') + '。确认恢复后，将从「' + recovery.place + '」继续。' :
        '已保留现有记录。开始新游戏前需确认替换。');
      const original = damagedSave(world);
      download.hidden = original === null;
      download.onclick = () => {
        if (original === null) return;
        const link = document.createElement('a');
        const url = URL.createObjectURL(new Blob([original], {type:'application/octet-stream'}));
        link.href = url;
        link.download = '雾港引航-原始存档.txt';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
    } else download.onclick = null;
    if (changed) (continueButton.disabled ? newButton : continueButton).focus({preventScroll: true});
  };
}
