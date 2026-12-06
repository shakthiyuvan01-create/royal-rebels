// Rotating 3D character on a podium for the lobby.
import * as THREE from '/vendor/three.module.js';
import { humanoid } from './models.js';

export function mountLobby3D(el, character, skin) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 'ontouchstart' in window ? 1.25 : 2)); el.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50); camera.position.set(0, 1.7, 6); camera.lookAt(0, 1.2, 0);
  scene.add(new THREE.HemisphereLight(0xffe0c0, 0x301018, 1.1)); const key = new THREE.DirectionalLight(0xfff0d0, 2); key.position.set(3, 5, 4); scene.add(key);
  const rim = new THREE.PointLight(0xc1121f, 30, 12); rim.position.set(-3, 2, -2); scene.add(rim);
  const pod = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.25, 32), new THREE.MeshStandardMaterial({ color: 0x2a1a22, metalness: 0.6, roughness: 0.4 })); pod.position.y = -0.12; scene.add(pod);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.04, 8, 48), new THREE.MeshBasicMaterial({ color: 0xf2c14e })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.02; scene.add(ring);
  const m = humanoid(character, skin); m.scale.setScalar(1.15); scene.add(m);
  const size = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }; size(); addEventListener('resize', size);
  let raf, t = 0; const loop = () => { raf = requestAnimationFrame(loop); t += 0.016; m.rotation.y = t * 0.6; m.userData.armR.rotation.x = -0.5 + Math.sin(t * 2) * 0.05; m.position.y = Math.sin(t * 1.5) * 0.02; renderer.render(scene, camera); }; loop();
  return { stop() { cancelAnimationFrame(raf); removeEventListener('resize', size); renderer.dispose(); renderer.domElement.remove(); } };
}
