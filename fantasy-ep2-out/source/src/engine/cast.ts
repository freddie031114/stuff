// Who's who. All original designs.
import type { Spec } from "./rig";

/** Milo: the boy with no shadow. Dark tousled hair, green eyes, cream tunic, teal cape, crimson scarf. */
export const MILO: Spec = {
  name: "milo", skin: "#f1c3a1", hair: "#4a2c1e", hairStyle: "tousled", iris: "#27a06c", outfit: "hero",
  top: "#e7dabd", trim: "#8c5a34", accent: "#6a4228", pants: "#5b4a44", boots: "#5e3b24", cape: "#1f6c72", scarf: "#bb332b",
};
/** Soren: the boy with the great wolf. Copper swept hair, brown eyes, long dark coat with a fur collar. */
export const SOREN: Spec = {
  name: "soren", skin: "#e9b896", hair: "#cd6a2a", hairStyle: "swept", iris: "#8a5424", brow: "#8f3f14", outfit: "coat",
  top: "#2b3150", trim: "#caa14a", accent: "#d8d0c0", pants: "#24222e", boots: "#3b2418", fur: "#dcd5c8",
};
export const kid = (s: Spec): Spec => ({ ...s, size: 0.62, head: 1.16, kid: true, cape: undefined, fur: s.fur ? s.fur : undefined, scarf: s.scarf });
export const MILOKID: Spec = { ...kid(MILO), name: "milokid", outfit: "hero" };
export const SORENKID: Spec = { ...kid(SOREN), name: "sorenkid" };

export const NIA: Spec = {
  name: "nia", skin: "#eebc9a", hair: "#a4561f", hairStyle: "braids", iris: "#7a4a22", lashes: true, outfit: "dress",
  top: "#8e74bd", trim: "#efe3f7", accent: "#efe3f7", pants: "#5a4668", boots: "#4a2e22", size: 0.56, head: 1.2, kid: true,
};

export const BAKER: Spec = {
  name: "baker", skin: "#d99f7a", hair: "#4b2f1f", hairStyle: "bun", iris: "#5a3a20", outfit: "apron", lashes: true,
  top: "#b4553a", trim: "#f2ead8", accent: "#6a3a2a", pants: "#4a3a3a", boots: "#3a241a", hat: "cap", size: 1.02,
};
export const FARMER: Spec = {
  name: "farmer", skin: "#c98d66", hair: "#8a6a3a", hairStyle: "crop", iris: "#3a5a7a", outfit: "tunic",
  top: "#5f8448", trim: "#e8dcc0", accent: "#8a5a2a", pants: "#5a4a32", boots: "#4a2f1c", hat: "straw", mustache: "#6a4a2a", size: 1.06,
};
export const GRANNY: Spec = {
  name: "granny", skin: "#e2b49a", hair: "#cfc9c2", hairStyle: "bun", iris: "#5a6a7a", outfit: "shawl",
  top: "#5d5080", trim: "#e8e0d0", accent: "#a4472f", pants: "#3a3240", boots: "#2e2020", size: 0.9,
};
export const TAILOR: Spec = {
  name: "tailor", skin: "#f0c6a6", hair: "#2c2a35", hairStyle: "long", iris: "#3a6a5a", outfit: "dress", lashes: true,
  top: "#c9853a", trim: "#f6ead0", accent: "#f6ead0", pants: "#5a3a2a", boots: "#40281c",
};
export const COOPER: Spec = {
  name: "cooper", skin: "#b9805c", hair: "#1f1712", hairStyle: "crop", iris: "#3a2a1a", outfit: "tunic",
  top: "#46688c", trim: "#e0d4b8", accent: "#5a3420", pants: "#33303a", boots: "#2c1c14", mustache: "#1f1712",
};
export const GIRL: Spec = { ...NIA, name: "girl", hair: "#2f2018", top: "#c9553f", trim: "#f7e7c8", hairStyle: "bun", size: 0.6 };
export const BOY: Spec = { ...FARMER, name: "boy", hat: undefined, mustache: undefined, hair: "#c99a4a", top: "#a4492f", size: 0.6, head: 1.16, kid: true };

/** Wren, Milo's mum: his dark hair and green eyes, a soft knot, a plum shawl over teal. */
export const WREN: Spec = {
  name: "wren", skin: "#eebd9e", hair: "#4a2c1e", hairStyle: "updo", iris: "#27a06c", lashes: true, outfit: "shawl",
  top: "#47665f", trim: "#e6dcc8", accent: "#7b5275", pants: "#43343f", boots: "#3a2a22", size: 0.97,
};
/** The night he was born: hair down, a plain cream nightgown. */
export const WRENYOUNG: Spec = { ...WREN, name: "wrenyoung", hairStyle: "long", outfit: "dress", top: "#d9cdb8", trim: "#b59f83", accent: "#b59f83" };
/** Milo's father, only ever seen from behind: a hooded travelling coat. */
export const FATHER: Spec = {
  name: "father", skin: "#d8a888", hair: "#2a1a12", hairStyle: "crop", iris: "#3a5a4a", outfit: "coat",
  top: "#8a6a44", trim: "#c2a878", accent: "#c9bda8", pants: "#40384a", boots: "#2e2118", hat: "hood", hatColor: "#7a5c3a", cape: "#6b4f34", size: 1.1,
};
/** Nia the morning after: the ribbons from the fair still in her braids. */
export const NIARIBBONS: Spec = { ...NIA, name: "niaribbons", ribbons: ["#e0483c", "#f2b733", "#3fa0a0"] };
