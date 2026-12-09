import { useEffect, useState } from 'preact/hooks';
import type { EconomyView, ProjectView } from '@town/shared';
import { api } from '../net/connection';
import { store, useStore } from '../net/store';
import { bus } from './bus';
import { Portrait } from './Portrait';

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ICON: Record<string, string> = { open_mic: '🎤', market_day: '🧺', festival: '🎪', blossom_picnic: '🌸', midsummer_dip: '🏊', apple_day: '🍎', lantern_night: '🏮' };
const press = (fn: () => void) => ({ onClick: fn, role: 'button' as const, tabIndex: 0, onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } } });
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

const SUB_ICON: Record<string, string> = { invention: '⚙️', book: '📘', pumpkin: '🎃', recipe: '📜', trophy: '🐟', sign: '🪧', mural: '🎨', bunting: '🎏', bench: '🪑', flowers: '🌻' };

function Sparkline({ values, color = '#8fd19e' }: { values: number[]; color?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - (v / max) * 26}`).join(' ');
  return (
    <svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} stroke-width="2" vector-effect="non-scaling-stroke" />
    </svg>
  );
}

export function TownPanel({ onClose }: { onClose: () => void }) {
  const calendar = useStore((s) => s.calendar);
  const infos = useStore((s) => s.infos);
  const items = useStore((s) => s.items);
  const time = useStore((s) => s.time);
  const [eco, setEco] = useState<EconomyView | null>(null);
  const [projects, setProjects] = useState<ProjectView[]>([]);
  useEffect(() => {
    let dead = false;
    const load = () => {
      api<EconomyView>('/api/economy').then((x) => !dead && setEco(x)).catch(() => {});
      api<ProjectView[]>('/api/projects').then((x) => !dead && setProjects(x)).catch(() => {});
    };
    load();
    const t = setInterval(load, 6000);
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, []);
  const creations = items.filter((i) => i.kind === 'creation');
  const maxCoins = Math.max(1, ...(eco?.wealth.map((w) => w.coins) ?? [1]));
  const nameOf = (id: string) => infos[id]?.name.split(' ')[0] ?? id;
  return (
    <section class="panel town" aria-label="Town life">
      <header class="panel-head"><h2>Town life</h2><button class="x" onClick={onClose} aria-label="Close">×</button></header>
      <div class="tabbody">
        <h3>This week</h3>
        <ul class="cal">
          {[...calendar].sort((a, b) => (a.weekday ?? 0) - (b.weekday ?? 0)).map((e) => (
            <li class={e.active ? 'now' : ''} {...press(() => bus.scene?.focusLocation(e.placeId))}>
              <span class="ci" aria-hidden="true">{ICON[e.id] ?? '📅'}</span>
              <span class="cm"><b>{e.title}</b><em>{e.weekday !== null ? WD[e.weekday] : 'daily'} {hh(e.startHour)}–{hh(e.endHour)}</em></span>
              {e.active && <span class="pill good">on now</span>}
              {!e.active && time && e.weekday === time.weekday && time.hour < e.startHour && <span class="pill">today</span>}
            </li>
          ))}
        </ul>

        {eco && (
          <>
            <h3>Prices {eco.marketDay && <span class="pill good">market day</span>}</h3>
            <div class="prices">
              {(['cafe', 'market'] as const).map((shop) => (
                <div class="shop">
                  <h4>{shop === 'cafe' ? '☕ Cafe' : '🧺 Market'} <span class={`mult ${eco.multipliers[shop] > 1.04 ? 'up' : eco.multipliers[shop] < 0.96 ? 'down' : ''}`}>×{eco.multipliers[shop].toFixed(2)}</span></h4>
                  {eco.prices[shop].map((p) => {
                    const base = eco.basePrices[shop][p.id];
                    return (
                      <div class="price"><span>{p.name.replace(/^an? /, '')}</span><b class={p.price > base ? 'up' : p.price < base ? 'down' : ''}>{p.price}🪙</b></div>
                    );
                  })}
                </div>
              ))}
            </div>
            {eco.caught > 0 && <p class="dim small">⚖️ The market scales have been caught out {eco.caught}×.</p>}
            <h3>Wallets <span class="dim small">· {eco.total} coins in town</span></h3>
            <div class="wealth">
              {eco.wealth.map((w) => (
                <div class="wrow" {...press(() => { bus.scene?.focusChar(w.id); store.set({ selected: w.id, panel: null }); })}>
                  {infos[w.id] && <Portrait ap={infos[w.id].appearance} size={24} />}
                  <span class="wn">{nameOf(w.id)}</span>
                  <div class="track"><i style={{ width: `${(w.coins / maxCoins) * 100}%` }} /></div>
                  <b>{w.coins}</b>
                </div>
              ))}
            </div>
            <h3>Money moving</h3>
            <div class="flow">
              <div><span class="dim small">earned / day</span><Sparkline values={eco.days.map((d) => d.in)} /></div>
              <div><span class="dim small">spent between villagers</span><Sparkline values={eco.days.map((d) => d.volume)} color="#7fb6e8" /></div>
            </div>
          </>
        )}

        <h3>Joint projects</h3>
        {projects.length === 0 && <div class="empty">Nobody has teamed up yet. Friends sometimes do.</div>}
        {projects.slice().reverse().map((p) => (
          <div class={`proj ${p.status}`} {...press(() => bus.scene?.focusLocation(p.place))}>
            <div class="pt"><b>{p.title}</b><span class="dim small">{p.members.map(nameOf).join(' & ')}</span></div>
            <div class="track"><i style={{ width: `${Math.round(p.progress * 100)}%`, background: p.status === 'done' ? '#8fd19e' : '#f2cf6e' }} /></div>
          </div>
        ))}

        <h3>Made in town</h3>
        {creations.length === 0 && <div class="empty">Nothing yet. Odd is tinkering…</div>}
        <ul class="made">
          {creations.slice().reverse().map((c) => (
            <li {...press(() => bus.scene?.focusPoint(c.x + 0.5, c.y + 0.5, 9))}>
              <span aria-hidden="true">{SUB_ICON[c.sub ?? ''] ?? '✨'}</span>
              <span><b>{c.name}</b><em>{c.creator ? nameOf(c.creator) : ''}</em></span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
