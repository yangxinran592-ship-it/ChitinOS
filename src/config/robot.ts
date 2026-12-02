/**
 * 六足机器人默认参数（单一来源）。所有数值带单位与取值理由。
 *
 * 尺度对标常见的业余 / 教学六足机器人（躯干约 0.3 m、整机约 2 kg、
 * 每腿 3 个小型舵机）。以下没有论文出处的数值都是工程假设，已在 PR 中列出。
 */

/** 用户可调的形态与步态参数（界面滑条直接修改这些值）。 */
export interface HexapodParams {
  /** 腿长 = 大腿 + 小腿，单位 m。按 FEMUR_RATIO 分配。 */
  legLength: number;
  /** 髋宽：左右中腿髋关节之间的横向距离，单位 m。 */
  hipWidth: number;
  /** 步频，单位 Hz（每秒完整步态周期数）。 */
  stepFrequency: number;
  /** 步幅：支撑相中足端相对躯干后移的距离，单位 m。 */
  strideLength: number;
  /** 摆动相抬腿高度，单位 m。 */
  liftHeight: number;
  /** 步态。M2 只实现三足步态。 */
  gait: 'tripod';
}

export const HEXAPOD_DEFAULTS: HexapodParams = {
  legLength: 0.2,
  hipWidth: 0.16,
  stepFrequency: 1.0,
  strideLength: 0.06,
  liftHeight: 0.03,
  gait: 'tripod',
};

/** 界面滑条范围。范围内的任意组合都必须能站立（由运动学测试保证可达）。 */
export const HEXAPOD_RANGES = {
  legLength: { min: 0.14, max: 0.28, step: 0.01 },
  hipWidth: { min: 0.12, max: 0.22, step: 0.01 },
  stepFrequency: { min: 0.5, max: 2.0, step: 0.1 },
  strideLength: { min: 0.02, max: 0.1, step: 0.01 },
  liftHeight: { min: 0.015, max: 0.05, step: 0.005 },
} as const;

/** 固定的结构尺寸与质量（M2 不开放调节）。 */
export const HEXAPOD_BODY = {
  /** 躯干长（x）、高（z），单位 m。宽度由髋宽决定。 */
  length: 0.3,
  height: 0.05,
  /** 前 / 后腿髋关节相对躯干中心的纵向距离，单位 m。 */
  hipOffsetX: 0.12,
  /** 前后腿髋关节相对中腿向内收的比例（躯干前后略窄，无量纲）。 */
  hipTaper: 0.85,
  /** 各腿中性朝向（相对 +x 的偏航角，单位度）：前腿外前方、中腿正外、后腿外后方。 */
  legYawDeg: { front: 45, middle: 90, rear: 135 },
  /** 髋部（coxa）连杆长度，单位 m。 */
  coxaLength: 0.04,
  /** 腿长中大腿所占比例（无量纲）。小腿更长，便于足端落在髋外侧。 */
  femurRatio: 0.4,
  /** 足端球半径，单位 m。 */
  footRadius: 0.012,
  /** 碰撞胶囊半径，单位 m。 */
  femurRadius: 0.011,
  tibiaRadius: 0.009,
  /**
   * 质量，单位 kg。
   * 躯干 1.0 kg 含控制板与电池；每个舵机约 0.055 kg（小型数字舵机常见量级），
   * 连杆质量按碳纤维管估算。整机约 2.1 kg。
   */
  torsoMass: 1.0,
  coxaMass: 0.06,
  femurMass: 0.07,
  tibiaMass: 0.05,
  /**
   * 站立时躯干中心离地高度与腿长之比（无量纲）。
   * 0.5 时默认腿长下躯干中心高 0.10 m，膝关节明显高于躯干，为典型“蜘蛛式”姿态。
   */
  standHeightRatio: 0.5,
  /** 站立时足端到髋关节的水平距离 = coxa + 该比例 × 腿长，单位 m / 无量纲。 */
  footReachRatio: 0.5,
};

/** 关节执行器（位置伺服，模拟带力矩上限的数字舵机）。 */
export const HEXAPOD_ACTUATOR = {
  /**
   * 力矩上限，单位 N·m。
   * 假设：取小型数字舵机标称堵转力矩的量级（例如 Dynamixel AX-12A 标称约 1.5 N·m），
   * 待核实；此值决定发光关节的“负载”比例。
   */
  torqueLimit: 1.5,
  /** 位置增益，单位 N·m/rad。满载约 0.07 rad 稳态误差，兼顾刚度与数值稳定。 */
  kp: 20,
  /** 速度增益，单位 N·m·s/rad。 */
  kv: 0.3,
  /**
   * 关节电枢惯量（减速箱折算的转子惯量），单位 kg·m²。
   * 假设值。真实舵机减速比很大，折算惯量远大于连杆本身，
   * 同时保证 2 ms 步长下位置伺服数值稳定。
   */
  armature: 0.002,
  /** 关节粘性阻尼，单位 N·m·s/rad（假设，模拟减速箱摩擦）。 */
  damping: 0.05,
  /** 关节限位，单位度。 */
  rangeDeg: {
    coxa: [-60, 60] as const,
    femur: [-90, 90] as const,
    tibia: [-10, 170] as const,
  },
};

/** 足端接触。 */
export const HEXAPOD_FOOT = {
  /**
   * 摩擦系数 [滑动, 扭转, 滚动]。橡胶足垫对干燥地面滑动摩擦取 1.0（与地面默认一致，
   * MuJoCo 取接触双方的较大值）。
   */
  friction: [1.0, 0.005, 0.0001] as const,
  /** 触觉传感器 site 半径相对足端半径的放大比例，确保接触点落在 site 内。 */
  touchSiteScale: 1.3,
};

/** 步态时序。 */
export const GAIT_TIMING = {
  /** 开始迈步前的站立稳定时间，单位 s。 */
  settleTime: 0.5,
  /** 步幅从 0 线性增加到设定值所用的步态周期数（避免起步冲击）。 */
  rampCycles: 1,
  /** 支撑相占比（无量纲）。三足步态为 0.5。 */
  dutyFactor: 0.5,
};
