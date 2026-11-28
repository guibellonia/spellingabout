// Other worlds out in space: big faceted convex planets, each washed in its own colour, with
// crystals and boulders on the surface, some with a ring of floating stones. They pull you in
// when you fly close (PLANET.bodies), you can land and walk on them, and like everything else
// they can be cut: a sliced planet loses its gravity and its halves drift apart.
// From the ground they show as painted discs in the sky (the real meshes are beyond the far plane).
import * as THREE from 'three';
import { MAT, hullFromPoints, volumeCentroid, translateFaces, voussoir } from './convex.js';
import { PLANET } from './planet.js';
import { RNG } from './rng.js';
import { STYLES } from './alienarch.js';

const HUES = [0.02, 0.09, 0.3, 0.52, 0.66, 0.8, 0.93];
const NAMES = ['Ferrugem', 'Âmbar', 'Musgo', 'Maré', 'Anil', 'Ametista', 'Rosa'];

function sphereHull(rng, r, detail, jitter, mat) {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  const pos = ico.attributes.position, seen = new Set(), pts = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const s = r * (1 + rng.range(-jitter, jitter));
    pts.push([x * s, y * s, z * s]);
  }
  ico.dispose();
  return hullFromPoints(pts, mat);
}

export class Planets {
  constructor(g) {
    this.g = g;
    this.list = [];
  }

  get world() { return this.g.world; }

