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
}

/** 自由刚体的运动学快照，单位：m、m/s、rad/s。 */
export interface FreeBodyState {
  position: [number, number, number];
  /** 世界系线速度。 */
  linearVelocity: [number, number, number];
  /** 刚体系角速度（MuJoCo freejoint 约定）。 */
  angularVelocity: [number, number, number];
}

/**
 * MuJoCo 模型 + 数据的薄封装。只负责加载、固定步长步进、读取状态。
 * 不依赖任何渲染代码，可在 Node 中无界面运行。
 */
export class Simulation {
  readonly model: MjModel;
  readonly data: MjData;
  private readonly mj: MujocoModule;

  constructor(mj: MujocoModule, mjcf: string) {
    this.mj = mj;
    this.model = mj.MjModel.from_xml_string(mjcf);
    this.data = new mj.MjData(this.model);
    mj.mj_forward(this.model, this.data);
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

  /** 前进 n 个固定步长。 */
  step(n = 1): void {
    for (let i = 0; i < n; i++) this.mj.mj_step(this.model, this.data);
  }

  /** 恢复到模型初始状态（唯一允许直接改写状态的入口）。 */
  reset(): void {
    this.mj.mj_resetData(this.model, this.data);
    this.mj.mj_forward(this.model, this.data);
  }

  id(objType: 'body' | 'joint' | 'geom', name: string): number {
    const t = this.mj.mjtObj;
    const type = { body: t.mjOBJ_BODY, joint: t.mjOBJ_JOINT, geom: t.mjOBJ_GEOM }[objType].value;
    const id = this.mj.mj_name2id(this.model, type, name);
    if (id < 0) throw new Error(`MJCF 中找不到 ${objType} "${name}"`);
    return id;
  }

  geoms(): GeomInfo[] {
    const m = this.model;
    const out: GeomInfo[] = [];
    for (let i = 0; i < m.ngeom; i++) {
      out.push({
        id: i,
        name: this.mj.mj_id2name(m, this.mj.mjtObj.mjOBJ_GEOM.value, i) ?? '',
        type: m.geom_type[i],
        size: [m.geom_size[3 * i], m.geom_size[3 * i + 1], m.geom_size[3 * i + 2]],
        bodyId: m.geom_bodyid[i],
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
