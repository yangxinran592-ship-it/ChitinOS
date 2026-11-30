import * as THREE from 'three';

/**
 * 实验室地面：程序生成的网格纹理（1 m 主格、0.25 m 细格），
 * 让尺度和运动一眼可读，又不依赖外部贴图资源。
 */
export function labFloorMaterial(halfExtent: number, maxAnisotropy: number): THREE.MeshStandardMaterial {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#5f656c';
  ctx.fillRect(0, 0, size, size);

  // 细微噪点，避免大面积纯色显得“假”。
  const img = ctx.getImageData(0, 0, size, size);
  let seed = 1337;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 10;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);

  const line = (pos: number, width: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(pos - width / 2, 0, width, size);
    ctx.fillRect(0, pos - width / 2, size, width);
  };
  for (let k = 1; k < 4; k++) line((k * size) / 4, 2, 'rgba(40,46,54,0.35)');
  line(0, 6, 'rgba(30,36,44,0.75)');
  line(size, 6, 'rgba(30,36,44,0.75)');

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  // 纹理一格 = 1 m。
  map.repeat.set(2 * halfExtent, 2 * halfExtent);
  map.anisotropy = maxAnisotropy;

  return new THREE.MeshStandardMaterial({ map, roughness: 0.82, metalness: 0.0 });
}

/** 几丁质外壳：带清漆层的琥珀色复合材料，用于机器人 / 测试体。 */
export function chitinShellMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: '#b8651f',
    roughness: 0.42,
    metalness: 0.05,
    clearcoat: 0.8,
    clearcoatRoughness: 0.18,
    sheen: 0.25,
    sheenColor: new THREE.Color('#ffcf8a'),
  });
}
