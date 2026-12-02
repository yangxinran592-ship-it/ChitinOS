import * as THREE from 'three';

/**
 * 美术方向 A（AGENTS.md 第 2.1 节）的色板。所有渲染代码从这里取色，不散落硬编码。
 * THREE.Color 会把 sRGB 十六进制值转换到线性工作空间。
 */
export const PALETTE = {
  /** 背景渐变：天顶 → 地平线。 */
  skyTop: '#05080d',
  skyHorizon: '#0b1a24',
  /** 主发光色：关节环、躯干边线、传感器、地面网格。 */
  cyan: '#19f5c8',
  /** 辅助色。 */
  magenta: '#ff3db8',
  /** 只用于警示和高亮（如关节接近力矩上限）。 */
  amber: '#ffb020',
  /** 机器人金属 / 碳纤维基色。 */
  robotBase: '#1a1d22',
  /** 数字孪生 / 碰撞体线框（方向 C）。 */
  twinGold: '#ffc233',
} as const;

export const color = (hex: string) => new THREE.Color(hex);
