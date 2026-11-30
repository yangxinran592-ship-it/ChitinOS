/**
 * 物理默认参数（单一来源）。所有数值都带单位与取值理由。
 * 修改此处任何参数时，请同步更新注释。
 */

/** 全局仿真设置 */
export const SIM = {
  /** 积分步长，单位 s。0.002 s（500 Hz）是 MuJoCo 默认值，对刚体接触足够稳定。 */
  timestep: 0.002,
  /** 重力加速度，单位 m/s²，沿世界 -Z。取标准重力 9.81。 */
  gravity: [0, 0, -9.81] as const,
  /**
   * 积分器。implicitfast 是 MuJoCo 文档推荐的通用选项：
   * 对阻尼与执行器更稳定，开销接近 Euler。
   */
  integrator: 'implicitfast' as const,
  /** 渲染端每帧最多追赶的仿真时间，单位 s。超过则丢弃（防止标签页切回后“螺旋死亡”）。 */
  maxCatchUp: 0.1,
};

/** 地面材质 */
export const GROUND = {
  /** 平面半尺寸，单位 m（MuJoCo plane 的 size 前两项为半长宽）。 */
  halfExtent: 10,
  /**
   * 摩擦系数 [滑动, 扭转, 滚动]，无量纲 / m / m。
   * 采用 MuJoCo 默认值 1 / 0.005 / 0.0001，作为“干燥粗糙地面”基线；
   * M2/M3 的湿滑金属场景会单独覆盖滑动摩擦（μ = 0.2）。
   */
  friction: [1.0, 0.005, 0.0001] as const,
};

/** M1 落体测试方块 */
export const DROP_BOX = {
  /** 半边长，单位 m（即 0.2 m 的立方体）。 */
  halfSize: 0.1,
  /** 质量，单位 kg。1 kg / (0.2 m)³ ≈ 125 kg/m³，相当于轻质泡沫芯外壳，便于目测。 */
  mass: 1.0,
  /** 初始质心高度，单位 m。 */
  dropHeight: 1.0,
  /**
   * 初始姿态（XYZ 欧拉角，单位度）。
   * 刻意倾斜，让方块以棱角先着地、翻滚后再平躺，
   * 比平放下落更能检验接触与静止判定。
   */
  initialEulerDeg: [25, 15, 0] as const,
  /** 摩擦系数，同地面默认值。MuJoCo 取接触双方摩擦的最大值。 */
  friction: [1.0, 0.005, 0.0001] as const,
};

/**
 * “静止”判定阈值。仅用于指标显示与测试，不影响物理。
 * MuJoCo 是软接触模型，静止时仍有微小残余速度，因此阈值不能取 0。
 */
export const REST = {
  /** 质心线速度阈值，单位 m/s。 */
  linearSpeed: 1e-3,
  /** 角速度阈值，单位 rad/s。 */
  angularSpeed: 1e-2,
  /** 需要连续满足阈值的时长，单位 s。 */
  holdTime: 0.5,
};
