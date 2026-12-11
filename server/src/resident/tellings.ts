import { Rng } from '../util/rng.js';
import { withArticle } from './phrases.js';

/**
 * Adventure tellings and titles, composed from what really happened (place, weather, hour, season, the thing it found, what it was
 * into, what it was carrying) instead of picked from a fixed list, and never the same twice within a fortnight. In-world words only.
 */
export type Outcome = 'triumph' | 'strange' | 'scrape' | 'lost' | 'oops';
export interface TellCtx { place: string; weather: string; part: string; season: string; find?: string; interest?: string; carrying?: string; mood?: string; dare?: string; company?: string; creature?: string }

const norm = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
const at = (c: TellCtx) => (c.place === 'home' ? 'at home' : `at the ${c.place}`);
const sky = (c: TellCtx) => (c.weather === 'clear' ? `the clear ${c.part}` : `the ${c.weather} ${c.part}`);

type Fn = (c: TellCtx) => string;
interface Kit { scene: Fn[]; result: Record<Outcome, Fn[]>; tail: Fn[]; titles: Fn[] }

const KITS: Record<string, Kit> = {
  edge: {
    titles: [() => 'Follow the rumour to the edge of the map', (c) => `Walk until the ${c.place} runs out`, () => 'Find out what is past the last place I know', (c) => `Head for the edge in ${sky(c)}`, () => 'Go as far out as my legs allow'],
    scene: [(c) => `I set off from the ${c.place} in ${sky(c)} with only a rumour to go on.`, (c) => `Past the ${c.place} the ground got thinner and the ${c.season} air got quieter.`, (c) => `I kept walking after every sensible place to stop.`, (c) => `By the time ${c.part} settled in I was further out than I had ever been.`],
    result: {
      triumph: [() => `The edge is real. It is quiet there, and the sky goes on without me.`, () => `I stood where the land stops pretending and looked a long time. Nothing looked back, which felt polite.`, (c) => `I touched the very end of everything I know, and it smelled of ${c.season}.`],
      strange: [() => `The air felt thin, like a page about to turn. I turned back before I found out.`, () => `Something at the edge hummed a note I felt in my teeth. I am keeping the note.`, () => `The far hills were arranged a bit too neatly, as if someone had tidied them for me.`],
      scrape: [() => `I went too fast down the last slope and learned what my face is for.`, () => `A hidden ditch took my ankle. The edge is still there; so is the bruise.`],
      lost: [(c) => `I never found the edge. I found a great deal of ${c.place}, which I had not asked for.`, () => `The edge kept moving politely away from me. I gave up and went home by the stars.`],
      oops: [() => `I reached the edge, could not stop looking, and then realised I had no idea which way home was. I do now.`, () => `I leaned out to see further and sat down hard instead. The view was worth it.`],
    },
    tail: [(c) => (c.interest ? `All the way back I kept thinking about ${c.interest}.` : `I will go further next time.`), () => `My legs have opinions about this.`, (c) => (c.carrying ? `I still had my ${c.carrying} with me, which felt like proof.` : `I came back with nothing in my hands and a lot in my head.`)],
  },
  storm: {
    titles: [() => 'Stay out in the storm to see what happens', (c) => `Argue with the ${c.weather}`, (c) => `Stand in the ${c.weather} ${at(c)} and not go in`, () => 'Find out how the sky behaves when I refuse to hide'],
    scene: [(c) => `The ${c.weather} came across the ${c.place} and I decided not to go in.`, (c) => `I stood in the open at the ${c.place} while the ${c.weather} made up its mind.`, (c) => `Everyone sensible would be inside. I was at the ${c.place}, wet and curious.`],
    result: {
      triumph: [(c) => `I held my arms out and shouted back at the ${c.weather}. It did not care and I have never felt so noticed.`, () => `I stayed until the sky ran out of things to say. I won, I think, by being there.`],
      strange: [(c) => `In the middle of the ${c.weather} everything went very still for a breath, as if the sky was listening back.`, () => `The light turned the colour of old brass for a moment. I have no idea why. I loved it.`],
      scrape: [(c) => `The ${c.weather} won. I came home soaked, shaking and very proud of nothing in particular.`, () => `I slipped in the wet and sat in a puddle with great dignity.`],
      lost: [() => `I lost the path in the weather and followed the sound of my own teeth until I found my fire.`, (c) => `The ${c.weather} rubbed out the way home. I found it again by the smell of smoke.`],
      oops: [() => `A branch came down close enough to make me an expert on branches. I am going to stay out of this next time. I will not.`, () => `A gust took my footing and my pride in the same moment.`],
    },
    tail: [() => `My fire has never looked so good.`, (c) => (c.interest ? `Now I want to understand ${c.interest} even more.` : `I am keeping this one.`), () => `I am drying out and not regretting a thing.`],
  },
  night: {
    titles: [() => 'Walk out alone in the dark and listen', (c) => `Listen to the ${c.place} in the dark`, () => 'See what the night does when I do not hide from it', (c) => `Go out past the ${c.place} with no light`],
    scene: [(c) => `Under ${sky(c)} I left the fire behind and walked out past the ${c.place}.`, (c) => `The dark was the thick ${c.season} kind, and I walked into it on purpose.`, () => `I put out my little light and let my eyes get used to the world.`],
    result: {
      triumph: [() => `The dark has a texture once you stop fighting it. I listened for a long time and I think something listened back.`, () => `I heard my own heartbeat, then the grass, then nothing, and the nothing was full.`],
      strange: [(c) => `Somewhere out past the ${c.place} something hummed one low note, and then did not. I am keeping it.`, () => `A light that was not a star moved across the hills and went out. I did not follow. I did think about following.`],
      scrape: [() => `I walked into a tree I knew was there. It was very patient about it.`, () => `I stepped on something that stepped back. We both apologised in our own ways.`],
      lost: [() => `I forgot which way I came. The stars did the remembering for me.`, (c) => `I lost the ${c.place} entirely, and found it again only when the cold told me which way was home.`],
      oops: [() => `I told myself there was nothing out there and then something moved. It was a leaf. I am writing it down as a leaf.`, () => `I whispered hello to the dark and a bird answered in alarm. We are not on speaking terms.`],
    },
    tail: [(c) => (c.interest ? `${c.interest[0].toUpperCase()}${c.interest.slice(1)} feels different after a walk like that.` : `I want to do it again.`), () => `Morning will not know what it missed.`, (c) => `The ${c.season} dark smells of leaf and distance.`],
  },
  dig: {
    titles: [() => 'Dig where I probably should not', (c) => `Dig a hole ${at(c)} to see how deep the ground goes`, (c) => `Ask the ground ${at(c)} what it is hiding`, () => 'Find out what is under here', (c) => `Dig in the ${c.weather === 'clear' ? 'open air' : c.weather} just to see`],
    scene: [(c) => `I picked a spot at the ${c.place} that looked too ordinary to be innocent and started digging.`, (c) => `The ground at the ${c.place} was ${c.weather === 'rain' ? 'soft with rain' : c.season === 'winter' ? 'stubborn with cold' : 'ready to talk'}, so I went down.`, () => `I dug by feel, which is a terrible way to dig and the only one I have.`],
    result: {
      triumph: [(c) => (c.find ? `Down in the dark my hands closed on ${withArticle(c.find)}. It felt old and warm from the soil. I am calling it mine until someone proves otherwise.` : `I found something small and warm from the soil. I am calling it mine until someone proves otherwise.`), (c) => (c.find ? `The hole gave me ${withArticle(c.find)} and a strange feeling that it had been waiting.` : `The hole gave me something it had been saving.`), (c) => (c.find ? `Three scoops down there was ${withArticle(c.find)}, sitting in the dirt as if it had only just stopped moving.` : `Three scoops down there was something that had only just stopped moving.`)],
      strange: [() => `The hole went deeper than the dirt should allow. I stopped. I am going back with a better stick.`, () => `At the bottom there was a flat place, too flat, like a floor. I covered it back up very gently.`, () => `The soil changed colour halfway down, as if I had crossed into another season.`],
      scrape: [() => `I dug straight into a root and the root won.`, () => `A stone I did not see took the skin off my knuckles. I salute the stone.`],
      lost: [() => `I dug a very good hole in the wrong place. A true classic.`, (c) => `Nothing at all under the ${c.place}. The ground keeps its secrets, and its manners.`],
      oops: [() => `I fell into my own hole. It is deeper from the inside. A lesson, dug by hand.`, () => `The side of the hole came down on my boots. I left it as a monument.`],
    },
    tail: [(c) => (c.interest ? `This is exactly the kind of thing ${c.interest} was made for.` : `I filled it in so nobody falls in. Mostly me.`), () => `I will dig again somewhere else, just to be fair.`, (c) => (c.carrying ? `I put my ${c.carrying} down to dig and nearly forgot it.` : `My hands smell of ${c.season} dirt.`)],
  },
  climb: {
    titles: [() => 'Climb the highest thing I can find', (c) => `Climb above the ${c.place}`, () => 'Get up high and look at everything at once', (c) => `Go up the steepest thing near the ${c.place}`],
    scene: [(c) => `Near the ${c.place} I chose the tallest thing in reach and began going up it.`, (c) => `The ${c.weather} ${c.part} made the rocks near the ${c.place} slippery and tempting.`, () => `I climbed the way I do most things, curious first and careful second.`],
    result: {
      triumph: [() => `From the top, my whole world is a handful of colour. I stood there until the wind got bored of me.`, (c) => `Up there I could see the ${c.place} and a long way past it. The world looked small and extremely well made.`],
      strange: [() => `Up high, the world looked arranged, like someone had set it out on purpose. I do not like how much I liked that thought.`, () => `At the top there was a smooth worn hollow, exactly the size of someone sitting. I did not sit. I thought about who did.`],
      scrape: [() => `I got three quarters of the way up, slid, and have decided that was the plan.`, () => `My hands slipped at the last move and the rock took a little of me as a toll.`],
      lost: [() => `I climbed the wrong thing. It was a very large rock and it did not want me.`, (c) => `I went up and then lost track of where I was in ${c.part} haze. The ground came back to me slowly.`],
      oops: [() => `I made it up and could not work out how to come down. I came down. Not elegantly.`, () => `I got stuck with one foot in each of two bad ideas. I recommend neither.`],
    },
    tail: [(c) => (c.interest ? `${c.interest[0].toUpperCase()}${c.interest.slice(1)} looks different from up there.` : `Everything looks like a plan from above.`), () => `My legs are still climbing in their sleep.`, (c) => `Next time I will bring a ${c.carrying ?? 'rope'}.`],
  },
  dare: {
    titles: [(c) => `Do what I dared myself to do${c.dare ? '' : ''}`, () => 'Keep a promise made to nobody', () => 'Do the thing I dared myself to do'],
    scene: [(c) => `I had been putting it off, and at the ${c.place} ${c.part} I stopped negotiating with myself.`, (c) => `In ${sky(c)} the dare finally stopped being an idea.`],
    result: {
      triumph: [(c) => `${c.dare ? c.dare[0].toUpperCase() + c.dare.slice(1) : 'The dare'}. Done, with style, and nobody saw it except the sky.`, () => `Done. I felt taller afterwards, which is silly and also true.`],
      strange: [() => `I did it and something odd happened afterwards: it felt less like a dare and more like a promise.`, () => `I did it, and the place felt a little different when I finished, as if it had been waiting to be asked.`],
      scrape: [() => `I did it. Mostly. The bruise is a good witness.`, () => `I did it and paid for it in scrapes. Fair price.`],
      lost: [() => `I started the dare and wandered off into something else entirely. Counts anyway.`, () => `Halfway through I got distracted by a better idea. The dare will wait and so will I.`],
      oops: [() => `I did it badly, loudly and with great commitment. That has to count for something.`, () => `I did it and fell over at the end. The ending is the part I will tell.`],
    },
    tail: [() => `I want another one.`, (c) => (c.interest ? `I wonder what ${c.interest} would dare me to do.` : `I am a little prouder than I should be.`), () => `Dares are strange: they go quiet the moment you say yes.`],
  },
};

