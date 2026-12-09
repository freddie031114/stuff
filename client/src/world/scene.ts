import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CalendarEntry, CharacterLive, ItemView, MapData, Season, TickMessage } from '@town/shared';
import { buildTerrain, type Terrain } from './terrain';
import { buildBuildings, setWindowLight, updateBuildingFade, type BuildingView, type LightRegistry } from './buildings';
import { buildLife, type Life } from './life';
import { buildDecorations, buildObjects, itemMesh, type PropsResult } from './props';
import { buildCharacter, type CharacterView } from './characters';
import { buildAtmosphere, buildSky, WEATHER_LOOK, type Atmosphere, type Sky, type WeatherLook } from './daynight';
import type { CharInfo } from '../net/store';

export interface SceneCallbacks {
  onSelect(id: string | null): void;
}

export class TownScene {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  terrain!: Terrain;
  buildings: BuildingView[] = [];
  props!: PropsResult;
  sky!: Sky;
  atmosphere!: Atmosphere;
  reg: LightRegistry = { windows: [], glow: [] };
  chars = new Map<string, CharacterView>();
  items = new Map<number, THREE.Group>();
  itemsGroup = new THREE.Group();
  objectMap = new Map<string, THREE.Group>();
  clock = new THREE.Clock();
  map: MapData;
  follow: string | null = null;
  selectedRing: THREE.Mesh;
  tickSeconds = 4;
  speed = 1;
  paused = false;
  // clock interpolation
  gameMinuteAtTick = 7 * 60;
  minutesPerTick = 5;
  tickWall = 0;
  hourOverride: number | null = null;
  weatherOverride: string | null = null;
  /** screenshots/tests: force a season regardless of the server's calendar */
  seasonOverride: Season | null = null;
  private serverSeason: Season = 'spring';
  private season: Season | null = null;
  /** screenshots/tests: pretend these calendar events are on */
  eventOverride: string[] | null = null;
  private life!: Life;
  private calendar: CalendarEntry[] = [];
  private weekday = 0;
  weather: WeatherLook = { ...WEATHER_LOOK.clear };
  weatherTarget: WeatherLook = { ...WEATHER_LOOK.clear };
  time = 0;
  frames = 0;
  fps = 60;
  private fpsAcc = 0;
  private raf = 0;
  private cb: SceneCallbacks;
  private overview = new THREE.Vector3();
  private camGoal: { target: THREE.Vector3; dist: number } | null = null;
  private reducedMotion = false;
  private quality: 'high' | 'low' = 'high';
  private ptr = { x: 0, y: 0, t: 0 };
  private lastPaused = false;
  private lastStatusCount = 0;
  private shadowFrame = 0;

  constructor(host: HTMLElement, map: MapData, infos: Record<string, CharInfo>, cb: SceneCallbacks) {
    this.map = map;
    this.cb = cb;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const lowEnd = (navigator.hardwareConcurrency ?? 4) <= 2 || /Mobi|Android/i.test(navigator.userAgent);
    this.quality = lowEnd ? 'low' : 'high';
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality === 'low' ? 1.25 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute('aria-label', 'A small 3D town with characters going about their day');
    this.renderer = renderer;

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 400);
    this.overview.set(map.width / 2, 0, map.height / 2 + 1);
    this.camera.position.set(map.width / 2 - 14, 36, map.height / 2 + 36);
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.target.copy(this.overview);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.25;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 62;
    this.controls.screenSpacePanning = false;
    this.controls.panSpeed = 0.9;
    this.controls.rotateSpeed = 0.7;
    this.controls.update();

