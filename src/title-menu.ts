import { difficulties, isDifficulty, type Difficulty } from './game/game.ts';
import { button, el, write } from './world/dom.ts';
import { savePointName } from './world/harbor.ts';
import { clockText } from './world/logbook.ts';
import { recoveryInfo, damagedSave, exportWorld, previewWorld } from './world/storage.ts';
import type { World } from './world/types.ts';

export type MenuPage = 'title' | 'difficulty';
export type Screen = MenuPage | 'game';

function downloadFile(raw: string, name: string, type: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([raw], {type}));
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function summary(w: World) {
  const time = w.progress.playtime;
  return savePointName(w) + ' · ' + difficulties[w.ship.difficulty].name +
    ' · ' + w.ship.coins + ' 金币' + (time ? ' · ' + clockText(time.totalMs) : '');
}

export function openSaveManager(point: World, writable: boolean, confirmImport: (raw: string, summary: string) => void) {
  const dialog = el<HTMLDialogElement>('save-dialog');
  const picker = el<HTMLInputElement>('save-file');
  const canExport = !!savePointName(point);
  write('save-summary', canExport ? summary(point) : recoveryInfo(point) ? '请先恢复存档再导出。' : '暂无航程记录');
  write('save-feedback', writable ? '' : '本地存储不可用，暂时无法导入。');
  button('export-save').disabled = !canExport;
  button('export-save').onclick = () => {
    const raw = exportWorld(point);
    if (raw) downloadFile(raw, '雾港引航-存档.json', 'application/json');
    else write('save-feedback', '无法导出当前存档。');
  };
  button('import-save').disabled = !writable;
  button('import-save').onclick = () => {
    picker.value = '';
    picker.click();
  };
  picker.onchange = async () => {
    const file = picker.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      write('save-feedback', '文件过大，请选择游戏导出的 JSON 存档。');
      return;
    }
    const raw = await file.text().catch(() => '');
    if (!dialog.open || picker.files?.[0] !== file) return;
    const preview = previewWorld(raw);
    if (!preview) {
      write('save-feedback', '无法读取此存档。请选择《雾港引航》导出的 JSON 文件。');
      return;
    }
    dialog.close();
    confirmImport(raw, summary(preview));
  };
  picker.value = '';
  dialog.showModal();
}

export function createTitleMenu(navigate: (page: MenuPage) => void, resume: () => void, start: (difficulty: Difficulty) => void) {
  const root = el('start-screen');
  const menu = el('title-menu');
  const form = el<HTMLFormElement>('start-form');
  const continueButton = button('continue-game');
  const newButton = button('choose-game');
  const manager = button('save-manager');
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
      const choices = [continueButton, newButton, manager].filter(item => !item.disabled);
      const index = choices.findIndex(item => item === document.activeElement);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      choices[(index + step + choices.length) % choices.length].focus();
    }
  });

  return function render(screen: Screen, world: World) {
    const changed = screen !== displayed;
    displayed = screen;
    root.hidden = screen === 'game';
    if (root.hidden) return;

    root.dataset.page = screen;
    menu.hidden = screen !== 'title';
    manager.hidden = menu.hidden;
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
        if (original !== null) downloadFile(original, '雾港引航-原始存档.txt', 'application/octet-stream');
      };
    } else download.onclick = null;
    if (changed) (continueButton.disabled ? newButton : continueButton).focus({preventScroll: true});
  };
}