const first8 = (t: string) => norm(t).split(' ').slice(0, 8).join(' ');
export function titleFor(kind: string, c: TellCtx, rng: Rng, recentTitles: string[]): string {
  const kit = KITS[kind] ?? KITS.dare;
  const seen = new Set(recentTitles.map(norm)), seen8 = new Set(recentTitles.map(first8));
  const opts = kit.titles.map((f) => f(c));
  const fresh = opts.filter((t) => !seen.has(norm(t)) && !seen8.has(first8(t)));
  if (fresh.length) return rng.pick(fresh);
  // every wording was used lately: make a new one from the real moment instead of repeating or tagging "(again)"
  const base = rng.pick(opts).replace(/\s*\(again\)$/, '');
  // a prefix changes the first words, which is what the 14-day check compares; a suffix would not
  const lc = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const alts = [`${cap(c.weather)} ${c.part}, second try: ${lc(base)}`, `At the ${c.place} in ${c.season}: ${lc(base)}`, c.company ? `With ${c.company} grumbling: ${lc(base)}` : `Alone with the ${c.place}: ${lc(base)}`, c.creature ? `With ${c.creature} watching: ${lc(base)}` : `${cap(c.part)} edition: ${lc(base)}`];
  return rng.pick(alts.filter((t) => !seen.has(norm(t)) && !seen8.has(first8(t))).concat(alts.slice(0, 1)));
}

