// The composition: 3D world + one-word captions + screen effects.
import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { AbsoluteFill, continueRender, delayRender, staticFile, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useFrame, useThree } from "@react-three/fiber";
import { Director, Times, VideoDef, FPS, Shot, Hud } from "./director";
import { rng } from "./kit";
import { Post } from "./post";
import { VIDEOS } from "../videos";

const W = 1080, H = 1920;

const World: React.FC<{ video: VideoDef<any> }> = ({ video }) => {
  const f = useCurrentFrame();
  const { camera, scene, gl } = useThree();
  const { dir, post, overlay } = useMemo(() => {
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    const dir = new Director(video, scene);
    // labels live in their own scene so the background blur never touches them
    const overlay = new THREE.Scene();
    overlay.add(dir.stage.stickers.root);
    return { dir, post: new Post(), overlay };
  }, [video, scene, gl]);
  dir.update(f, camera as THREE.PerspectiveCamera);
  // taking priority over the default render: the frame is drawn through the camera pass
  useFrame(() => post.render(gl, scene, camera as THREE.PerspectiveCamera, dir.post, overlay), 1);
  return <primitive object={dir.root} dispose={null} />;
};

const Captions: React.FC<{ video: VideoDef<any>; t: number; y: number }> = ({ video, t, y }) => {
  const words = video.data.words;
  let i = -1;
  while (i + 1 < words.length && words[i + 1].s <= t + 0.03) i++;
  if (i < 0) return null;
  const w = words[i];
  const next = words[i + 1]?.s ?? video.data.dur;
  if (t > Math.min(next, w.e + 0.45)) return null;
  const age = t - w.s;
  const pop = age < 0.09 ? 0.78 + 0.3 * (age / 0.09) : age < 0.15 ? 1.08 - 0.08 * ((age - 0.09) / 0.06) : 1;
  const alarm = video.alarm?.includes(w.w.toLowerCase()) ?? false;
  const size = w.chant ? 150 : alarm ? 140 : 100;
  const fit = Math.min(1, 930 / (w.w.length * size * 0.58));
  const tilt = w.chant ? (i % 2 ? 5 : -5) : alarm ? -5 : 0;
  const hot = w.chant || (video.hot?.includes(w.w.toLowerCase()) ?? false);
  return (
    <svg width={W} height={260} style={{ position: "absolute", top: H * y - 130, left: 0, transform: `scale(${pop * fit}) rotate(${tilt}deg)` }}>
      {[6, 0].map((dy) => (
        <text key={dy} x={W / 2} y={165 + dy} textAnchor="middle" fontFamily="Nunito" fontWeight={900} fontSize={size}
          fill={dy ? "#0b0b12" : alarm ? "#ff4d43" : hot ? "#ffe236" : "#ffffff"} stroke="#0b0b12" strokeWidth={size * 0.17} strokeLinejoin="round" paintOrder="stroke" opacity={dy ? 0.45 : 1}>
          {w.w}
        </text>
      ))}
    </svg>
  );
};