  build(seed) {
    const W = this.world, rng = new RNG((seed ^ 0x5bd1e995) >>> 0);
    this.list = [];
    PLANET.bodies = [];
    const n = 5;
    const hues = [...HUES].sort(() => rng.next() - 0.5).slice(0, n);
    const styles = Object.keys(STYLES).sort(() => rng.next() - 0.5);
    const used = [];
    for (let i = 0; i < n; i++) {
      // a direction away from the others, not hiding in the sun
      let dir = null;
      for (let t = 0; t < 40; t++) {
        const u = rng.range(-0.55, 0.9), a = rng.range(0, Math.PI * 2), s = Math.sqrt(1 - u * u);
        const d = new THREE.Vector3(Math.cos(a) * s, u, Math.sin(a) * s);
        if (d.dot(this.g.sunDir) > 0.93) continue;
        if (used.some((o) => o.dot(d) > 0.82)) continue;
        dir = d; break;
      }
      if (!dir) continue;
      used.push(dir);
      const r = rng.range(70, 165);
      const dist = rng.range(3000, 6200) + r;
      const c = PLANET.C.clone().addScaledVector(dir, dist);
      const hue = hues[i] + rng.range(-0.02, 0.02);
      const seed = hue + 3; // the shader reads fract(seed) as the hue
      const B = { id: W.buildings.length, kind: 'planet', active: false, pieces: new Set(), seed, sound: 'stone' };
      W.buildings.push(B);
      const faces = sphereHull(rng, r, r > 120 ? 4 : 3, 0.035, MAT.PLANET);
      const vc = volumeCentroid(faces);
      translateFaces(faces, vc.centroid.map((v) => -v));
      const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(0, 6), rng.range(0, 6), rng.range(0, 6)));
      W.addPiece({ faces, pos: c.clone(), quat: tilt, building: B, dynamic: false, home: true, volume: vc.volume, seed });
      const body = { c: c.clone(), r, g: 9, alive: true, B, hue, name: NAMES[HUES.indexOf(hues[i])] || 'Planeta', features: [] };
      PLANET.bodies.push(body);
      this.list.push(body);
      // the hull's face planes, to stand things exactly on its facets
      const qi = tilt.clone().invert();
      const planes = faces.map((f) => {
        const [a0, a1, a2] = f.v;
        const n = new THREE.Vector3(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]).cross(new THREE.Vector3(a2[0] - a0[0], a2[1] - a0[1], a2[2] - a0[2])).normalize();
        let d = n.x * a0[0] + n.y * a0[1] + n.z * a0[2];
        if (d < 0) { n.negate(); d = -d; }
        return { n, d };
      });
      body.surface = (dirW) => {
        const dl = dirW.clone().applyQuaternion(qi);
        let best = Infinity, bn = null;
        for (const pl of planes) {
          const nd = pl.n.dot(dl);
          if (nd < 1e-6) continue;
          const t = pl.d / nd;
          if (t < best) { best = t; bn = pl.n; }
        }
        return { dist: best, normal: bn.clone().applyQuaternion(tilt) };
      };
      // a town in this world's own style
      const styleKey = styles[i % styles.length];
      body.style = STYLES[styleKey].name;
      this.buildTown(body, styleKey, rng, seed);
      // crystals and boulders on the surface (their own groups, so cutting one doesn't free the world)
      const nf = Math.round(r * 0.12);
      for (let k = 0; k < nf; k++) {
        const u = rng.range(-1, 1), a = rng.range(0, Math.PI * 2), s = Math.sqrt(1 - u * u);
        const nrm = new THREE.Vector3(Math.cos(a) * s, u, Math.sin(a) * s);
        const crystal = rng.chance(0.55);
        const h = crystal ? rng.range(4, 14) : rng.range(2, 6);
        const w = crystal ? rng.range(0.8, 2.2) : rng.range(2, 5);
        const pts = [];
        const m = crystal ? 6 : 10;
        for (let j = 0; j < m; j++) {
          const aa = (j / m) * Math.PI * 2 + rng.range(-0.2, 0.2);
          pts.push([Math.cos(aa) * w * rng.range(0.8, 1.2), -2, Math.sin(aa) * w * rng.range(0.8, 1.2)]);
          if (!crystal) pts.push([Math.cos(aa) * w * 0.7, h * rng.range(0.6, 1), Math.sin(aa) * w * 0.7]);
        }
        if (crystal) pts.push([rng.range(-0.4, 0.4) * w, h, rng.range(-0.4, 0.4) * w]);
        const ff = hullFromPoints(pts, crystal ? MAT.CRYSTAL : MAT.PLANET);
        const fv = volumeCentroid(ff);
        translateFaces(ff, fv.centroid.map((v) => -v));
        const q = PLANET.alignUp(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.range(0, 6.28)), nrm);
        q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.25, 0.25), 0, rng.range(-0.25, 0.25))));
        const cen = new THREE.Vector3(...fv.centroid).applyQuaternion(q);
        const surf = body.surface(nrm);
        const wp = c.clone().addScaledVector(nrm, surf.dist - 0.6).add(cen);
        const FB = { id: W.buildings.length, kind: 'feature', active: false, pieces: new Set(), seed, sound: 'stone' };
        W.buildings.push(FB);
        W.addPiece({ faces: ff, pos: wp, quat: q, building: FB, dynamic: false, home: true, volume: fv.volume, seed });
        body.features.push(FB);
      }
      // a ring of floating stones around some worlds
      if (rng.chance(0.5)) {
        const RB = { id: W.buildings.length, kind: 'crust', active: false, pieces: new Set(), seed, sound: 'stone' };
        W.buildings.push(RB);
        const ri = r * rng.range(1.45, 1.7), ro = ri + r * rng.range(0.25, 0.45), segs = 28;
        const rq = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.5, 0.5), rng.range(0, 6), rng.range(-0.5, 0.5)));
        for (let k = 0; k < segs; k++) {
          if (rng.chance(0.15)) continue;
          const a0 = (k / segs) * Math.PI * 2 + 0.01, a1 = ((k + 1) / segs) * Math.PI * 2 - 0.01;
          const ff = voussoir(0, 0, ri, ro, a0, a1, -1.2, 1.2, MAT.PLANET);
          const fv = volumeCentroid(ff);
          translateFaces(ff, fv.centroid.map((v) => -v));
          // voussoir lies in the xy plane: turn it flat (into xz) and tilt the whole ring
          const q = rq.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
          const wp = new THREE.Vector3(...fv.centroid).applyQuaternion(q).add(c);
          W.addPiece({ faces: ff, pos: wp, quat: q, building: RB, dynamic: false, home: true, volume: fv.volume, seed });
        }
        body.features.push(RB);
      }
      // cut or shattered: the world loses its pull, its crust and rings come loose and drift
      B.onActivate = () => {
        body.alive = false;
        for (const p of B.pieces) { p.body.setGravityScale(0, true); }
        for (const F of body.features) {
          if (F.active) continue;
          const first = [...F.pieces][0];
          if (first) W.activate(first, true);
          for (const p of F.pieces) { p.body.setGravityScale(0, true); p.body.setLinearDamping(0.02); }
        }
        this.g.onPlanetDeath?.(body);
      };
    }
    for (const c of W.chunks.values()) if (c.dirty) W.rebuildChunk(c);
  }

  bodyOf(building) { return this.list.find((b) => b.B === building) || null; }

  // place one structure (list of parts, base at y=0) standing on the planet's surface at direction n
  place(body, parts, n, yaw, sound, seed) {
    const W = this.world;
    const surf = body.surface(n);
    const up = surf.normal.clone().multiplyScalar(0.75).addScaledVector(n, 0.25).normalize();
    const q = PLANET.alignUp(new THREE.Quaternion(), up).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    const origin = body.c.clone().addScaledVector(n, surf.dist).addScaledVector(up, -0.45);
    const B = { id: W.buildings.length, kind: 'alien', active: false, pieces: new Set(), seed, sound };
    W.buildings.push(B);
    for (const faces of parts) {
      const vc = volumeCentroid(faces);
      if (vc.volume < 1e-4) continue;
      const cc = vc.centroid;
      translateFaces(faces, [-cc[0], -cc[1], -cc[2]]);
      const wp = new THREE.Vector3(cc[0], cc[1], cc[2]).applyQuaternion(q).add(origin);
      W.addPiece({ faces, pos: wp, quat: q.clone(), building: B, dynamic: false, home: true, volume: vc.volume, seed });
    }
    body.features.push(B);
    return B;
  }

  // a town: rings of structures around a centre on the surface, keeping them apart
  buildTown(body, styleKey, rng, hueSeed) {
    const style = STYLES[styleKey];
    const r = body.r;
    const u = rng.range(-1, 1), a = rng.range(0, Math.PI * 2), sq = Math.sqrt(1 - u * u);
    const c0 = new THREE.Vector3(Math.cos(a) * sq, u, Math.sin(a) * sq);
    const t1 = new THREE.Vector3().crossVectors(c0, Math.abs(c0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
    const t2 = new THREE.Vector3().crossVectors(c0, t1);
    const placed = [];
    const avenueAng = rng.range(0, Math.PI * 2);
    // keep the town on the near side of the world (no farther than ~70% of a quarter turn)
    const maxS = r * Math.PI * 0.35;
    for (const item of style.plan(rng)) {
      let made = 0;
      for (let tries = 0; tries < item.n * 8 && made < item.n; tries++) {
        const parts = item.build();
        let foot = 0;
        for (const f of parts) for (const f2 of f) for (const v of f2.v) foot = Math.max(foot, Math.hypot(v[0], v[2]));
        let ang = rng.range(0, Math.PI * 2);
        let s = Math.sqrt(rng.range(item.ring[0] ** 2, item.ring[1] ** 2));
        if (item.avenue) { ang = avenueAng + (made % 2 ? Math.PI : 0); s = item.ring[0] + Math.floor(made / 2) * ((item.ring[1] - item.ring[0]) / Math.max(1, item.n / 2)); }
        s = Math.min(s * (r / 110) ** 0.5, maxS);
        const th = s / r;
        const dirT = t1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(t2, Math.sin(ang));
        const n = c0.clone().multiplyScalar(Math.cos(th)).addScaledVector(dirT, Math.sin(th)).normalize();
        const clash = placed.some((p) => p.n.angleTo(n) * r < p.foot + foot * 0.85 + item.gap * 0.3);
        if (clash) continue;
        // face the town centre (or along the avenue)
        const yaw = item.avenue ? Math.PI / 2 : rng.range(0, Math.PI * 2);
        this.place(body, parts, n, yaw, item.sound, hueSeed + rng.range(-0.012, 0.012));
        placed.push({ n, foot });
        made++;
      }
    }
    body.town = c0;
  }

  // painted discs in the sky for every intact world (seen from the ground, where they're too far to draw)
  updateSky(sky, cam) {
    const u = sky.material.uniforms;
    let k = 0;
    for (const b of this.list) {
      if (!b.alive || k >= 6) continue;
      const rel = b.c.clone().sub(cam.position);
      u.uPlanetPos.value[k].copy(rel);
      u.uPlanetR.value[k] = b.r;
      const pc = new THREE.Color().setHSL(b.hue, 0.6, 0.62);
      u.uPlanetCol.value[k].set(pc.r, pc.g, pc.b);
      k++;
    }
    u.uPlanetN.value = k;
  }

  // the nearest planet you're standing on or flying around, for the HUD
  nearest(p) {
    let best = null, bd = Infinity;
    for (const b of this.list) {
      if (!b.alive) continue;
      const d = p.distanceTo(b.c) - b.r;
      if (d < bd) { bd = d; best = b; }
    }
    return best ? { body: best, alt: bd } : null;
  }
}
