import { HEXAPOD_RANGES, type HexapodParams } from '../config/robot';

/** 左侧参数面板：滑条松开后回调新参数（由调用方重新生成 MJCF 并重置）。 */

type SliderKey = keyof typeof HEXAPOD_RANGES;

const SLIDERS: { key: SliderKey; label: string; unit: string; scale: number; digits: number }[] = [
  { key: 'legLength', label: '腿长', unit: 'm', scale: 1, digits: 2 },
  { key: 'hipWidth', label: '髋宽', unit: 'm', scale: 1, digits: 2 },
  { key: 'stepFrequency', label: '步频', unit: 'Hz', scale: 1, digits: 1 },
  { key: 'strideLength', label: '步幅', unit: 'm', scale: 1, digits: 2 },
  { key: 'liftHeight', label: '抬腿高度', unit: 'm', scale: 1, digits: 3 },
];

export interface ModelSummary {
  massKg: number;
  joints: number;
  theoreticalSpeed: number;
}

export class ParamPanel {
  private params: HexapodParams;
  private readonly summary: HTMLElement;

  constructor(root: HTMLElement, initial: HexapodParams, onChange: (p: HexapodParams) => void, onRestoreDefaults: () => HexapodParams) {
    this.params = { ...initial };
    const rows = SLIDERS.map((s) => {
      const r = HEXAPOD_RANGES[s.key];
      return `
        <label class="slider">
          <span class="name">${s.label}</span>
          <output data-o="${s.key}"></output>
          <input type="range" data-s="${s.key}" min="${r.min}" max="${r.max}" step="${r.step}" />
        </label>`;
    }).join('');
    root.insertAdjacentHTML(
      'beforeend',
      `<aside class="panel params" aria-label="机器人参数">
        <h2>六足机器人</h2>
        <label class="select">
          <span class="name">步态</span>
          <select data-gait><option value="tripod">三足步态（tripod）</option></select>
        </label>
        ${rows}
        <div class="summary" data-summary></div>
        <button class="ghost" data-defaults>恢复默认参数</button>
        <p class="hint">松开滑条后按新参数重新生成 MJCF 并从站立姿态开始。</p>
      </aside>`,
    );
    const panel = root.querySelector<HTMLElement>('.panel.params')!;
    this.summary = panel.querySelector<HTMLElement>('[data-summary]')!;

    const sync = () => {
      for (const s of SLIDERS) {
        const input = panel.querySelector<HTMLInputElement>(`[data-s="${s.key}"]`)!;
        input.value = String(this.params[s.key]);
        panel.querySelector<HTMLOutputElement>(`[data-o="${s.key}"]`)!.textContent =
          `${(this.params[s.key] * s.scale).toFixed(s.digits)} ${s.unit}`;
      }
    };
    for (const s of SLIDERS) {
      const input = panel.querySelector<HTMLInputElement>(`[data-s="${s.key}"]`)!;
      const out = panel.querySelector<HTMLOutputElement>(`[data-o="${s.key}"]`)!;
      input.addEventListener('input', () => {
        out.textContent = `${(Number(input.value) * s.scale).toFixed(s.digits)} ${s.unit}`;
      });
      input.addEventListener('change', () => {
        this.params = { ...this.params, [s.key]: Number(input.value) };
        onChange({ ...this.params });
      });
    }
    panel.querySelector<HTMLButtonElement>('[data-defaults]')!.onclick = () => {
      this.params = { ...onRestoreDefaults() };
      sync();
    };
    sync();
  }

  setSummary(s: ModelSummary): void {
    this.summary.innerHTML = `
      <div><span>整机质量</span><b>${s.massKg.toFixed(2)} kg</b></div>
      <div><span>驱动关节</span><b>${s.joints}</b></div>
      <div><span>理论速度</span><b>${s.theoreticalSpeed.toFixed(3)} m/s</b></div>`;
  }
}
