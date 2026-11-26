import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CarPart, CarState } from './carState';

function box(parent: THREE.Object3D, size: [number, number, number], position: [number, number, number], material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  parent.add(mesh);
  return mesh;
}

function buildCar() {
  const car = new THREE.Group();
  car.name = 'car';
  const paint = new THREE.MeshStandardMaterial({ color: 0x2764b5, metalness: 0.25, roughness: 0.42 });
  const paintLight = new THREE.MeshStandardMaterial({ color: 0x3674c4, metalness: 0.2, roughness: 0.43 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x78bdd4, metalness: 0.1, roughness: 0.2 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x17283a, roughness: 0.7 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x18202b, roughness: 0.9 });
  const hub = new THREE.MeshStandardMaterial({ color: 0xbcc9d6, metalness: 0.65, roughness: 0.3 });
  const headlight = new THREE.MeshStandardMaterial({ color: 0xfff1c2, emissive: 0x7b6b37, emissiveIntensity: 0.25 });
  const taillight = new THREE.MeshStandardMaterial({ color: 0xd73945, emissive: 0x691117, emissiveIntensity: 0.2 });

  // The vehicle faces +X; its driver's side is -Z.
  box(car, [4.7, 0.66, 1.84], [0, 0.78, 0], paint);
  box(car, [1.5, 0.15, 1.8], [1.55, 1.17, 0], paintLight);
  box(car, [2.2, 0.65, 1.57], [-0.2, 1.29, 0], paint);
  box(car, [1.88, 0.1, 1.55], [-0.2, 1.67, 0], paintLight);

  const windshield = box(car, [0.08, 0.5, 1.46], [0.95, 1.39, 0], glass);
  windshield.rotation.z = -0.34;
  const rearGlass = box(car, [0.08, 0.48, 1.46], [-1.34, 1.38, 0], glass);
  rearGlass.rotation.z = 0.4;
  box(car, [0.9, 0.36, 0.025], [-0.7, 1.43, 0.8], glass);
  box(car, [0.84, 0.36, 0.025], [0.31, 1.43, 0.8], glass);
  box(car, [0.055, 0.42, 0.055], [-0.18, 1.43, 0.8], trim);
  box(car, [0.055, 0.42, 0.055], [-0.18, 1.43, -0.8], trim);

  const door = new THREE.Group();
  door.name = 'driverDoor';
  door.userData.part = 'door';
  door.position.set(0.94, 0.79, -0.935);
  car.add(door);
  box(door, [1.38, 0.58, 0.055], [-0.69, 0, 0], paintLight);
  box(door, [0.16, 0.035, 0.012], [-0.92, 0.07, -0.037], hub);

  const window = new THREE.Group();
  window.name = 'driverWindow';
  window.userData.part = 'window';
  window.position.set(-0.65, 0.64, 0.115);
  door.add(window);
  box(window, [0.87, 0.37, 0.035], [0, 0, 0], glass);
  const windowHit = box(door, [0.87, 0.37, 0.015], [-0.65, 0.64, -0.07], new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  windowHit.userData.part = 'window';
  box(door, [0.94, 0.035, 0.05], [-0.65, 0.44, 0.095], trim);
  box(car, [0.92, 0.36, 0.025], [-0.73, 1.43, -0.815], glass);

  const trunk = new THREE.Group();
  trunk.name = 'trunkLid';
  trunk.userData.part = 'trunk';
  trunk.position.set(-1.2, 1.15, 0);
  car.add(trunk);
  box(trunk, [1.12, 0.16, 1.8], [-0.56, 0, 0], paintLight);

  for (const x of [-1.5, 1.5]) {
    for (const z of [-0.94, 0.94]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.22, 24), tire);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(x, 0.43, z);
      car.add(wheel);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.225, 20), hub);
      cap.rotation.x = Math.PI / 2;
      cap.position.set(x, 0.43, z + Math.sign(z) * 0.005);
      car.add(cap);
    }
  }

  box(car, [0.035, 0.25, 0.9], [2.37, 0.78, 0], trim);
  for (const z of [-0.66, 0.66]) {
    box(car, [0.055, 0.2, 0.34], [2.38, 0.91, z], headlight);
    box(car, [0.055, 0.22, 0.34], [-2.38, 0.91, z], taillight);
  }
  return { car, door, window, trunk };
}

export function createCarScene(container: HTMLElement, resetButton: HTMLButtonElement, carState: CarState) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef4fb);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(5.2, 3.4, -6.6);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xa2b1c6, 2.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(4, 8, -6);
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0xe1eaf4, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  scene.add(ground);
  const { car, door, window: driverWindow, trunk } = buildCar();
  scene.add(car);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.88, 0);
  controls.enablePan = false;
  controls.minDistance = 4.3;
  controls.maxDistance = 13;
  controls.minPolarAngle = 0.3;
  controls.maxPolarAngle = 1.48;
  controls.update();
  controls.saveState();

  const raycaster = new THREE.Raycaster();
  let pointerDown: { x: number; y: number; id: number } | null = null;
  const onPointerDown = (event: PointerEvent) => {
    if (event.button === 0) pointerDown = { x: event.clientX, y: event.clientY, id: event.pointerId };
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!pointerDown || pointerDown.id !== event.pointerId || event.button !== 0) return;
    const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
    pointerDown = null;
    if (moved > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
    const hit = raycaster.intersectObject(car, true)[0];
    if (!hit) return;
    let object: THREE.Object3D | null = hit.object;
    while (object && object !== car) {
      const part = object.userData.part as CarPart | undefined;
      if (part === 'window' || part === 'door' || part === 'trunk') {
        carState.toggle(part);
        return;
      }
      object = object.parent;
    }
  };
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', () => { pointerDown = null; });

  const progress: Record<CarPart, number> = { window: 0, door: 0, trunk: 0 };
  const clock = new THREE.Clock();
  const approach = (current: number, target: number, step: number) =>
    current < target ? Math.min(target, current + step) : Math.max(target, current - step);

  const resize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  resetButton.addEventListener('click', () => controls.reset());
  renderer.setAnimationLoop(() => {
    const target = carState.getState();
    const step = Math.min(clock.getDelta(), 0.05) / 0.55;
    for (const part of ['window', 'door', 'trunk'] as const) progress[part] = approach(progress[part], target[part] ? 1 : 0, step);
    driverWindow.position.y = 0.64 - 0.49 * progress.window;
    door.rotation.y = -1.08 * progress.door;
    trunk.rotation.z = -1.08 * progress.trunk;
    renderer.render(scene, camera);
  });

  return () => {
    observer.disconnect();
    renderer.setAnimationLoop(null);
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('pointerup', onPointerUp);
    controls.dispose();
    scene.traverse(object => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(material => material.dispose());
      }
    });
    renderer.dispose();
    renderer.domElement.remove();
  };
}
