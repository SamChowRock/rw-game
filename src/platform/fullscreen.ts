export function enableFullscreen(scene: HTMLElement, button: HTMLButtonElement, status: HTMLElement) {
  if (!document.fullscreenEnabled) return;

  function sync() {
    const active = Boolean(document.fullscreenElement);
    button.textContent = active ? '退出全屏' : '全屏游玩';
    button.setAttribute('aria-pressed', String(active));
  }

  button.hidden = false;
  sync();
  document.addEventListener('fullscreenchange', sync);
  button.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await scene.requestFullscreen();
      status.hidden = true;
      button.blur();
    } catch {
      status.textContent = '浏览器未能切换全屏。可继续在当前窗口航行。';
      status.hidden = false;
    }
  });
}