    // ---- world
    this.scene.add(this.itemsGroup);
    this.terrain = buildTerrain(map);
    this.scene.add(this.terrain.group);
    const b = buildBuildings(map, this.reg);
    this.buildings = b.buildings;
    this.scene.add(b.group);
    this.props = buildDecorations(map, this.reg);
    this.scene.add(this.props.group);
    const o = buildObjects(map);
    this.scene.add(o.group);
    this.objectMap = o.byId;
    this.sky = buildSky(this.scene, { w: map.width, h: map.height });
    const smoke = this.buildings.filter((x) => x.chimneyTop).map((x) => x.chimneyTop!.clone().add(x.group.position));
    const wm = this.terrain.waterMesh;
    this.life = buildLife(map, wm ? { cx: wm.position.x, cz: wm.position.z, hw: wm.scale.x / 2 - 0.5, hh: wm.scale.z / 2 - 0.5 } : null);
    this.scene.add(this.life.group);
    this.atmosphere = buildAtmosphere({ w: map.width, h: map.height }, smoke);
    this.scene.add(this.atmosphere.group);

    // selection ring
    this.selectedRing = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.44, 28), new THREE.MeshBasicMaterial({ color: '#ffe38a', transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }));
    this.selectedRing.rotation.x = -Math.PI / 2;
    this.selectedRing.renderOrder = 9;
    this.selectedRing.visible = false;
    this.scene.add(this.selectedRing);

    // characters
    for (const info of Object.values(infos)) {
      const v = buildCharacter(info.id, info.name, info.appearance, info.appearance.outfit);
      this.chars.set(info.id, v);
      this.scene.add(v.root);
    }
    this.nameHouses(infos);
    this.renderer.getDrawingBufferSize(new THREE.Vector2());

    this.bindInput();
    window.addEventListener('resize', this.resize);
    this.resize();
    this.clock.start();
    this.loop();
  }

  nameHouses(infos: Record<string, CharInfo>, homes?: Record<string, string>) {
    if (!homes) return;
    for (const b of this.buildings) {
      if (!b.nameplate) continue;
      const owner = Object.entries(homes).find(([, h]) => h === b.id)?.[0];
      if (owner && infos[owner]) b.nameplate.set(infos[owner].name.split(' ')[0]);
    }
  }

  // ------------------------------------------------------------- input
  private raycaster = new THREE.Raycaster();
  private bindInput() {
    const el = this.renderer.domElement;
    el.addEventListener('wheel', () => (this.lastUserInputAt = performance.now()), { passive: true });
    el.addEventListener('pointerdown', (e) => {
      this.lastUserInputAt = performance.now();
      this.ptr = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.camGoal = null;
    });
    el.addEventListener('pointerup', (e) => {
      const moved = Math.hypot(e.clientX - this.ptr.x, e.clientY - this.ptr.y);
      if (moved > 6 || performance.now() - this.ptr.t > 450) return;
      const hit = this.pick(e.clientX, e.clientY);
      if (hit) this.select(hit);
    });
    el.addEventListener('dblclick', (e) => {
      if (this.pick(e.clientX, e.clientY)) return;
      this.release();
    });
  }
  pick(cx: number, cy: number): string | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects([...this.chars.values()].filter((c) => c.root.visible).map((c) => c.hit), false);
    return hits.length ? (hits[0].object.userData.charId as string) : null;
  }
  select(id: string | null, follow = true) {
    this.follow = follow ? id : null;
    this.cb.onSelect(id);
    if (id && follow) {
      this.controls.minDistance = 4;
      if (this.camera.position.distanceTo(this.controls.target) > 22) {
        const dir = this.camera.position.clone().sub(this.controls.target).normalize();
        this.camGoal = { target: this.controls.target.clone(), dist: 14 };
        void dir;
      }
    }
  }
  /** Stack speech bubbles of nearby talkers upwards so they never sit on top of each other. */
  private layoutBubbles() {
    const el = this.renderer.domElement;
    const H = el.clientHeight || 1;
    const W = el.clientWidth || 1;
    const talkers = [...this.chars.values()].filter((c) => c.root.visible && c.getBubble());
    for (const c of this.chars.values()) if (!c.getBubble()) c.bubbleLift = 0;
    if (!talkers.length) return;
    const fov = THREE.MathUtils.degToRad((this.camera as THREE.PerspectiveCamera).fov);
    const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
    const v = new THREE.Vector3();
    talkers.sort((a, b) => b.speechTimer - a.speechTimer); // older bubbles keep their place, newer ones move up
    for (const c of talkers) {
      const b = c.getBubble()!;
      const dist = Math.max(1, this.camera.position.distanceTo(c.root.position));
      const wpp = (2 * dist * Math.tan(fov / 2)) / H; // world units per screen pixel at that distance
      const bw = (b.scale.x * 1.3) / wpp;
      const bh = (b.scale.y * 1.3) / wpp;
      v.copy(c.root.position).setY(c.root.position.y + 2.4).project(this.camera);
      const sx = (v.x * 0.5 + 0.5) * W;
      const sy = (-v.y * 0.5 + 0.5) * H;
      let lift = 0;
      for (let guard = 0; guard < 6; guard++) {
        const hit = placed.some((p) => Math.abs(p.x - sx) < (p.w + bw) / 2 && Math.abs(p.y - (sy - lift)) < (p.h + bh) / 2);
        if (!hit) break;
        lift += bh * 0.95;
      }
      placed.push({ x: sx, y: sy - lift, w: bw, h: bh });
      const target = (lift * wpp) / 1.3;
      c.bubbleLift += (target - c.bubbleLift) * 0.2;
    }
  }
  /** performance.now() of the last time a person touched the camera (the tour director steps aside then) */
  lastUserInputAt = -1e9;
  /** Camera follows someone without opening their panel (used by the tour). */
  tourFollow(id: string) {
    this.follow = id;
    this.controls.minDistance = 4;
    this.camGoal = { target: this.controls.target.clone(), dist: 13 };
  }
  release() {
    this.follow = null;
    this.cb.onSelect(null);
    this.camGoal = { target: this.overview.clone(), dist: 38 };
  }
  focusPoint(x: number, z: number, dist = 16) {
    this.follow = null;
    this.camGoal = { target: new THREE.Vector3(x, 0, z), dist };
  }
  focusLocation(id: string) {
    const l = this.map.locations.find((x) => x.id === id);
    if (l) this.focusPoint(l.bounds.x + l.bounds.w / 2, l.bounds.y + l.bounds.h / 2, l.building ? 15 : 17);
  }
  /** A newcomer arrived while the page was open. */
  addCharacter(info: CharInfo) {
    if (this.chars.has(info.id)) return;
    const v = buildCharacter(info.id, info.name, info.appearance, info.appearance.outfit);
    this.chars.set(info.id, v);
    this.scene.add(v.root);
  }
  focusChar(id: string) {
    this.select(id, true);
  }

  // ------------------------------------------------------------- data in
  applyTick(m: Pick<TickMessage, 'tick' | 'time' | 'weather' | 'tickMs' | 'paused' | 'speed' | 'chars' | 'items'>, minutesPerTick = 5) {
    this.paused = m.paused;
    this.speed = m.speed || 1;
    this.tickSeconds = Math.max(0.25, m.tickMs / 1000);
    this.minutesPerTick = minutesPerTick;
    this.gameMinuteAtTick = m.time.minuteOfDay;
    this.weekday = m.time.weekday;
    this.serverSeason = m.time.season ?? 'spring';
    this.tickWall = this.time;
    this.weatherTarget = WEATHER_LOOK[this.weatherOverride ?? m.weather] ?? WEATHER_LOOK.clear;
    const byPos = new Map<string, CharacterLive>();
    for (const c of m.chars) {
      const v = this.chars.get(c.id);
      if (!v) continue;
      v.setLive(c, this.tickSeconds, Math.max(4, Math.min(8, this.tickSeconds * 0.9)));
      byPos.set(c.id, c);
    }
    // talking partners face each other
    for (const c of m.chars) {
      if (c.status !== 'talking') continue;
      let best: CharacterLive | null = null;
      let bd = 9;
      for (const o of m.chars) {
        if (o.id === c.id || o.status !== 'talking') continue;
        const d = Math.hypot(o.x - c.x, o.y - c.y);
        if (d < bd) (bd = d), (best = o);
      }
      if (best) this.chars.get(c.id)?.setFacing(best.x + 0.5, best.y + 0.5);
    }
    if (m.items) this.syncItems(m.items);
  }

  syncItems(items: ItemView[]) {
    const seen = new Set<number>();
    for (const it of items) {
      if (it.claimedBy) continue;
      seen.add(it.id);
      if (!this.items.has(it.id)) {
        const g = itemMesh(it.kind, it.name, it.sub);
        g.position.set(it.x + 0.5, 0.06, it.y + 0.5);
        this.itemsGroup.add(g);
        this.items.set(it.id, g);
      }
    }
    for (const [id, g] of this.items)
      if (!seen.has(id)) {
        this.itemsGroup.remove(g);
        this.items.delete(id);
      }
  }

  // ------------------------------------------------------------- frame loop
  resize = () => {
    const host = this.renderer.domElement.parentElement!;
    const w = host.clientWidth || window.innerWidth;
    const h = host.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    const db = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.sky?.setResolution(db.x, db.y);
    this.camera.aspect = w / h;
    // keep the town in view on tall (phone) screens
    this.camera.fov = w / h < 0.8 ? 58 : 42;
    this.applyInset(w, h);
  };

  private inset = 0;
  setBottomInset(px: number) {
    this.inset = px;
    const host = this.renderer.domElement.parentElement!;
    this.applyInset(host.clientWidth, host.clientHeight);
  }
  private applyInset(w: number, h: number) {
    if (this.inset > 0) this.camera.setViewOffset(w, h, 0, this.inset / 2, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  /** keyboard camera: pan along the ground (screen-relative) and zoom */
  nudge(dx: number, dz: number) {
    this.lastUserInputAt = performance.now();
    const f = new THREE.Vector3();
    this.camera.getWorldDirection(f);
    f.y = 0;
    f.normalize();
    const r = new THREE.Vector3(-f.z, 0, f.x);
    const move = f.multiplyScalar(-dz).add(r.multiplyScalar(dx));
    this.follow = null;
    this.camGoal = null;
    this.controls.target.add(move);
    this.camera.position.add(move);
  }
  zoomBy(factor: number) {
    this.lastUserInputAt = performance.now();
    const off = this.camera.position.clone().sub(this.controls.target);
    const len = Math.min(this.controls.maxDistance || 80, Math.max(this.controls.minDistance || 4, off.length() * factor));
    this.camera.position.copy(this.controls.target).add(off.setLength(len));
  }
  setCalendar(c: CalendarEntry[]) {
    this.calendar = c;
  }
  private activeEvents(hour: number): Set<string> {
    if (this.eventOverride) return new Set(this.eventOverride);
    return new Set(this.calendar.filter((e) => e.weekday === this.weekday && hour >= e.startHour && hour < e.endHour).map((e) => e.id));
  }

  gameHour(): number {
    const elapsed = this.paused ? 0 : (this.time - this.tickWall) / this.tickSeconds;
    const frac = Math.min(1, elapsed);
    return (this.gameMinuteAtTick + frac * this.minutesPerTick) / 60;
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.08, this.clock.getDelta());
    this.time += dt;
    this.frames++;
    this.fpsAcc += dt;
    if (this.fpsAcc >= 1) {
      this.fps = this.frames / this.fpsAcc;
      this.frames = 0;
      this.fpsAcc = 0;
    }
    this.step(dt);
    this.renderer.render(this.scene, this.camera);
  };

  step(dt: number) {
    const hour = this.hourOverride ?? this.gameHour();
    if (this.weatherOverride) this.weatherTarget = WEATHER_LOOK[this.weatherOverride] ?? WEATHER_LOOK.clear;
    const wantSeason = this.seasonOverride ?? this.serverSeason;
    if (wantSeason !== this.season) {
      this.season = wantSeason;
      this.terrain.setSeason(wantSeason);
      this.props.setSeason(wantSeason);
      this.atmosphere.setSeason(wantSeason);
      for (const b of this.buildings) if (b.snow) b.snow.visible = wantSeason === 'winter';
    }
    // ease weather
    const k = Math.min(1, dt * 0.6);
    for (const key of Object.keys(this.weather) as Array<keyof WeatherLook>) this.weather[key] += (this.weatherTarget[key] - this.weather[key]) * k;
    const sky = this.sky.update(hour, this.weather, this.time, this.camera, this.overview);
    setWindowLight(this.reg, Math.max(0, Math.min(1, (sky.night - 0.15) * 1.4 + this.weather.cloud * 0.12)), 0);
    const bulbOn = Math.min(1, sky.night * 1.3);
    for (const m of this.reg.glow) m.color.set('#6c6a63').lerp(new THREE.Color('#fff0b0'), bulbOn);
    this.props.update(this.time, Math.min(1, sky.night * 1.15 + this.weather.cloud * 0.1));
    this.terrain.updateWater(this.time, 0.35 + 0.65 * sky.day, this.sky.fog.color);
    this.atmosphere.update(dt, this.time, this.weather, sky.night, this.camera, this.controls.target);
    this.life.update(dt, this.time, { night: sky.night, rain: this.weather.rain, events: this.activeEvents(hour) });

    // things the villagers made gently turn / bob
    for (const g of this.items.values()) {
      const body = g.getObjectByName('itemBody');
      const spin = body?.getObjectByName('spin');
      if (spin) spin.rotation.z += dt * 1.2;
    }

    // characters + building occupancy
    const occ = new Map<string, number>();
    const wet = this.weather.rain > 0.35 || this.weather.snow > 0.35;
    for (const c of this.chars.values()) {
      c.inside = false;
      c.update(dt, this.time);
      const tx = c.pos.x;
      const tz = c.pos.z;
      for (const b of this.buildings) {
        const r = b.interior;
        if (tx >= r.x - 0.2 && tx <= r.x + r.w + 0.2 && tz >= r.y - 0.2 && tz <= r.y + r.h + 0.6) {
          occ.set(b.id, (occ.get(b.id) ?? 0) + 1);
          c.inside = true;
        }
      }
    }
    for (const c of this.chars.values()) c.umbrella = wet && !c.inside;
    this.layoutBubbles();
    for (const b of this.buildings) updateBuildingFade(b, ((occ.get(b.id) ?? 0) > 0 && this.focusInside(b)) || this.lookingInto(b), dt);

    // selection ring
    const sel = this.follow ? this.chars.get(this.follow) : null;
    this.selectedRing.visible = !!sel;
    if (sel) {
      this.selectedRing.position.set(sel.pos.x, 0.06, sel.pos.z);
      this.selectedRing.scale.setScalar(1 + Math.sin(this.time * 4) * 0.06);
    }

    // camera
    const speedLerp = this.reducedMotion ? 1 : Math.min(1, dt * 3);
    if (this.follow && sel) {
      const t = this.controls.target;
      const before = t.clone();
      t.x += (sel.pos.x - t.x) * Math.min(1, dt * 4);
      t.z += (sel.pos.z - t.z) * Math.min(1, dt * 4);
      t.y += (0.6 - t.y) * Math.min(1, dt * 4);
      this.camera.position.add(t.clone().sub(before));
    }
    if (this.camGoal) {
      const t = this.controls.target;
      const before = t.clone();
      t.lerp(this.camGoal.target, speedLerp);
      this.camera.position.add(t.clone().sub(before));
      const off = this.camera.position.clone().sub(t);
      const d = off.length();
      off.setLength(d + (this.camGoal.dist - d) * speedLerp);
      this.camera.position.copy(t).add(off);
      if (t.distanceTo(this.camGoal.target) < 0.05 && Math.abs(d - this.camGoal.dist) < 0.3) this.camGoal = null;
    }
    // keep the target inside the map
    this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, 2, this.map.width - 2);
    this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, 2, this.map.height - 2);
    this.controls.update();
  }

  /** only fade a building if the camera is looking at it from outside, or the followed char is inside */
  /** The camera is centred inside this building (e.g. after picking a creation in the Town panel): open it up. */
  private lookingInto(b: BuildingView): boolean {
    const t = this.controls.target;
    const r = b.interior;
    return t.x >= r.x && t.x <= r.x + r.w && t.z >= r.y && t.z <= r.y + r.h && this.camera.position.distanceTo(t) < 24;
  }

  private focusInside(_b: BuildingView): boolean {
    return true;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    this.renderer.dispose();
  }
}
