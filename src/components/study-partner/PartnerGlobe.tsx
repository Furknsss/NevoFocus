import { useEffect, useRef } from 'react';
import * as THREE from 'three';

import type { Point } from './worldCatalog';

const mapUrl = '/study-partner/world.svg';

export function PartnerGlobe({ lat, lon, reveal, routeFrom, idle = false }: Point & { reveal: boolean; routeFrom?: Point; idle?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const state = useRef({ lat, lon, reveal, routeFrom, idle });
  state.current = { lat, lon, reveal, routeFrom, idle };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    } catch {
      return; // The CSS globe remains visible on devices without WebGL.
    }
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
    const scene = new THREE.Scene();
    const sphere = new THREE.SphereGeometry(1, 64, 48);
    const surface = new THREE.MeshPhongMaterial({
      color: '#ffffff', specular: '#315fa7', shininess: 24,
    });
    const earth = new THREE.Mesh(sphere, surface);
    scene.add(earth, new THREE.AmbientLight('#abcfff', 1.1));
    const key = new THREE.DirectionalLight('#e1eeff', 2.3);
    scene.add(key, key.target);
    const atmosphere = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
      vertexShader: `
        varying vec3 vNormal; varying vec3 vView;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal); vView = normalize(-p.xyz);
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        varying vec3 vNormal; varying vec3 vView;
        void main() {
          float rim = pow(1.0 - max(0.0, dot(normalize(vNormal), normalize(vView))), 3.1);
          gl_FragColor = vec4(0.18, 0.54, 1.0, rim * 0.62);
        }`,
    });
    const halo = new THREE.Mesh(sphere, atmosphere);
    halo.scale.setScalar(1.024);
    scene.add(halo);
    const markerGeometry = new THREE.SphereGeometry(.017, 16, 12);
    const markerMaterial = new THREE.MeshBasicMaterial({ color: '#ecfff9' });
    const marker = new THREE.Mesh(markerGeometry, markerMaterial);
    const pulseGeometry = new THREE.RingGeometry(.025, .034, 40);
    const pulseMaterial = new THREE.MeshBasicMaterial({
      color: '#8dffe3', side: THREE.DoubleSide, transparent: true, depthWrite: false,
    });
    const pulse = new THREE.Mesh(pulseGeometry, pulseMaterial);
    const departure = new THREE.Mesh(markerGeometry, markerMaterial);
    const routeMaterial = new THREE.LineBasicMaterial({ color: '#9dffe0', transparent: true, opacity: .85 });
    const routeGeometry = new THREE.BufferGeometry();
    const routeLine = new THREE.Line(routeGeometry, routeMaterial);
    scene.add(marker, pulse, departure, routeLine);
    departure.visible = routeLine.visible = false;
    let routeSignature = '';
    const radial = new THREE.Vector3();
    const zAxis = new THREE.Vector3(0, 0, 1);
    const locate = (north: number, east: number, out: THREE.Vector3) => {
      const phi = THREE.MathUtils.degToRad(north), theta = THREE.MathUtils.degToRad(east);
      const cos = Math.cos(phi);
      return out.set(cos * Math.cos(theta), Math.sin(phi), -cos * Math.sin(theta));
    };

    const routeMidpoint = new THREE.Vector3();
    const placeRoute = (from: Point, to: Point) => {
      const a = locate(from.lat, from.lon, new THREE.Vector3());
      const b = locate(to.lat, to.lon, new THREE.Vector3());
      const angle = a.angleTo(b), denom = Math.sin(angle);
      const points = Array.from({ length: 57 }, (_, i) => {
        const t = i / 56;
        const v = denom > .0001
          ? a.clone().multiplyScalar(Math.sin((1 - t) * angle) / denom).addScaledVector(b, Math.sin(t * angle) / denom)
          : a.clone().lerp(b, t).normalize();
        return v.multiplyScalar(1.035 + Math.sin(Math.PI * t) * .13);
      });
      routeGeometry.setFromPoints(points);
      routeGeometry.computeBoundingSphere();
      departure.position.copy(a).multiplyScalar(1.032);
      routeMidpoint.copy(a).add(b).normalize();
    };

    let frame = 0, disposed = false, ready = false, revealTime = 0;
    const start = performance.now();
    let lonOffset = -35, latOffset = 12, radius = 4.1;
    const render = (now: number) => {
      if (disposed || !ready) return;
      const target = state.current;
      const elapsed = (now - start) / 1000;
      if (target.reveal && !revealTime) revealTime = now;
      if (!target.reveal) revealTime = 0;
      const from = target.routeFrom;
      if (from && target.reveal) {
        const signature = `${from.lat}/${from.lon}/${target.lat}/${target.lon}`;
        if (signature !== routeSignature) {
          placeRoute(from, target);
          routeSignature = signature;
        }
      }
      const showRoute = Boolean(from && target.reveal && (motion.matches || now - revealTime > 380));
      departure.visible = routeLine.visible = showRoute;
      const midLon = THREE.MathUtils.radToDeg(Math.atan2(-routeMidpoint.z, routeMidpoint.x));
      const midLat = THREE.MathUtils.radToDeg(Math.asin(routeMidpoint.y));
      const desiredLon = target.reveal ? (showRoute ? midLon - target.lon : 0) : target.idle || motion.matches ? -35 : -40 + elapsed * 109;
      const turn = ((desiredLon - lonOffset + 540) % 360 + 360) % 360 - 180;
      lonOffset += turn * (motion.matches ? 1 : target.reveal ? .075 : .08);
      latOffset += ((target.reveal ? (showRoute ? midLat - target.lat : 0) : 13 - target.lat) - latOffset) * (motion.matches ? 1 : .071);
      radius += ((target.reveal ? 3.48 : 4.15) - radius) * (motion.matches ? 1 : .06);
      locate(target.lat + latOffset, target.lon + lonOffset, camera.position).multiplyScalar(radius);
      camera.lookAt(0, 0, 0);
      key.position.copy(camera.position).add(new THREE.Vector3(-1.3, 1.5, 0.3));
      locate(target.lat, target.lon, radial);
      marker.position.copy(radial).multiplyScalar(1.031);
      pulse.position.copy(radial).multiplyScalar(1.04);
      pulse.quaternion.setFromUnitVectors(zAxis, radial);
      const appear = target.reveal && (motion.matches || now - revealTime > 320);
      marker.visible = pulse.visible = appear;
      const t = motion.matches ? .25 : (elapsed * .66) % 1;
      pulse.scale.setScalar(1 + t * 1.6);
      pulseMaterial.opacity = .88 * (1 - t);
      renderer.render(scene, camera);
      if ((!target.idle && !target.reveal) || (target.idle && elapsed < 1) || (target.reveal && now - revealTime < (showRoute ? 2100 : 1800))) frame = requestAnimationFrame(render);
    };
    const resize = () => {
      const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    const texture = new THREE.TextureLoader().load(mapUrl, (loaded) => {
      if (disposed) { loaded.dispose(); return; }
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      surface.map = loaded;
      surface.needsUpdate = true;
      ready = true;
      el.appendChild(renderer.domElement);
      el.dataset.rendered = 'true';
      frame = requestAnimationFrame(render);
    });
    const onLost = () => { ready = false; el.removeAttribute('data-rendered'); renderer.domElement.remove(); };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.remove();
      el.removeAttribute('data-rendered');
      texture.dispose(); sphere.dispose(); surface.dispose(); atmosphere.dispose();
      markerGeometry.dispose(); markerMaterial.dispose(); pulseGeometry.dispose(); pulseMaterial.dispose();
      routeGeometry.dispose(); routeMaterial.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="sp-globe" ref={host} aria-hidden="true">
      <div className={`sp-globe-fallback ${reveal ? 'sp-globe-revealed' : idle ? 'sp-globe-idle' : ''}`}
        style={{ '--city-x': `${50 + lon / 3.6}%`, '--city-y': `${50 - lat / 1.8}%` } as React.CSSProperties} />
    </div>
  );
}
