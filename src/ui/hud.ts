/** 右侧实时指标 + 底部时间轴。纯 DOM，不依赖物理或渲染实现。 */

export type RunStatus = 'settling' | 'starting' | 'walking' | 'fallen';

export interface HudMetrics {
  time: number;
  /** 周期平均前进速度，m/s。 */
  speed: number;
  /** 起步后平均前进速度，m/s。 */
  averageSpeed: number;
  /** 无打滑理论速度，m/s。 */
  theoreticalSpeed: number;
  distance: number;
  lateralDrift: number;
  /** 弧度。 */
  heading: number;
  tilt: number;
  falls: number;
  status: RunStatus;
}

export interface HudHandlers {
  onTogglePlay(): void;
  onStep(): void;
  onReset(): void;
  onToggleFollow(): void;
  onToggleCollision(): void;
  onToggleQuality(): void;
}

const STATUS_TEXT: Record<RunStatus, string> = {
  settling: '站立稳定',
  starting: '起步',
  walking: '行走',
  fallen: '跌倒',
};

const DEG = 180 / Math.PI;

export class Hud {
  private readonly el: Record<string, HTMLElement> = {};
  private readonly btn: Record<string, HTMLButtonElement> = {};
  private frames = 0;
  private fpsSince = performance.now();

  constructor(root: HTMLElement, handlers: HudHandlers, engineVersion: string) {
    root.insertAdjacentHTML(
      'beforeend',
      `
      <header class="brand">
        <span class="logo">ChitinOS</span>
        <span class="tag">Prototype v2 · M2 六足平地行走</span>
      </header>
      <aside class="panel metrics" aria-label="实时指标">
        <h2>实时指标</h2>
        <div class="hero">
          <span class="label">前进速度</span>
          <span class="value"><span data-k="speed">—</span><small>m/s</small></span>
          <div class="bar"><i data-k="speedBar"></i></div>
          <span class="sub">理论 <span data-k="theory">—</span> m/s · 实测/理论 <span data-k="ratio">—</span></span>
        </div>
        <dl>
          <div><dt>平均速度</dt><dd data-k="avg">—</dd></div>
          <div><dt>前进距离</dt><dd data-k="distance">—</dd></div>
          <div><dt>侧向漂移</dt><dd data-k="lateral">—</dd></div>
          <div><dt>航向偏转</dt><dd data-k="heading">—</dd></div>
          <div><dt>躯干倾角</dt><dd data-k="tilt">—</dd></div>
          <div><dt>跌倒次数</dt><dd data-k="falls">—</dd></div>
          <div><dt>状态</dt><dd data-k="status">—</dd></div>
        </dl>
        <ul class="legend">
          <li><i class="dot cyan"></i>足端亮度 ∝ 法向力</li>
          <li><i class="dot cyan"></i>关节环亮度 ∝ 力矩</li>
          <li><i class="dot amber"></i>力矩 &gt; 75% 上限</li>
        </ul>
        <p class="foot">MuJoCo ${engineVersion} · 步长 <span data-k="dt"></span> · <span data-k="fps">—</span> fps</p>
      </aside>
      <footer class="panel timeline" aria-label="时间轴">
        <button data-b="play" title="播放 / 暂停（空格）"></button>
        <button data-b="step" title="单步（→）">单步</button>
        <button data-b="reset" title="重置（R）">重置</button>
        <span class="sep"></span>
        <button data-b="follow" title="相机跟随（F）">跟随</button>
        <button data-b="collision" title="显示 MuJoCo 碰撞体（C）">碰撞体</button>
        <button data-b="quality" title="画质（Q）">画质 高</button>
        <span class="clock" data-k="clock">0.000 s</span>
      </footer>`,
    );
    root.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => (this.el[e.dataset.k!] = e));
    root.querySelectorAll<HTMLButtonElement>('[data-b]').forEach((b) => (this.btn[b.dataset.b!] = b));
    this.btn.play.onclick = handlers.onTogglePlay;
    this.btn.step.onclick = handlers.onStep;
    this.btn.reset.onclick = handlers.onReset;
    this.btn.follow.onclick = handlers.onToggleFollow;
    this.btn.collision.onclick = handlers.onToggleCollision;
    this.btn.quality.onclick = handlers.onToggleQuality;

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const map: Record<string, () => void> = {
        Space: handlers.onTogglePlay,
        ArrowRight: handlers.onStep,
        KeyR: handlers.onReset,
        KeyF: handlers.onToggleFollow,
        KeyC: handlers.onToggleCollision,
        KeyQ: handlers.onToggleQuality,
      };
      const fn = map[e.code];
      if (fn) {
        e.preventDefault();
        fn();
      }
    });
  }

  setTimestep(dt: number): void {
    this.el.dt.textContent = `${dt * 1000} ms`;
  }

  setPlaying(on: boolean): void {
    this.btn.play.textContent = on ? '暂停' : '播放';
    this.btn.play.classList.toggle('active', on);
  }

  setFollowing(on: boolean): void {
    this.btn.follow.classList.toggle('active', on);
  }

  setCollision(on: boolean): void {
    this.btn.collision.classList.toggle('active', on);
  }

  setQuality(q: 'high' | 'low'): void {
    this.btn.quality.textContent = q === 'high' ? '画质 高' : '画质 低';
  }

  /** 每个渲染帧调用一次，用于 FPS 统计。 */
  frame(): void {
    this.frames++;
    const now = performance.now();
    if (now - this.fpsSince >= 500) {
      this.el.fps.textContent = String(Math.round((this.frames * 1000) / (now - this.fpsSince)));
      this.frames = 0;
      this.fpsSince = now;
    }
  }

  update(m: HudMetrics): void {
    // 先四舍五入再加 0，避免显示 "-0.000"。
    const f = (x: number, d = 3) => (Math.round(x * 10 ** d) / 10 ** d + 0).toFixed(d);
    this.el.clock.textContent = `${f(m.time)} s`;
    this.el.speed.textContent = f(m.speed);
    this.el.theory.textContent = f(m.theoreticalSpeed);
    this.el.ratio.textContent = m.status === 'walking' ? f(m.speed / m.theoreticalSpeed, 2) : '—';
    this.el.speedBar.style.width = `${Math.max(0, Math.min(1, m.speed / (1.25 * m.theoreticalSpeed))) * 100}%`;
    this.el.avg.textContent = `${f(m.averageSpeed)} m/s`;
    this.el.distance.textContent = `${f(m.distance)} m`;
    this.el.lateral.textContent = `${f(m.lateralDrift * 1000, 1)} mm`;
    this.el.heading.textContent = `${f(m.heading * DEG, 2)}°`;
    this.el.tilt.textContent = `${f(m.tilt * DEG, 2)}°`;
    this.el.falls.textContent = String(m.falls);
    this.el.status.textContent = STATUS_TEXT[m.status];
    this.el.status.dataset.status = m.status;
  }
}

export function showOverlay(root: HTMLElement, text: string, isError = false): HTMLElement {
  const o = document.createElement('div');
  o.className = `overlay${isError ? ' error' : ''}`;
  o.textContent = text;
  root.appendChild(o);
  return o;
}
