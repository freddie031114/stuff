// The people of the town. All original: the kid in the teal beanie, grandpa, Benny, the dentist,
// Miss Rosa and sixteen neighbours, each with the things they carry.
import * as THREE from "three";
import { group, rng } from "./kit";
import { toy, cloth, block } from "./look";
import { Person, Look2, SKIN, Outfit, Hair } from "./rig2";
import { mitten, brickHand, pizzaAbs, pizzaSlice, violin, bow, cane, dumbbell, lollipop, wateringCan, yearGlasses } from "./props";

/** Put a prop on a part of a character and register it so reset() hides it. */
function carry(p: Person, name: string, parent: THREE.Object3D, make: (g: THREE.Group) => void, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0]) {
  const g = group(parent, ...pos);
  g.rotation.set(...rot);
  g.userData.base = pos;
  g.userData.rot = rot;
  make(g);
  g.visible = false;
  p.extra[name] = g;
  return g;
}

export function makeCast(parent: THREE.Object3D) {
  const hero = new Person({ skin: SKIN[0], hair: "#6a3418", hairStyle: "swoop", hat: "beanie", hatColor: "#16b3a6", pom: "#fff8ea", outfit: "hoodie", top: "#f5781c", pants: "#2e3a63", shoes: "#2a2d3c", emblem: true, size: 0.8, head: 1.13 }, parent, 1);
  for (const side of [-1, 1]) {
    const hand = side < 0 ? hero.handL : hero.handR;
    carry(hero, side < 0 ? "gloveL" : "gloveR", hand, (g) => mitten(g, side, 1.02), [0, -0.08, 0.02]);
    carry(hero, side < 0 ? "brickL" : "brickR", hand, (g) => brickHand(g, 0.92), [0, -0.1, 0.02]);
  }

  const grandpa = new Person({ skin: SKIN[0], hair: "#eeeae0", hairStyle: "ring", outfit: "cardigan", top: "#d29a35", inner: "#f3ede0", accent: "#a8741f", pants: "#4b4e66", shoes: "#6a4430", sole: "#3a2a1e", glasses: "round", frame: "#4a3626", mustache: "#f6f3ea", brow: "#8d877c", size: 0.95, head: 1.05 }, parent, 2);
  carry(grandpa, "cane", grandpa.handR, (g) => cane(g), [0, 0.05, 0.3]);
  for (const side of [-1, 1]) carry(grandpa, side < 0 ? "iceL" : "iceR", side < 0 ? grandpa.shinL : grandpa.shinR, (g) => {
    block(g, 1.02, 0.5, 1.05, cloth("#4fa8e0"), 0, 0, 0, 0.2);
    block(g, 0.26, 0.18, 0.26, toy("#f4f7ff"), 0, 0.3, 0.45, 0.08);
  }, [0, 0.0, 0.02]);
  carry(grandpa, "blanket", grandpa.body, (g) => {
    block(g, 2.2, 0.28, 1.7, cloth("#a8423c"), 0, 2.45, 0.75, 0.13);
    block(g, 2.2, 1.3, 0.24, cloth("#a8423c"), 0, 1.75, 1.62, 0.11);
  });
  for (const side of [-1, 1]) carry(grandpa, side < 0 ? "gloveL" : "gloveR", side < 0 ? grandpa.handL : grandpa.handR, (g) => mitten(g, side, 1.1), [0, -0.08, 0.02]);

  const benny = new Person({ skin: SKIN[2], hair: "#1f130d", hairStyle: "curly", outfit: "puffer", top: "#7b52cc", accent: "#2b2050", pants: "#343a55", scarf: "#38b26a", shoes: "#f2efe8", sole: "#3a3f55", size: 0.92, head: 1.08 }, parent, 3);
  carry(benny, "pizza", benny.torso, (g) => pizzaAbs(g), [0, 0.85, 1.02]);
  carry(benny, "slice", benny.handR, (g) => pizzaSlice(g, 0.95), [0, -0.25, 0.45], [-0.35, 0, 0]);
  carry(benny, "weight", benny.handR, (g) => dumbbell(g, 0.8), [0, -0.3, 0.1]);

  const dentist = new Person({ skin: SKIN[1], hair: "#2c1b14", hairStyle: "bun", outfit: "labcoat", top: "#f7fafc", inner: "#27ae9f", pants: "#27ae9f", shoes: "#f4f4f4", sole: "#27ae9f", glasses: "square", frame: "#2a6f86", size: 1.0 }, parent, 4);
  carry(dentist, "mirror", dentist.head, (g) => {
    block(g, 1.6, 0.12, 1.48, toy("#3f4a60"), 0, 0, 0, 0.05);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 24), toy("#dfe9f5", { emissive: "#5a6a80" }));
    disc.rotation.x = Math.PI / 2; disc.position.set(0, 0.06, 0.76); g.add(disc);
    // a steel rim and the little peep hole, so it reads as a head mirror and not a white dot
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.055, 10, 32), toy("#8796ad"));
    rim.position.set(0, 0.06, 0.8); g.add(rim);
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 16), toy("#2f3a52"));
    hole.rotation.x = Math.PI / 2; hole.position.set(0, 0.06, 0.81); g.add(hole);
  }, [0, 1.3, 0]);
  carry(dentist, "lolly", dentist.handR, (g) => lollipop(g, 0.9), [0, 0.1, 0.34], [2.0, 0, 0]);

  const rosa = new Person({ skin: SKIN[3], hair: "#93391f", hairStyle: "waves", hat: "beret", hatColor: "#6d46ad", outfit: "coat", top: "#e4668f", inner: "#f7f1e8", accent: "#a93a63", pants: "#4b3a58", shoes: "#3a2a3e", lashes: true, size: 0.98 }, parent, 5);
  carry(rosa, "violin", rosa.torso, (g) => { const v = violin(g); v.scale.setScalar(0.66); }, [-0.78, 1.72, 1.05], [-1.12, -0.2, 1.18]);
  carry(rosa, "bow", rosa.handR, (g) => bow(g), [0, -0.1, 0.35], [0, 0, 1.45]);
  carry(rosa, "can", rosa.handR, (g) => wateringCan(g), [0, -0.35, 0.45], [0, -Math.PI / 2, 0]);

  // grandpa fifty years ago, for the flashback
  const young = new Person({ skin: SKIN[0], hair: "#2c1a10", hairStyle: "swoop", outfit: "sweater", top: "#b8423a", inner: "#f3ead8", pants: "#3c4058", shoes: "#4a3020", mustache: "#2c1a10", brow: "#2c1a10", size: 1.0 }, parent, 9);
  for (const side of [-1, 1]) carry(young, side < 0 ? "gloveL" : "gloveR", side < 0 ? young.handL : young.handR, (g) => mitten(g, side, 1.1), [0, -0.08, 0.02]);

  // neighbours
  const r = rng(91);
  const tops = ["#d9534f", "#3f8fd2", "#44a36b", "#e58c3a", "#9a6fc9", "#d85f97", "#3bb3b3", "#c7a13c", "#5b6ec9", "#b0604a", "#6c9a45", "#cf4f62", "#4d7fa8", "#e0a03a", "#8a5fb0", "#3f9e8a"];
  const hairs: Hair[] = ["crop", "long", "swoop", "curly", "bun", "pigtails", "crop", "long"];
  const hairC = ["#2b1a12", "#5a3522", "#a0662c", "#d9a441", "#151010", "#7a3b1e", "#8d8a94", "#4a2a18"];
  const fits: Outfit[] = ["puffer", "coat", "sweater", "hoodie", "puffer", "sweater"];
  const hats: (Look2["hat"] | undefined)[] = ["party", "beanie", undefined, "earmuffs", "party", undefined, "beanie", "top"];
  const town = Array.from({ length: 16 }, (_, i) => {
    const top = tops[i];
    const p = new Person({
      skin: SKIN[Math.floor(r() * SKIN.length)], hair: hairC[Math.floor(r() * hairC.length)], hairStyle: hairs[(i * 3) % hairs.length],
      outfit: fits[i % fits.length], top, pants: ["#333a58", "#3f3a4f", "#2f4a5c", "#4a4038"][i % 4],
      hat: hats[(i * 5 + 1) % hats.length], hatColor: tops[(i + 5) % tops.length], scarf: i % 3 === 0 ? tops[(i + 9) % tops.length] : undefined,
      glasses: i % 7 === 3 ? "round" : undefined, mustache: i === 6 || i === 13 ? "#4a2f22" : undefined, lashes: i % 3 === 1,
      size: [0.95, 1.02, 0.86, 1.0, 0.72, 1.06, 0.92, 0.7, 1.0, 0.98, 0.9, 1.04, 0.76, 0.96, 1.0, 0.88][i],
    }, parent, 10 + i);
    carry(p, "year", p.head, (g) => yearGlasses(g, ["#ff4f8b", "#3fc8ff", "#ffb52e", "#8a6bff"][i % 4]), [0, 0.82, 0.8]);
    carry(p, "item", p.handR, (g) => {
      // what each one swore to do: lift, read, stretch, run, cook, paint
      const k = i % 6;
      if (k === 0) dumbbell(g, 0.75);
      else if (k === 1) { block(g, 1.1, 1.4, 0.3, toy("#3f6fd1"), 0, 0.2, 0.2, 0.06); block(g, 0.95, 1.28, 0.34, toy("#fdf8ec"), 0.04, 0.2, 0.2, 0.04); block(g, 1.1, 1.4, 0.06, toy("#3f6fd1"), 0, 0.2, 0.39, 0.03); }
      else if (k === 2) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 1.9, 18), cloth("#8a5fd0")); m.rotation.z = Math.PI / 2; g.add(m); }
      else if (k === 3) { block(g, 0.6, 0.38, 1.0, toy("#ff5a4a"), 0, -0.1, 0.25, 0.15); block(g, 0.64, 0.14, 1.04, toy("#ffffff"), 0, -0.3, 0.25, 0.06); }
      else if (k === 4) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.42, 0.55, 20), toy("#c9ced8")); g.add(m); block(g, 0.3, 0.12, 0.12, toy("#2c2f3a"), 0.65, 0.15, 0, 0.05); }
      else { block(g, 1.2, 1.0, 0.14, toy("#fdf8ec"), 0, 0.15, 0.25, 0.04); for (const [x, y, c] of [[-0.3, 0.3, "#e0453f"], [0.2, 0.1, "#3f9fd1"], [0.0, 0.45, "#ffc531"]] as const) block(g, 0.3, 0.3, 0.06, toy(c), x, y, 0.34, 0.14); }
    }, [0, -0.25, 0.15]);
    return p;
  });

  const all = [hero, grandpa, young, benny, dentist, rosa, ...town];
  return { hero, grandpa, young, benny, dentist, rosa, town, all };
}
export type Cast = ReturnType<typeof makeCast>;
