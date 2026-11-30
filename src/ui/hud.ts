/** 右侧实时指标 + 底部时间轴。纯 DOM，不依赖物理或渲染实现。 */

export interface HudMetrics {
  time: number;
  height: number;
  speed: number;
  contacts: number;
  status: 'falling' | 'contact' | 'rest';
  restAt: number | null;
}

export interface HudHandlers {
  onTogglePlay(): void;
  onStep(): void;
  onReset(): void;
  onToggleFollow(): void;
}

const STATUS_TEXT: Record<HudMetrics['status'], string> = {
  falling: '下落中',
  contact: '接触 / 翻滚',
  rest: '静止',
};

export class Hud {
  private readonly el: Record<string, HTMLElement> = {};
  private readonly playBtn: HTMLButtonElement;
  private readonly followBtn: HTMLButtonElement;

  constructor(root: HTMLElement, handlers: HudHandlers, engineVersion: string) {
    root.insertAdjacentHTML(
      'beforeend',
      `
      <header class="brand">
        <span class="logo">ChitinOS</span>
        <span class="tag">Prototype v2 · M1 落体验证</span>
      </header>
      <aside class="panel metrics" aria-label="实时指标">
        <h2>实时指标</h2>
        <dl>
          <div><dt>仿真时间</dt><dd data-k="time">—</dd></div>
          <div><dt>质心高度</dt><dd data-k="height">—</dd></div>
          <div><dt>质心速度</dt><dd data-k="speed">—</dd></div>
          <div><dt>接触点</dt><dd data-k="contacts">—</dd></div>
          <div><dt>状态</dt><dd data-k="status">—</dd></div>
        </dl>
        <p class="foot">MuJoCo ${engineVersion} · 步长 <span data-k="dt"></span></p>
      </aside>
      <footer class="panel timeline" aria-label="时间轴">
        <button data-b="play" title="播放 / 暂停（空格）"></button>
        <button data-b="step" title="单步（→）">单步</button>
        <button data-b="reset" title="重置（R）">重置</button>
        <span class="sep"></span>
        <button data-b="follow" title="相机跟随（F）">跟随</button>
        <span class="clock" data-k="clock">0.000 s</span>
      </footer>`,
    );
    root.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => (this.el[e.dataset.k!] = e));
    const btn = (k: string) => root.querySelector<HTMLButtonElement>(`[data-b="${k}"]`)!;
    this.playBtn = btn('play');
    this.followBtn = btn('follow');
    this.playBtn.onclick = handlers.onTogglePlay;
    btn('step').onclick = handlers.onStep;
    btn('reset').onclick = handlers.onReset;
    this.followBtn.onclick = handlers.onToggleFollow;

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === 'Space') (e.preventDefault(), handlers.onTogglePlay());
      else if (e.code === 'ArrowRight') handlers.onStep();
      else if (e.code === 'KeyR') handlers.onReset();
      else if (e.code === 'KeyF') handlers.onToggleFollow();
    });
  }

  setTimestep(dt: number): void {
    this.el.dt.textContent = `${dt * 1000} ms`;
  }

  setPlaying(playing: boolean): void {
    this.playBtn.textContent = playing ? '暂停' : '播放';
    this.playBtn.classList.toggle('active', playing);
  }

  setFollowing(on: boolean): void {
    this.followBtn.classList.toggle('active', on);
  }

  update(m: HudMetrics): void {
    this.el.time.textContent = `${m.time.toFixed(3)} s`;
    this.el.clock.textContent = `${m.time.toFixed(3)} s`;
    this.el.height.textContent = `${m.height.toFixed(4)} m`;
    this.el.speed.textContent = `${m.speed < 1e-4 ? m.speed.toExponential(1) : m.speed.toFixed(4)} m/s`;
    this.el.contacts.textContent = String(m.contacts);
    const s = this.el.status;
    s.textContent = m.status === 'rest' && m.restAt !== null ? `静止（自 ${m.restAt.toFixed(2)} s）` : STATUS_TEXT[m.status];
    s.dataset.status = m.status;
  }
}

export function showOverlay(root: HTMLElement, text: string, isError = false): HTMLElement {
  const o = document.createElement('div');
  o.className = `overlay${isError ? ' error' : ''}`;
  o.textContent = text;
  root.appendChild(o);
  return o;
}