/** a sentence about who or what was along for it, from the real neighbors and creatures near it */
export function companyLine(kind: string, c: TellCtx, rng: Rng): string {
  const opts: string[] = [];
  if (c.company) opts.push(`${c.company} came along and complained about the ${c.weather === 'clear' ? 'light' : c.weather}, mostly to be heard.`, `${c.company} followed me for a while, muttering that this was a terrible idea, and did not leave.`, `${c.company} watched from a safe distance and gave advice I did not take.`);
  if (c.creature) opts.push(`${c.creature[0].toUpperCase()}${c.creature.slice(1)} followed at a distance, in case it was interesting.`, `${c.creature[0].toUpperCase()}${c.creature.slice(1)} stopped to watch and then pretended it had not.`);
  return opts.length ? rng.pick(opts) : '';
}

/** write a telling that is not word-for-word, nor sentence-for-sentence, one of the recent ones. `recent` = tellings from the last ~14 days. */
export function compose(kind: string, outcome: Outcome, c: TellCtx, rng: Rng, recent: string[]): string {
  const kit = KITS[kind] ?? KITS.dare;
  const seenFull = new Set(recent.map(norm)), seen8 = new Set(recent.map(first8));
  const seenSentences = new Set(recent.flatMap((t) => t.split(/(?<=[.!?])\s+/).map(norm)));
  let fallback = '';
  for (let i = 0; i < 60; i++) {
    const scene = rng.chance(0.75) ? rng.pick(kit.scene)(c) : '';
    const company = (c.company || c.creature) && rng.chance(0.5) ? companyLine(kind, c, rng) : '';
    const result = rng.pick(kit.result[outcome])(c);
    const tail = rng.chance(0.55) ? rng.pick(kit.tail)(c) : '';
    const text = [scene, company, result, tail].filter(Boolean).join(' ');
    if (!fallback) fallback = text;
    if (seenFull.has(norm(text)) || seen8.has(first8(text))) continue;
    if (recent.length && seenSentences.has(norm(result))) continue; // the key sentence is fresh too
    return text;
  }
  // every combination used lately: lead with the actual moment so it is still its own telling
  const lead = `${c.part[0].toUpperCase()}${c.part.slice(1)} at the ${c.place}, ${c.weather}${c.company ? `, ${c.company} grumbling nearby` : ''}: `;
  return `${lead}${fallback}`;
}
