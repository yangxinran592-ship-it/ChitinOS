import type { MjData, MjModel } from '@mujoco/mujoco';
import type { MujocoModule } from './mujoco';

/** 渲染层需要的 geom 静态描述（与渲染库无关）。 */
export interface GeomInfo {
  id: number;
  name: string;
  /** MuJoCo mjtGeom 枚举值。 */
  type: number;
  /** MuJoCo geom_size（含义随类型而变，单位 m）。 */
  size: [number, number, number];
  bodyId: number;
  /** MJCF group（约定：2 = 外观，3 = 碰撞）。 */
  group: number;
  /** MJCF 材质名，没有时为空字符串。 */
  material: string;
  /** 是否参与碰撞（contype 或 conaffinity 非零）。 */
  collides: boolean;
}

/** 自由刚体的运动学快照，单位：m、m/s、rad/s。 */
export interface FreeBodyState {
  position: [number, number, number];
  /** 世界系线速度。 */
  linearVelocity: [number, number, number];
  /** 刚体系角速度（MuJoCo freejoint 约定）。 */
  angularVelocity: [number, number, number];
}

type ObjKind = 'body' | 'joint' | 'geom' | 'actuator' | 'sensor' | 'key' | 'material';

/**
 * MuJoCo 模型 + 数据的薄封装。只负责加载、固定步长步进、读取状态。
 * 不依赖任何渲染代码，可在 Node 中无界面运行。
 */
export class Simulation {
  readonly model: MjModel;
  readonly data: MjData;
  private readonly mj: MujocoModule;
  private readonly initialKey: number;

  /**
   * @param initialKey 可选关键帧名；给出时初始状态与 reset() 都使用该关键帧。
   */
  constructor(mj: MujocoModule, mjcf: string, initialKey?: string) {
    this.mj = mj;
    this.model = mj.MjModel.from_xml_string(mjcf);
    this.data = new mj.MjData(this.model);
    this.initialKey = initialKey === undefined ? -1 : this.id('key', initialKey);
    this.reset();
  }

  /** 固定积分步长，单位 s。 */
  get timestep(): number {
    return this.model.opt.timestep;
  }

  /** 当前仿真时间，单位 s。 */
  get time(): number {
    return this.data.time;
  }

  /** 当前活动接触数。 */
  get contactCount(): number {
    return this.data.ncon;
  }

  /** 执行器控制量（live view，长度 nu）。控制器在每步前写入。 */
  get ctrl(): Float64Array {
    return this.data.ctrl;
  }

  /** 执行器实际输出力 / 力矩（live view，长度 nu），单位 N 或 N·m。 */
  get actuatorForce(): Float64Array {
    return this.data.actuator_force;
  }

  /** 执行器力范围（长度 2·nu）。 */
  get actuatorForceRange(): Float64Array {
    return this.model.actuator_forcerange;
  }

  /**
   * 前进 n 个固定步长。beforeStep 在每一步之前调用，用于写入控制量；
   * 控制量只依赖仿真时间与状态，因此结果是确定的。
   */
  step(n = 1, beforeStep?: (sim: Simulation) => void): void {
    for (let i = 0; i < n; i++) {
      beforeStep?.(this);
      this.mj.mj_step(this.model, this.data);
    }
  }

  /** 恢复到初始状态（唯一允许直接改写状态的入口）。 */
  reset(): void {
    if (this.initialKey >= 0) this.mj.mj_resetDataKeyframe(this.model, this.data, this.initialKey);
    else this.mj.mj_resetData(this.model, this.data);
    this.mj.mj_forward(this.model, this.data);
  }

  id(kind: ObjKind, name: string): number {
    const t = this.mj.mjtObj;
    const type = {
      body: t.mjOBJ_BODY,
      joint: t.mjOBJ_JOINT,
      geom: t.mjOBJ_GEOM,
      actuator: t.mjOBJ_ACTUATOR,
      sensor: t.mjOBJ_SENSOR,
      key: t.mjOBJ_KEY,
      material: t.mjOBJ_MATERIAL,
    }[kind].value;
    const id = this.mj.mj_name2id(this.model, type, name);
    if (id < 0) throw new Error(`MJCF 中找不到 ${kind} "${name}"`);
    return id;
  }

  geoms(): GeomInfo[] {
    const m = this.model;
    const t = this.mj.mjtObj;
    const out: GeomInfo[] = [];
    for (let i = 0; i < m.ngeom; i++) {
      const matId = m.geom_matid[i];
      out.push({
        id: i,
        name: this.mj.mj_id2name(m, t.mjOBJ_GEOM.value, i) ?? '',
        type: m.geom_type[i],
        size: [m.geom_size[3 * i], m.geom_size[3 * i + 1], m.geom_size[3 * i + 2]],
        bodyId: m.geom_bodyid[i],
        group: m.geom_group[i],
        material: matId >= 0 ? (this.mj.mj_id2name(m, t.mjOBJ_MATERIAL.value, matId) ?? '') : '',
        collides: m.geom_contype[i] !== 0 || m.geom_conaffinity[i] !== 0,
      });
    }
    return out;
  }

  /** 世界系 geom 位置（live view，长度 3·ngeom）。 */
  get geomXpos(): Float64Array {
    return this.data.geom_xpos;
  }

  /** 世界系 geom 旋转矩阵，行主序（live view，长度 9·ngeom）。 */
  get geomXmat(): Float64Array {
    return this.data.geom_xmat;
  }

  /** 以 body 为根的子树质心（世界系），单位 m。 */
  subtreeCom(bodyId: number): [number, number, number] {
    const c = this.data.subtree_com;
    return [c[3 * bodyId], c[3 * bodyId + 1], c[3 * bodyId + 2]];
  }

  /** body 的世界系旋转矩阵（行主序 3×3 拷贝）。 */
  bodyXmat(bodyId: number): number[] {
    return Array.from(this.data.xmat.subarray(9 * bodyId, 9 * bodyId + 9));
  }

  /** 以 body 为根的子树总质量，单位 kg。 */
  subtreeMass(bodyId: number): number {
    return this.model.body_subtreemass[bodyId];
  }

  /** 标量传感器读数（如 touch，单位 N）。 */
  sensorScalar(sensorId: number): number {
    return this.data.sensordata[this.model.sensor_adr[sensorId]];
  }

  /** 读取 freejoint 刚体的位置与速度。 */
  freeBodyState(jointName: string): FreeBodyState {
    const j = this.id('joint', jointName);
    const qa = this.model.jnt_qposadr[j];
    const da = this.model.jnt_dofadr[j];
    const q = this.data.qpos;
    const v = this.data.qvel;
    return {
      position: [q[qa], q[qa + 1], q[qa + 2]],
      linearVelocity: [v[da], v[da + 1], v[da + 2]],
      angularVelocity: [v[da + 3], v[da + 4], v[da + 5]],
    };
  }

  dispose(): void {
    this.data.delete();
    this.model.delete();
  }
}
