import * as T from 'three';
import { back, fibre, mask } from './artwork';
import { ratio, type View } from './model';

const radians = Math.PI / 180;
const thickness = .35 / 70;

function shape() {
  const s = new T.Shape();
  const x = .5, y = ratio / 2, r = 3 / 70;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

export function createView(host: HTMLElement, images: HTMLImageElement[], lost: () => void, balanced = false): View {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) throw new Error('Không có WebGL 2');
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 5000);
  camera.position.z = 2200;
  const resources = new Set<{ dispose(): void }>();
  function keep<T extends { dispose(): void }>(object: T): T {
    resources.add(object);
    return object;
  }
  function texture(image: HTMLCanvasElement | HTMLImageElement, color = true) {
    const map = keep(new T.Texture(image));
    if (color) map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    map.needsUpdate = true;
    return map;
  }
  const bumpMap = texture(fibre, false);
  bumpMap.wrapS = bumpMap.wrapT = T.RepeatWrapping;
  bumpMap.repeat.set(2, 3.4);
  const engraving = texture(mask, false);
  const reverse = keep(new T.MeshStandardMaterial({
    map: texture(back), metalnessMap: engraving, metalness: .58, roughness: .37, bumpMap, bumpScale: .00085,
  }));
  const rim = keep(new T.MeshStandardMaterial({ color: 0xe4c08b, roughness: .61 }));
  const outline = shape();
  const face = keep(new T.ShapeGeometry(outline, 6));
  const uv = face.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + .5, uv.getY(i) / ratio + .5);
  const sides = keep(new T.ExtrudeGeometry(outline, { depth: thickness, bevelEnabled: false, curveSegments: 6 }));
  // The two thin surfaces are separate from the open band of paper around them.
  const band = sides.groups[1]!;
  sides.setDrawRange(band.start, band.count);
  sides.translate(0, 0, -thickness / 2);
  const backs = keep(new T.InstancedMesh(face, reverse, 78));
  const edges = keep(new T.InstancedMesh(sides, rim, 78));
  backs.frustumCulled = edges.frustumCulled = false;
  scene.add(backs, edges);
  function createFront(image: HTMLImageElement) {
    const material = keep(new T.MeshStandardMaterial({ map: texture(image), roughness: .86, bumpMap, bumpScale: .0006 }));
    const mesh = new T.Mesh(face, material);
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return mesh;
  }
  const fronts = images.map(createFront);
  const fill = new T.HemisphereLight(0xfff4df, 0xbacdd8, 1.36);
  const key = new T.DirectionalLight(0xffdfad, 2.05);
  const bounce = new T.DirectionalLight(0xb2dfff, .95);
  bounce.position.set(1, -.4, .8);
  scene.add(fill, key, bounce);
  // Translucent receiver lets the velvet and brass in the DOM show through.
  const receiver = new T.Mesh(keep(new T.PlaneGeometry(1, 1)), keep(new T.ShadowMaterial({ opacity: .51 })));
  receiver.receiveShadow = true;
  scene.add(receiver);
  key.castShadow = true;
  const resolution = balanced ? 1024 : 2048;
  key.shadow.mapSize.set(resolution, resolution);
  key.shadow.bias = -.00012;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  backs.castShadow = edges.castShadow = true;
  // Back surfaces must cast a shadow even when their normals face the light.
  reverse.shadowSide = T.DoubleSide;
  const node = new T.Object3D();
  const backOffset = new T.Matrix4().makeTranslation(0, 0, thickness / 2);
  const frontOffset = new T.Matrix4().makeRotationY(Math.PI).setPosition(0, 0, -thickness / 2);
  const matrix = new T.Matrix4();
  let width = 0, height = 0, dpr = 0;
  canvas.addEventListener('webglcontextlost', lost);
  host.prepend(canvas);
  const loss = context.getExtension('WEBGL_lose_context');
  return {
    addFace(image) { fronts.push(createFront(image)); },
    paint({ poses, turns, selected, tilt, pitch, warm }) {
      const density = Math.min(balanced ? 1.25 : 2, window.devicePixelRatio);
      if (width !== host.clientWidth || height !== host.clientHeight || dpr !== density) {
        width = host.clientWidth; height = host.clientHeight; dpr = density;
        renderer.setPixelRatio(dpr);
        renderer.setSize(width, height, false);
        Object.assign(camera, { left: -width / 2, right: width / 2, top: height / 2, bottom: -height / 2 });
        camera.updateProjectionMatrix();
        receiver.scale.set(width, height, 1);
        const extent = Math.hypot(width, height) * .56;
        Object.assign(key.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, far: 6000 });
        key.shadow.camera.updateProjectionMatrix();
      }
      key.position.set(warm ? -960 : 850, 790, 2050);
      key.color.setHex(warm ? 0xffdfad : 0xc2e0ff);
      fill.color.setHex(warm ? 0xfff4df : 0xe4f6ff);
      backs.count = edges.count = poses.length;
      for (const mesh of fronts) mesh.visible = false;
      poses.forEach(({ x, y, w, roll }, i) => {
        const turn = turns[i]!;
        const yaw = (turn * 180 + (selected === i ? tilt : 0)) * radians;
        const lean = (selected === i ? pitch : 0) * radians;
        const lift = Math.abs(Math.sin(yaw)) * .53 + Math.abs(Math.sin(lean)) * .88;
        const layer = poses[i]!.layer ?? (poses.length === 78 ? i * .0052 : roll === 90 ? .012 : 0);
        node.position.set(x, -y, w * (.018 + lift + layer));
        node.rotation.set(lean, yaw, -roll * radians, 'ZXY');
        node.scale.setScalar(w);
        node.updateMatrix();
        backs.setMatrixAt(i, matrix.multiplyMatrices(node.matrix, backOffset));
        edges.setMatrixAt(i, node.matrix);
        if (Math.cos(yaw) < 0) {
          const front = fronts[i % fronts.length]!;
          front.visible = true;
          front.matrix.multiplyMatrices(node.matrix, frontOffset);
          front.matrixWorldNeedsUpdate = true;
        }
      });
      backs.instanceMatrix.needsUpdate = edges.instanceMatrix.needsUpdate = true;
      renderer.render(scene, camera);
    },
    stats: () => `${renderer.info.render.calls} lệnh vẽ · ${renderer.info.memory.textures} texture · DPR ${dpr}`,
    lose: loss ? () => loss.loseContext() : undefined,
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.remove();
      resources.forEach(item => item.dispose());
      key.shadow.dispose();
      renderer.dispose();
      if (!context.isContextLost()) renderer.forceContextLoss();
    },
  };
}
