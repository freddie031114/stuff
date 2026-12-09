import type { Appearance } from '@town/shared';

export function Portrait({ ap, size = 48, mood = 0, ring }: { ap: Appearance; size?: number; mood?: number; ring?: string }) {
  const h = ap.hair;
  const hairBack = ap.hairStyle === 'long' || ap.hairStyle === 'braid';
  const smile = mood > -0.15 ? `M26 38 Q32 ${41 + Math.min(4, mood * 6)} 38 38` : 'M26 41 Q32 37 38 41';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="portrait" style={{ flex: 'none', borderRadius: '50%', boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }}>
      <defs><clipPath id={`c${size}${ap.outfit}`}><circle cx="32" cy="32" r="32" /></clipPath></defs>
      <g clip-path={`url(#c${size}${ap.outfit})`}>
        <rect width="64" height="64" fill={ap.outfit} opacity="0.28" />
        {hairBack && <ellipse cx="32" cy="36" rx="20" ry="22" fill={h} />}
        <path d="M6 66 Q8 50 32 49 Q56 50 58 66Z" fill={ap.outfit} />
        <path d="M24 50 Q32 56 40 50" stroke={ap.outfit2} stroke-width="3" fill="none" />
        {ap.accessory === 'scarf' && <path d="M20 49 Q32 58 44 49 L44 54 Q32 62 20 54Z" fill={ap.outfit2} />}
        {ap.accessory === 'apron' && <path d="M22 52 L42 52 L44 66 L20 66Z" fill="#f6e7c8" />}
        <circle cx="32" cy="30" r="17" fill={ap.skin} />
        <circle cx="22" cy="35" r="3" fill="#ff8fa3" opacity="0.35" />
        <circle cx="42" cy="35" r="3" fill="#ff8fa3" opacity="0.35" />
        <ellipse cx="26" cy="31" rx="2" ry="2.8" fill="#2b2036" />
        <ellipse cx="38" cy="31" rx="2" ry="2.8" fill="#2b2036" />
        <path d={smile} stroke="#7a3b3b" stroke-width="1.8" fill="none" stroke-linecap="round" />
        {ap.hairStyle !== 'bald' && ap.hairStyle !== 'curly' && <path d="M14 30 Q14 10 32 11 Q50 10 50 30 Q44 20 32 20 Q20 20 14 30Z" fill={h} />}
        {ap.hairStyle === 'bun' && <circle cx="32" cy="9" r="7" fill={h} />}
        {ap.hairStyle === 'spiky' && <path d="M16 18 L20 4 L27 14 L32 2 L37 14 L44 4 L48 18Z" fill={h} />}
        {ap.hairStyle === 'curly' && [[16, 22], [22, 14], [32, 11], [42, 14], [48, 22], [32, 18]].map(([x, y]) => <circle cx={x} cy={y} r="8" fill={h} />)}
        {ap.hairStyle === 'braid' && <path d="M48 28 Q54 40 50 54" stroke={h} stroke-width="6" fill="none" stroke-linecap="round" />}
        {ap.hairStyle === 'wisp' && <path d="M26 12 Q24 2 34 4 Q30 8 34 12Z" fill={h} />}
        {ap.hairStyle === 'cap' && <path d="M12 22 Q32 6 52 22 L58 24 L12 26Z" fill={ap.outfit2} />}
        {ap.accessory === 'glasses' && (
          <g stroke="#3a2c3a" stroke-width="1.6" fill="none"><circle cx="26" cy="31" r="5.5" /><circle cx="38" cy="31" r="5.5" /><path d="M31.5 31h1" /></g>
        )}
        {ap.accessory === 'goggles' && <g><rect x="14" y="14" width="36" height="5" fill="#7a4e3d" /><circle cx="25" cy="16" r="5" fill="#d6b25a" /><circle cx="39" cy="16" r="5" fill="#d6b25a" /><circle cx="25" cy="16" r="3" fill="#9fdcf0" /><circle cx="39" cy="16" r="3" fill="#9fdcf0" /></g>}
        {ap.accessory === 'hat' && <g><ellipse cx="32" cy="15" rx="24" ry="5" fill="#8a6a3e" /><rect x="20" y="3" width="24" height="13" rx="4" fill="#9a7646" /></g>}
        {ap.accessory === 'beard' && <path d="M18 36 Q32 56 46 36 Q40 44 32 44 Q24 44 18 36Z" fill={h} />}
        {ap.accessory === 'bow' && <g fill={ap.outfit2}><path d="M46 14 L56 8 L56 20Z" /><path d="M46 14 L36 8 L36 20Z" /></g>}
      </g>
    </svg>
  );
}
