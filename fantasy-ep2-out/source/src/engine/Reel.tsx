// The composition: the 3D world, one-word captions and the screen effects.
import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { AbsoluteFill, continueRender, delayRender, staticFile, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useFrame, useThree } from "@react-three/fiber";
import { Director, Times, VideoDef, FPS, Shot } from "./director";
import { rng, clamp } from "./kit";
import { Post } from "./post";
import { VIDEOS } from "../videos";

const W = 1080, H = 1920;
/** Whose words: the narrator and Milo white, the others tinted so a viewer can follow who is talking. */
const TINT: Record<string, string> = { M: "#ffffff", S: "#ffc9a0", W: "#ffe3a3", N: "#e9d4ff", L: "#b4ffdc" };

const World: React.FC<{ video: VideoDef }> = ({ video }) => {
  const f = useCurrentFrame();
  const { camera, scene, gl } = useThree();
  const { dir, post } = useMemo(() => {
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    return { dir: new Director(video, scene), post: new Post() };
  }, [video, scene, gl]);
  dir.update(f, camera as THREE.PerspectiveCamera);
  // taking priority over the default render: the frame is drawn through the camera pass
  useFrame(() => post.render(gl, scene, camera as THREE.PerspectiveCamera, dir.post), 1);
  return React.createElement("primitive", { object: dir.root, dispose: null });
};

/** The word being said, one at a time. */
const Captions: React.FC<{ video: VideoDef; t: number; y: number }> = ({ video, t, y }) => {
  const words = video.data.words;
  let i = -1;
  while (i + 1 < words.length && words[i + 1].s <= t + 0.03) i++;
  if (i < 0) return null;
  const w = words[i];
  const next = words[i + 1]?.s ?? video.data.dur;
  if (t > Math.min(next, w.e + 0.45)) return null;
  const age = t - w.s;
  const pop = age < 0.07 ? 0.82 + 0.24 * (age / 0.07) : age < 0.13 ? 1.06 - 0.06 * ((age - 0.07) / 0.06) : 1;
  const size = 96;
  const fit = Math.min(1, 900 / (w.w.length * size * 0.66));
  const fill = TINT[w.who] ?? "#ffffff";
  return (
    <svg width={W} height={260} style={{ position: "absolute", top: H * y - 130, left: 0, transform: `scale(${pop * fit})` }}>
      <text x={W / 2} y={166} textAnchor="middle" fontFamily="Poppins" fontWeight={800} fontSize={size} fill="#000000" opacity={0.35}
        stroke="#000000" strokeWidth={22} strokeLinejoin="round">{w.w}</text>
      <text x={W / 2} y={160} textAnchor="middle" fontFamily="Poppins" fontWeight={800} fontSize={size} fill={fill}
        stroke="#08080c" strokeWidth={15} strokeLinejoin="round" paintOrder="stroke">{w.w}</text>
    </svg>
  );
};

const SpeedLines: React.FC<{ frame: number; strength: number }> = ({ frame, strength }) => {
  const r = rng(Math.floor(frame / 2) * 97 + 13);
  const lines = Array.from({ length: 46 }, () => {
    const a = r() * Math.PI * 2, inner = 600 + r() * 330, half = 0.007 + r() * 0.011;
    const P = (ang: number, d: number) => `${W / 2 + Math.cos(ang) * d},${H / 2 + Math.sin(ang) * d * 1.5}`;
    return `${P(a, inner)} ${P(a - half, 1500)} ${P(a + half, 1500)}`;
  });
  return (
    <svg width={W} height={H} style={{ position: "absolute", opacity: strength }}>
      {lines.map((p, i) => <polygon key={i} points={p} fill="#ffffff" opacity={0.6} />)}
    </svg>
  );
};

