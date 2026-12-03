export function enableFullscreen(scene: HTMLElement, button: HTMLButtonElement, status: HTMLElement) {
  if (!document.fullscreenEnabled) return () => {};

  const keyboard = (navigator as Navigator & {
    keyboard?: { lock(): Promise<void>; unlock(): void };
  }).keyboard;
  let playing = false;
  let lock: Promise<void> | undefined;

  function syncKeyboard() {
    if (!keyboard?.lock) return;
    if (playing && document.fullscreenElement === scene) {
      if (lock) return;
      const request = keyboard.lock();
      lock = request;
      void request.catch(() => {
        if (lock !== request) return;
        status.textContent = '全屏键盘锁定未获准，游戏将继续使用页面快捷键。';
        status.hidden = false;
      });
    } else if (lock) {
      lock = undefined;
      keyboard.unlock();
      status.hidden = true;
    }
  }

  function sync() {
    const active = Boolean(document.fullscreenElement);
    button.textContent = active ? '退出全屏' : '全屏游玩';
    button.setAttribute('aria-pressed', String(active));
    syncKeyboard();
  }

  button.hidden = false;
  sync();
  document.addEventListener('fullscreenchange', sync);
  button.addEventListener('click', async () => {
    try {
      status.hidden = true;
      if (document.fullscreenElement) await document.exitFullscreen();
      else await scene.requestFullscreen();
      button.blur();
    } catch {
      status.textContent = '浏览器未能切换全屏。可继续在当前窗口航行。';
      status.hidden = false;
    }
  });
  return (active: boolean) => {
    if (active === playing) return;
    playing = active;
    syncKeyboard();
  };
}