const mix = (a: number[], b: number[], k: number) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * k)).join(",")})`;

const HudLayer: React.FC<{ hud: Hud }> = ({ hud }) => {
  const { title, meter } = hud;
  const v = meter ? Math.max(0, Math.min(1, meter.value)) : 0;
  const colour = v < 0.5 ? mix([64, 214, 106], [255, 210, 63], v * 2) : mix([255, 210, 63], [255, 77, 67], v * 2 - 1);
  const bump = 1 + 0.12 * (meter?.bump ?? 0);
  return (
    <svg width={W} height={H} style={{ position: "absolute", fontFamily: "Nunito", fontWeight: 900 }}>
      {meter && (
        <g transform={`translate(${W / 2} 168) scale(${bump})`}>
          <rect x={-372} y={-48} width={744} height={96} rx={48} fill="#10121f" opacity={0.86} />
          <text x={-338} y={17} fontSize={48} fill="#ffffff">{meter.label}</text>
          <rect x={-160} y={-19} width={350} height={38} rx={19} fill="#2b2e45" />
          {v > 0.001 && <rect x={-160} y={-19} width={Math.max(38, 350 * v)} height={38} rx={19} fill={colour} />}
          {v < 0.005 ? (
            <g>
              <circle cx={270} cy={0} r={33} fill="#40d66a" />
              <path d="M 254 1 L 265 13 L 287 -11" fill="none" stroke="#ffffff" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
            </g>
          ) : (
            <text x={346} y={17} fontSize={46} fill={colour} textAnchor="end">{v > 0.995 ? "MAX" : `${Math.round(v * 100)}%`}</text>
          )}
        </g>
      )}
      {title && title.alpha > 0 && (
        <g opacity={title.alpha} transform={`translate(${W / 2} 372) scale(${title.scale ?? 1})`}>
          {[[title.top, 0, "#ffffff", 92], [title.bottom, 118, "#ffe236", 112]].map(([text, y, fill, size]) => (
            <text key={text as string} x={0} y={y as number} textAnchor="middle" fontSize={size as number} fill={fill as string}
              stroke="#0b0b12" strokeWidth={20} strokeLinejoin="round" paintOrder="stroke">{text}</text>
          ))}
        </g>
      )}
    </svg>
  );
};

const SpeedLines: React.FC<{ frame: number }> = ({ frame }) => {
  const r = rng(Math.floor(frame / 2) * 97 + 13);
  const lines = Array.from({ length: 46 }, () => {
    const a = r() * Math.PI * 2, inner = 560 + r() * 320, half = 0.008 + r() * 0.012;
    const P = (ang: number, d: number) => `${W / 2 + Math.cos(ang) * d},${H / 2 + Math.sin(ang) * d * 1.5}`;
    return `${P(a, inner)} ${P(a - half, 1500)} ${P(a + half, 1500)}`;
  });
  return (
    <svg width={W} height={H} style={{ position: "absolute" }}>
      {lines.map((p, i) => <polygon key={i} points={p} fill="#ffffff" opacity={0.55} />)}
    </svg>
  );
};

export const Reel: React.FC<{ id: string; captionY?: number }> = ({ id, captionY }) => {
  const video = VIDEOS.find((v) => v.id === id)!;
  const times = useMemo(() => new Times(video.data), [video]);
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const [handle] = useState(() => delayRender("fonts"));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    new FontFace("Nunito", `url(${staticFile("fonts/Nunito-Black.ttf")})`, { weight: "900" }).load().then((f) => {
      document.fonts.add(f);
      setReady(true);
    });
  }, []);
  useEffect(() => { if (ready) continueRender(handle); }, [ready, handle]);
  const shots: Shot<any>[] = useMemo(() => video.shots(new Times(video.data)).slice().sort((a, b) => a.at - b.at), [video]);
  let s = shots[0];
  for (const x of shots) if (x.at <= t + 1e-4) s = x;
  const fx = s.fx ?? {};
  const flash = fx.flash ? Math.max(0, 1 - (t - s.at) / 0.22) * fx.flash : 0;
  const vig = fx.vignette ?? 0.32;
  const fade = Math.max(0, (t - (video.data.dur - 0.25)) / 0.25);
  if (!ready) return null;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <AbsoluteFill style={{ filter: `saturate(${fx.sat ?? 1.08}) brightness(${fx.bright ?? 1})` }}>
        <ThreeCanvas width={W} height={H} shadows dpr={window.devicePixelRatio} gl={{ antialias: true, preserveDrawingBuffer: true }} camera={{ fov: 40, near: 0.3, far: 1500 }}>
          <World video={video} />
        </ThreeCanvas>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 75% 62% at 50% 46%, rgba(0,0,0,0) 55%, rgba(5,6,18,${vig}) 100%)` }} />
      {fx.tint && <AbsoluteFill style={{ background: fx.tint }} />}
      {fx.lines && <SpeedLines frame={frame} />}
      {video.hud && <HudLayer hud={video.hud(t, times)} />}
      {!fx.hideCaptions && <Captions video={video} t={t} y={fx.captionY ?? captionY ?? video.captionY ?? 0.62} />}
      {flash > 0 && <AbsoluteFill style={{ background: "#ffffff", opacity: flash }} />}
      {fade > 0 && <AbsoluteFill style={{ background: "#000", opacity: Math.min(1, fade) }} />}
    </AbsoluteFill>
  );
};