/** Title card: a small spaced line over a big one, in carved capitals. */
const Card: React.FC<{ text: string; age: number }> = ({ text, age }) => {
  const [top, big, small] = text.split("\n");
  const a = clamp(age / 0.35);
  const s = 1.06 - 0.06 * clamp(age / 2.4);
  return (
    <svg width={W} height={H} style={{ position: "absolute", opacity: a, fontFamily: "Cinzel" }}>
      <g transform={`translate(${W / 2} ${H / 2}) scale(${s})`}>
        <text y={-150} textAnchor="middle" fontSize={58} letterSpacing={26} fill="#8fd8bb">{top}</text>
        <rect x={-260} y={-108} width={520} height={3} fill="#8fd8bb" opacity={0.7} />
        <text y={70} textAnchor="middle" fontSize={188} fontWeight={800} fill="#ffffff">{big}</text>
        <rect x={-260} y={132} width={520} height={3} fill="#8fd8bb" opacity={0.7} />
        {small && <text y={232} textAnchor="middle" fontSize={44} letterSpacing={8} fill="#c9d4cf" opacity={clamp((age - 0.5) / 0.4)}>{small}</text>}
      </g>
    </svg>
  );
};

export const Reel: React.FC<{ id: string }> = ({ id }) => {
  const video = VIDEOS.find((v) => v.id === id)!;
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const [handle] = useState(() => delayRender("fonts"));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all(
      ([["Poppins", "fonts/Poppins-ExtraBold.ttf", "800"], ["Poppins", "fonts/Poppins-Bold.ttf", "700"], ["Cinzel", "fonts/Cinzel.ttf", "400 900"], ["Caveat", "fonts/Caveat.ttf", "400 700"]] as const)
        .map(([family, file, weight]) => new FontFace(family, `url(${staticFile(file)})`, { weight }).load().then((f) => document.fonts.add(f))),
    ).then(() => setReady(true));
  }, []);
  useEffect(() => { if (ready) continueRender(handle); }, [ready, handle]);
  const shots: Shot[] = useMemo(() => video.shots(new Times(video.data)).slice().sort((a, b) => a.at - b.at), [video]);
  let s = shots[0];
  for (const x of shots) if (x.at <= t + 1e-4) s = x;
  const fx = s.fx ?? {};
  const lt = t - s.at;
  const flashAge = lt - (fx.flashAt ?? 0);
  const flash = fx.flash && flashAge >= 0 ? Math.max(0, 1 - flashAge / 0.25) * fx.flash : 0;
  const vig = fx.vignette ?? 0.34;
  if (!ready) return null;
  const filter = `saturate(${fx.sat ?? 1.08}) brightness(${fx.bright ?? 1}) contrast(${fx.contrast ?? 1.03})${fx.sepia ? ` sepia(${fx.sepia})` : ""}`;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <AbsoluteFill style={{ filter }}>
        <ThreeCanvas width={W} height={H} shadows dpr={window.devicePixelRatio} gl={{ antialias: true, preserveDrawingBuffer: true }} camera={{ fov: 40, near: 0.3, far: 1500 }}>
          <World video={video} />
        </ThreeCanvas>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 78% 64% at 50% 46%, rgba(0,0,0,0) 54%, rgba(4,4,12,${vig}) 100%)` }} />
      {fx.tint && <AbsoluteFill style={{ background: fx.tint }} />}
      {!!fx.lines && <SpeedLines frame={frame} strength={fx.lines} />}
      {fx.black && <AbsoluteFill style={{ background: "#000" }} />}
      {fx.card && <Card text={fx.card} age={lt} />}
      {fx.tag && (
        <svg width={W} height={200} style={{ position: "absolute", top: 150, left: 0, fontFamily: "Cinzel" }}>
          <text x={W / 2} y={70} textAnchor="middle" fontSize={44} fontWeight={700} letterSpacing={12} fill="#ffffff" stroke="#08080c" strokeWidth={9} paintOrder="stroke">{fx.tag}</text>
        </svg>
      )}
      {!fx.hideCaptions && <Captions video={video} t={t} y={fx.captionY ?? 0.76} />}
      {flash > 0 && <AbsoluteFill style={{ background: fx.flashColor ?? "#ffffff", opacity: flash }} />}
    </AbsoluteFill>
  );
};
