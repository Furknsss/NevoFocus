import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { MapPin, Plane } from 'lucide-react';
import * as THREE from 'three';
import { airportAtlasArc, airportAtlasPoint, cameraSweep, clamp01, greatCirclePoint, frameFlightProgress, globePixelRatio, PARTNER_SCAN_MS, smoothStep, unitFromPoint, type Airframe } from './flightMotion';
import { countryLabel, type Airport, type Point } from './worldCatalog';

const mapUrl = '/study-partner/world-v2.webp';
let globeImage: Promise<HTMLImageElement> | undefined;
function loadGlobeImage() {
  return globeImage ??= new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => { void image.decode().catch(() => {}).then(() => resolve(image)); };
    image.onerror = reject;
    image.src = mapUrl;
  }).catch((error) => { globeImage = undefined; throw error; });
}
export function warmGlobeImage() { void loadGlobeImage().catch(() => {}); }
let pendingInsets: Promise<Record<string,string>> | undefined;
function airportInsets() {
  return pendingInsets ??= import('./airportInsets.json').then(m=>m.default).catch(()=>{pendingInsets=undefined;return {};});
}
const routeSteps = 100;
const up = new THREE.Vector3(0, 1, 0);
const front = new THREE.Vector3(0, 0, 1);
const keyOffset = new THREE.Vector3(-1.8, 2.3, .55);
const visualPoint = (point: Point, out: THREE.Vector3, radius = 1) => out.set(...unitFromPoint(point)).multiplyScalar(radius);
const arcRadius = (progress: number) => 1.041 + Math.sin(Math.PI * progress) * .11;
const turnDelta = (from: number, to: number) => (((to - from + 180) % 360) + 360) % 360 - 180;
const flatX = (lon: number) => (lon + 180) * 1000 / 360;
const flatY = (lat: number) => (90 - lat) * 500 / 180;
export function AirportAtlas({ airport, origin, leg, selecting, round }: {
  airport?: Airport; origin?: Airport; leg: 'origin' | 'arrival'; selecting: boolean; round: number;
}) {
  const [insets,setInsets]=useState<Record<string,string>>({});
  const code=airport?.code;
  useEffect(()=>{if(!code)return;let active=true;void airportInsets().then(detail=>{if(active)setInsets(detail);});return()=>{active=false;};},[code]);
  const detail=code && insets[code];
  const pin = airport && airportAtlasPoint(airport);
  const start = origin && airportAtlasPoint(origin);
  const arc = useMemo(() => airport && origin ? airportAtlasArc(origin, airport) : null, [airport, origin]);
  return <div className="rf-picker" data-selecting={selecting} aria-label="Dünya havalimanları haritası">
    <div className="rf-picker-bar">
      <b>{airport ? leg === 'origin' ? '01 / KALKIŞ' : '02 / VARIŞ' : 'COĞRAFİ ROTA'}</b>
      <span><i />{selecting ? 'Havalimanına kilitleniyor' : airport ? 'Konum doğrulandı' : 'Harita hazır'}</span>
    </div>
    <div className="rf-picker-map">
      <img src={mapUrl} alt="" width="1000" height="500" fetchPriority="high" draggable={false} />
      {arc && start && <svg viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true">
        {[-1000,0,1000].map(offset => <polyline key={offset} points={arc} transform={`translate(${offset} 0)`} vectorEffect="non-scaling-stroke" />)}
        <circle cx={start.x * 1000} cy={start.y * 500} r={6} />
      </svg>}
      {detail && pin && <div className="rf-picker-inset" data-side={pin.x>.59 && pin.y<.56?'left':'right'} aria-label="Havalimanı kıyı yakın görünümü">
        <svg viewBox="0 0 100 68" aria-hidden="true"><path d={detail}/></svg><b>{code} · YAKIN</b>
      </div>}
      {airport && pin && <div className="rf-picker-pin" key={`${round}/${leg}`} data-airport={airport.code}
        style={{left:`${pin.x * 100}%`,top:`${pin.y * 100}%`}} aria-hidden="true">
        <i /><span><MapPin size={30} strokeWidth={1.8} /></span>
      </div>}
    </div>
    <div className="rf-picker-footer">
      <span>{airport && !selecting ? `${airport.city}, ${countryLabel(airport.country)}` : 'DÜNYA · GERÇEK HAVALİMANLARI'}</span>
      <b>{airport && !selecting ? airport.code : 'IATA'}</b>
    </div>
  </div>;
}

function makePlaneTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const gradient = ctx.createLinearGradient(0, 30, 0, 170);
  gradient.addColorStop(0, '#fff9ed'); gradient.addColorStop(1, '#f9bd91');
  const silhouette = new Path2D('M96 22c7 0 11 12 12 24l2 35 54 37v16l-55-18v30l17 18v12l-30-9-30 9v-12l17-18v-30l-55 18v-16l54-37 2-35c1-12 5-24 12-24z');
  ctx.shadowColor = '#ff9f6d'; ctx.shadowBlur = 22; ctx.fillStyle = gradient; ctx.fill(silhouette);
  ctx.shadowBlur = 0; ctx.lineWidth = 3; ctx.strokeStyle = '#33192e'; ctx.stroke(silhouette);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function PartnerGlobe({ lat, lon, reveal, routeFrom, idle = false, airframe, scanMs = PARTNER_SCAN_MS, scanKey = 0, onVisualReady }:
  Point & { reveal: boolean; routeFrom?: Point; idle?: boolean; airframe?: Airframe; scanMs?: number; scanKey?: string | number; onVisualReady?: () => void }) {
  const [webglVisible, setWebglVisible] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const options = useRef({ lat, lon, reveal, routeFrom, idle, airframe, scanMs, scanKey });
  const wake = useRef<(() => void) | null>(null);
  const readyCallback = useRef(onVisualReady);
  useEffect(() => { readyCallback.current = onVisualReady; }, [onVisualReady]);
  useEffect(() => {
    options.current = { lat, lon, reveal, routeFrom, idle, airframe, scanMs, scanKey };
    wake.current?.();
  }, [lat, lon, reveal, routeFrom, idle, airframe, scanMs, scanKey]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: !touch, powerPreference: 'default' });
    } catch {
      readyCallback.current?.();
      return;
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
    camera.up.copy(up);
    const scene = new THREE.Scene();
    const sphere = new THREE.SphereGeometry(1, touch ? 48 : 64, touch ? 32 : 44);
    const surface = new THREE.MeshPhongMaterial({ color: '#ffffff', specular: '#315fa7', shininess: 24 });
    scene.add(new THREE.Mesh(sphere, surface), new THREE.AmbientLight('#b4d7ff', 1.16));
    const key = new THREE.DirectionalLight('#e1eeff', 1.95);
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
          float rim = pow(1.0 - max(0.0, dot(normalize(vNormal), normalize(vView))), 3.0);
          gl_FragColor = vec4(0.18, 0.54, 1.0, rim * 0.68);
        }`,
    });
    const halo = new THREE.Mesh(sphere, atmosphere);
    halo.scale.setScalar(1.027);
    scene.add(halo);
    const markerGeometry = new THREE.SphereGeometry(.016, 12, 8);
    const endMaterial = new THREE.MeshBasicMaterial({ color: '#ffca9e' });
    const startMaterial = new THREE.MeshBasicMaterial({ color: '#a0e8ff' });
    const marker = new THREE.Mesh(markerGeometry, endMaterial);
    const departure = new THREE.Mesh(markerGeometry, startMaterial);
    const pulseGeometry = new THREE.RingGeometry(.023, .028, 44);
    const pulseMaterial = new THREE.MeshBasicMaterial({ color: '#ffd3a4', side: THREE.DoubleSide, transparent: true, depthWrite: false });
    const pulse = new THREE.Mesh(pulseGeometry, pulseMaterial);

    const routeGeometry = new THREE.BufferGeometry();
    const pathMaterial = new THREE.LineBasicMaterial({ color: '#b8d5f7', transparent: true, opacity: .66 });
    const routeLine = new THREE.Line(routeGeometry, pathMaterial);
    const traveledGeometry = new THREE.BufferGeometry();
    const traveledMaterial = new THREE.LineBasicMaterial({ color: '#ffd0a5' });
    const traveled = new THREE.Line(traveledGeometry, traveledMaterial);
    const planeTexture = makePlaneTexture();
    const planeMaterial = new THREE.SpriteMaterial({ map: planeTexture, transparent: true, depthWrite: false, color: '#ffffff' });
    const plane = new THREE.Sprite(planeMaterial);
    plane.renderOrder = 5;
    scene.add(marker, pulse, departure, routeLine, traveled, plane);

    let signature = '', frame = 0, disposed = false, ready = false, revealAt = 0, airframeAt = 0;
    let activeState: Airframe['state'] | undefined;
    let followAt = 0;
    const setupAt = performance.now();
    let lastDraw = 0, cameraLon = options.current.lon + 46, cameraLat = options.current.lat * .51, radius = 4;
    let presented = false;
    const present = () => {
      if (!presented) {
        presented = true;
        readyCallback.current?.();
      }
    };
    const fallbackLimit = window.setTimeout(present, 1450);
    let lastFrame = 0, slowFrames = 0, quality = 1, width = 0, height = 0;
    let pixelRatio = 0;
    const updateBuffer = (w: number, h: number) => {
      const nextRatio = globePixelRatio(w, h, window.devicePixelRatio, touch, quality);
      if (pixelRatio !== nextRatio || width !== w || height !== h) {
        width = w; height = h; pixelRatio = nextRatio;
        renderer.setDrawingBufferSize(w, h, nextRatio);
      }
    };
    let drawnProgress = options.current.airframe?.progress ?? 0;
    let observedScanKey: string | number | undefined;
    let scanStarted = setupAt, scanOriginLon = cameraLon, scanOriginLat = cameraLat;
    let routeCenter: Point = { lat: 0, lon: 0 };
    const ringPosition = new THREE.Vector3(), targetCamera = new THREE.Vector3(), viewAim = new THREE.Vector3();
    const planeScreen = new THREE.Vector3(), nextScreen = new THREE.Vector3(), previousScreen = new THREE.Vector3();

    const draw = (stamp: number) => {
      frame = 0;
      if (disposed || !ready || document.hidden) return;
      // Let the browser present at its native cadence. A hard 30 ms cutoff
      // creates an uneven cadence on 90/120 Hz screens and caps 60 Hz to 30 fps.
      const interval = lastFrame ? stamp - lastFrame : 0;
      lastFrame = stamp;
      if (interval > 0 && interval < 120 && !reduce.matches) {
        slowFrames = interval > 22 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
        if (slowFrames >= 8 && quality > .64) {
          quality = Math.max(.64, quality * .84);
          slowFrames = 0;
          updateBuffer(width, height);
        }
      } else slowFrames = 0;
      const dt = lastDraw ? Math.min(64, stamp - lastDraw) : 16.67;
      lastDraw = stamp;
      const target = options.current;
      const from = target.routeFrom;
      const { airframe } = target;
      const elapsed = stamp - setupAt;
      if (target.reveal && !revealAt) revealAt = stamp;
      if (!target.reveal) revealAt = 0;
      if (airframe?.state !== activeState) { activeState = airframe?.state; airframeAt = stamp; }
      if (airframe && !followAt) followAt = stamp;
      if (!airframe) followAt = 0;
      const revealAge = revealAt ? stamp - revealAt : 0;
      const modeAge = stamp - airframeAt;
      const showRoute = !!from && target.reveal && (reduce.matches || !!airframe || revealAge > 460);
      if (from && showRoute) {
        const next = `${from.lat}/${from.lon}/${target.lat}/${target.lon}`;
        if (signature !== next) {
          const points = Array.from({ length: routeSteps + 1 }, (_, i) => {
            const f = i / routeSteps;
            return visualPoint(greatCirclePoint(from, target, f), new THREE.Vector3(), arcRadius(f));
          });
          routeGeometry.setFromPoints(points); routeGeometry.computeBoundingSphere();
          traveledGeometry.setFromPoints(points); traveledGeometry.computeBoundingSphere();
          visualPoint(from, departure.position, 1.036);
          routeCenter = greatCirclePoint(from, target, .51);
          signature = next;
        }
      }
      routeLine.visible = departure.visible = showRoute;
      plane.visible = !!planeTexture && showRoute && !!airframe;
      traveled.visible = plane.visible;
      if (observedScanKey !== target.scanKey) {
        observedScanKey = target.scanKey;
        scanStarted = stamp;
        scanOriginLon = cameraLon;
        scanOriginLat = cameraLat;
      }
      let cameraPoint: Point = { lat: target.lat * .51, lon: target.lon + 46 };
      let wantedRadius = 4.1;
      if (!target.idle && !target.reveal && !reduce.matches) {
        const sweepAge = stamp - scanStarted, step = smoothStep(sweepAge / target.scanMs);
        cameraPoint = {
          lat: scanOriginLat + (target.lat - scanOriginLat) * step + Math.sin(Math.PI * step) * 12,
          lon: cameraSweep(scanOriginLon, target.lon, sweepAge, target.scanMs),
        };
        wantedRadius = 4.07;
      } else if (target.reveal) {
        cameraPoint = target;
        wantedRadius = 3.5;
      }
      if (from && showRoute && !airframe) {
        // Hold the selected airport, then ease towards the route overview.
        const mix = reduce.matches ? 1 : smoothStep((revealAge - 620) / 940);
        cameraPoint = { lat: target.lat + (routeCenter.lat - target.lat) * mix,
          lon: target.lon + turnDelta(target.lon, routeCenter.lon) * mix };
        wantedRadius = 3.5 + (3.82 - 3.5) * mix;
      }
      if (from && showRoute && airframe) {
        const desiredProgress = frameFlightProgress(airframe, Date.now());
        if (airframe.state === 'airborne' && Math.abs(desiredProgress - drawnProgress) < .055 && !reduce.matches) {
          drawnProgress += (desiredProgress - drawnProgress) * (1 - Math.exp(-dt / 150));
        } else if (airframe.state === 'arrived' && modeAge < 1350 && !reduce.matches) {
          drawnProgress += (1 - drawnProgress) * (1 - Math.exp(-dt / 140));
        } else {
          drawnProgress = desiredProgress;
        }
        const point = greatCirclePoint(from, target, drawnProgress);
        cameraPoint = point;
        // Bring the globe nearer once a flight starts; keep the same framing while paused.
        wantedRadius = airframe.state === 'arrived' ? 2.47 : 2.31;
        const lift = airframe.state === 'airborne' && drawnProgress < .015
          ? smoothStep(modeAge / 2000) * .045 * (1 - drawnProgress / .015) : 0;
        visualPoint(point, plane.position, arcRadius(drawnProgress) + .035 + lift);
        const iconSize = airframe.state === 'arrived' ? .108 : .119;
        plane.scale.setScalar(iconSize * Math.min(1.24, Math.max(1, 1 / camera.aspect)));
        traveledGeometry.setDrawRange(0, Math.max(1, Math.floor(drawnProgress * routeSteps) + 1));
      }
      const fade = reduce.matches ? 1 : 1 - Math.exp(-dt / (target.reveal ? 290 : 95));
      cameraLon += turnDelta(cameraLon, cameraPoint.lon) * fade;
      cameraLat += (cameraPoint.lat - cameraLat) * fade;
      radius += (wantedRadius - radius) * fade;
      visualPoint({ lat: Math.max(-87, Math.min(87, cameraLat)), lon: cameraLon }, targetCamera, radius);
      camera.position.copy(targetCamera);
      viewAim.set(0, 0, 0);
      if (airframe && from && showRoute) {
        // Aim at the actual sprite, not a point ahead of the aircraft.
        const blend = reduce.matches ? 1 : smoothStep((stamp - followAt) / 650);
        viewAim.copy(plane.position).multiplyScalar(blend);
      }
      camera.lookAt(viewAim); camera.updateMatrixWorld();
      key.position.copy(camera.position).add(keyOffset);

      if (from && plane.visible) {
        const advance = Math.min(1, drawnProgress + .006), behind = Math.max(0, drawnProgress - .006);
        visualPoint(greatCirclePoint(from, target, advance), nextScreen, arcRadius(advance) + .035).project(camera);
        visualPoint(greatCirclePoint(from, target, behind), previousScreen, arcRadius(behind) + .035).project(camera);
        planeScreen.copy(plane.position).project(camera);
        planeMaterial.rotation = Math.atan2((previousScreen.x - nextScreen.x) * camera.aspect, nextScreen.y - previousScreen.y);
        plane.visible = Math.abs(planeScreen.x) < 1.19 && Math.abs(planeScreen.y) < 1.19;
      }
      visualPoint(target, marker.position, 1.037);
      visualPoint(target, ringPosition);
      pulse.position.copy(ringPosition).multiplyScalar(1.044);
      pulse.quaternion.setFromUnitVectors(front, ringPosition);
      const appear = target.reveal && (reduce.matches || revealAge > 140 || !!airframe);
      marker.visible = appear;
      const ringAge = airframe?.state === 'arrived' ? modeAge : revealAge;
      pulse.visible = appear && (!airframe || airframe.state === 'arrived') && ringAge <= 2250;
      const pulsePhase = reduce.matches ? .24 : (ringAge % 900) / 900;
      pulse.scale.setScalar(1.2 + pulsePhase * 2.6);
      pulseMaterial.opacity = .88 * (1 - pulsePhase);
      renderer.render(scene, camera);
      if (el.dataset.rendered !== 'true') {
        el.dataset.rendered = 'true';
        setWebglVisible(true);
      }
      present();
      if (airframe) {
        const displayed = drawnProgress.toFixed(5);
        if (el.dataset.drawnProgress !== displayed) el.dataset.drawnProgress = displayed;
      }
      const scanning = !target.idle && !target.reveal && stamp - scanStarted < target.scanMs + 700;
      if (!reduce.matches && (scanning || (target.idle && elapsed < 700) ||
          (target.reveal && !airframe && revealAge < 2600) ||
          airframe?.state === 'airborne' || (airframe && modeAge < 2350))) schedule();
    };
    function schedule() { if (ready && !frame && !disposed && !document.hidden) frame = requestAnimationFrame(draw); }
    wake.current = schedule;
    const resize = () => {
      const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      updateBuffer(w, h);
      schedule();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el); resize();
    const onVisibility = () => {
      // Background throttling is not a signal that this GPU needs a lower texture resolution.
      lastFrame = 0;
      slowFrames = 0;
      if (document.hidden) { cancelAnimationFrame(frame); frame = 0; }
      else schedule();
    };
    reduce.addEventListener('change', schedule);
    document.addEventListener('visibilitychange', onVisibility);
    let texture: THREE.Texture | undefined;
    let lost = false;
    void loadGlobeImage().then((image) => {
      if (disposed || lost) return;
      texture = new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(touch ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
      texture.needsUpdate = true;
      surface.map = texture;
      surface.needsUpdate = true;
      renderer.initTexture(texture);
      ready = true;
      el.appendChild(renderer.domElement);
      schedule();
    }).catch(() => { if (!disposed) present(); });
    const onLost = () => {
      lost = true; ready = false;
      setWebglVisible(false);
      delete el.dataset.rendered;
      delete el.dataset.drawnProgress;
      renderer.domElement.remove();
      present();
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    return () => {
      disposed = true; wake.current = null; clearTimeout(fallbackLimit); cancelAnimationFrame(frame); observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility); reduce.removeEventListener('change', schedule);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.remove(); delete el.dataset.rendered; delete el.dataset.drawnProgress;
      texture?.dispose(); sphere.dispose(); surface.dispose(); atmosphere.dispose();
      markerGeometry.dispose(); endMaterial.dispose(); startMaterial.dispose(); pulseGeometry.dispose(); pulseMaterial.dispose();
      routeGeometry.dispose(); pathMaterial.dispose(); traveledGeometry.dispose(); traveledMaterial.dispose();
      planeTexture?.dispose(); planeMaterial.dispose(); renderer.dispose(); renderer.forceContextLoss();
    };
  }, []);

  const flatLine = useMemo(() => !webglVisible && routeFrom ? airportAtlasArc(routeFrom, { lat, lon }) : '', [webglVisible, routeFrom, lat, lon]);
  const position = !webglVisible && routeFrom && airframe ? greatCirclePoint(routeFrom, { lat, lon }, airframe.progress) : null;
  const fallbackZoom = airframe?.state === 'arrived' ? 1.65 : 2.08;
  const fallbackLon = position && routeFrom ? routeFrom.lon + turnDelta(routeFrom.lon, position.lon) : 0;
  const flatAngle = (() => {
    if (webglVisible || !routeFrom || !airframe) return 0;
    const a = greatCirclePoint(routeFrom, {lat, lon}, Math.max(0, airframe.progress - .005));
    const b = greatCirclePoint(routeFrom, {lat, lon}, Math.min(1, airframe.progress + .005));
    return Math.atan2(turnDelta(a.lon, b.lon), b.lat - a.lat) * 180 / Math.PI;
  })();
  return (
    <div className="sp-globe" ref={host} aria-hidden="true">
      <div className={`sp-globe-fallback ${reveal ? 'sp-globe-revealed' : idle ? 'sp-globe-idle' : ''}`}
        style={{ '--city-x': `${50 + lon / 3.6}%`, '--city-y': `${50 - lat / 1.8}%`, '--scan-duration': `${scanMs}ms` } as CSSProperties}>
        <div className="sp-fallback-map" key={scanKey} />
      </div>
      {position && routeFrom && <div className="rf-flat-map" data-moving={airframe?.state === 'airborne'}>
        <div className="rf-flat-pan" style={{
          '--flat-map-width': `${fallbackZoom * 100}%`, '--flat-map-height': `${fallbackZoom * 100}%`,
          '--flat-pan-x': `${50 / fallbackZoom - flatX(fallbackLon) / 10}%`,
          '--flat-pan-y': `${50 / fallbackZoom - flatY(position.lat) / 5}%`,
        } as CSSProperties}>
          {[-1, 0, 1].map(tile => <div className="rf-flat-tile" key={tile} style={{ left: `${tile * 100}%` }}>
            <svg className="rf-flat-route" viewBox="0 0 1000 500" preserveAspectRatio="none">
              {[-1000, 0, 1000].map(offset => <polyline key={offset} points={flatLine} transform={`translate(${offset} 0)`} />)}
              <circle cx={flatX(routeFrom.lon)} cy={flatY(routeFrom.lat)} r="5" />
              <circle cx={flatX(lon)} cy={flatY(lat)} r="5" data-destination="true" />
            </svg>
          </div>)}
        </div>
        <Plane className="rf-flat-aircraft" style={{ '--flat-heading': `${flatAngle - 45}deg` } as CSSProperties} size={26} />
      </div>}
    </div>
  );
}
