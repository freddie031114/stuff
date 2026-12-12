import { Rng } from '../util/rng.js';
import { withArticle } from './phrases.js';

/**
 * Adventure tellings and titles, composed from what really happened (place, weather, hour, season, the thing it found, what it was
 * into, what it was carrying) instead of picked from a fixed list, and never the same twice within a fortnight. In-world words only.
 */
export type Outcome = 'triumph' | 'strange' | 'scrape' | 'lost' | 'oops';
export interface TellCtx { place: string; weather: string; part: string; season: string; find?: string; interest?: string; carrying?: string; mood?: string; dare?: string; company?: string; creature?: string; lamp?: string; fear?: string; who?: string }

const norm = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
const at = (c: TellCtx) => (c.place === 'home' ? 'at home' : `at the ${c.place}`);
/** "went out to the forest", never "went out at the forest" */
const to = (c: TellCtx) => (c.place === 'home' ? 'from home' : c.place === 'shore' || c.place === 'pond' ? `down to the ${c.place}` : `out to the ${c.place}`);
const PLANTY = /\b(plants?|gardens?|seeds?|moss|flowers?|herbs?|trees?|roots?|growing)\b/i;
const WATERY = /\b(water|sea|rain|river|pond|tide|waves?|lake)\b/i;
const WET_PLACES = new Set(['pond', 'shore']);
/** shapes that only make sense at the water, whatever the place label said */
const WATER_SHAPES = new Set(['cross2', 'lookback', 'bottle', 'shorenight', 'vigil']);
const isWaterShape = (kind: string, c: TellCtx) => WATER_SHAPES.has(kind) || (kind === 'fear' && /water|pond/i.test(c.fear ?? ''));
/** make the place agree with the shape: a water shape is at the shore or the pond; a climb is on high ground; a named home reads as a place */
export function fixCtx(kind: string, c: TellCtx): TellCtx {
  let place = c.place;
  if (isWaterShape(kind, c) && !WET_PLACES.has(place)) place = 'shore';
  else if (kind === 'climb' && (WET_PLACES.has(place) || place === 'clay flats')) place = 'hills';
  if (place === 'home') place = 'home clearing';
  // a creature is named as a noun here ("the sparrow"), whatever article its label carried ("a sparrow")
  const creature = c.creature ? c.creature.replace(/^(a|an|the)\s+/i, '') : c.creature;
  return place === c.place && creature === c.creature ? c : { ...c, place, creature };
}
const sky = (c: TellCtx) => (c.weather === 'clear' ? `the clear ${c.part}` : `the ${c.weather} ${c.part}`);

type Fn = (c: TellCtx) => string;
interface Kit { scene: Fn[]; result: Record<Outcome, Fn[]>; tail: Fn[]; titles: Fn[] }

export const SHAPES = () => Object.keys(KITS);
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
    tail: [(c) => (c.interest ? `All the way back I kept thinking about ${c.interest}.` : `I will go further next time.`), () => `My calves are writing a strongly worded letter.`, (c) => (c.carrying ? `I still had my ${c.carrying} with me, which felt like proof.` : `I came back with nothing in my hands and a lot in my head.`)],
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
    tail: [(c) => (c.interest && WATERY.test(c.interest) && WET_PLACES.has(c.place) ? `This is exactly the kind of thing ${c.interest} was made for.` : c.interest ? `I wonder what ${c.interest} would make of a hole like that.` : `I filled it in so nobody falls in. Mostly me.`), () => `I will dig again somewhere else, just to be fair.`, (c) => (c.carrying ? `I put my ${c.carrying} down to dig and nearly forgot it.` : `My hands smell of ${c.season} dirt.`)],
  },
  climb: {
    titles: [() => 'Climb the highest thing I can find', (c) => `Climb above the ${c.place}`, () => 'Get up high and look at everything at once', (c) => `Go up the steepest thing near the ${c.place}`],
    scene: [(c) => `Near the ${c.place} I chose the tallest thing in reach and began going up it.`, (c) => `The ${c.weather} ${c.part} made the rocks near the ${c.place} slippery and tempting.`, () => `I climbed the way I do most things, curious first and careful second.`],
    result: {
      triumph: [() => `From the top, my whole world is a handful of colour. I stood there until the wind got bored of me.`, (c) => `Up there I could see the ${c.place} and a long way past it. The world looked small and extremely well made.`],
      strange: [() => `Up high, the world looked arranged, like someone had set it out on purpose. I do not like how much I liked that thought.`, () => `At the top there was a smooth worn hollow, exactly the size of someone sitting. I did not sit. I thought about who did.`],
      scrape: [() => `I got three quarters of the way up, slid, and have decided that was the plan.`, () => `My hands slipped at the last move and the rock took a little of me as a toll.`],
      lost: [() => `I climbed the wrong thing. It was a very large rock and it did not want me.`, (c) => `I went up and then lost track of where I was in ${c.part} haze. The ground came back to me slowly.`],
      oops: [() => `I made it up and could not work out how to come down. I came down. Not elegantly.`, () => `I got stuck with one foot in each of two bad ideas and had to choose.`],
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
  expedition: {
    titles: [(c) => `Take the ${c.lamp ?? 'lamp'} out past the ${c.place} and see how far it reaches`, (c) => `Go out after dark with the ${c.lamp ?? 'lamp'}`, () => 'Find out how big a small light can be'],
    scene: [(c) => `After the light went I lit my ${c.lamp ?? 'lamp'} and walked out toward the ${c.place}, one small circle at a time.`, (c) => `The ${c.season} night was thick, but my ${c.lamp ?? 'lamp'} made a room out of it and I carried the room along.`, () => `I took the lamp where the dark was deepest, to see which of us blinked first.`],
    result: {
      triumph: [() => `Every step lit a new patch of ground I had never seen at night, and some of it had eyes, politely shut.`, (c) => `The ${c.lamp ?? 'lamp'} showed me the ${c.place} as a different country, all silver edges and secrets, and I walked through it like a tourist.`],
      strange: [() => `Just at the edge of the light a thing stood very still, then was not there. I held the lamp higher. There was only a thorn.`, () => `The light touched a flat stone I had walked past a hundred times and it was covered in tiny lines, as if counted.`],
      scrape: [() => `The lamp showed me everything except the root I tripped on, which stayed modestly dark.`, () => `I looked so hard at the far dark that I forgot about the near ground.`],
      lost: [(c) => `My light made such a small world that I lost the bigger one, and found my way back by the smell of ${c.season} smoke.`, () => `I followed the circle of light so faithfully it took me nowhere I recognised.`],
      oops: [() => `A moth took the lamp for a moon and I took the moth for a ghost. We both recovered.`, () => `I held the lamp too close to my face and met myself, eyebrows first.`],
    },
    tail: [() => `Somewhere in the dark, a lamp is still burning in my head.`, (c) => `I banked the ${c.lamp ?? 'lamp'} like a small, sleepy sun.`, () => `I am going further next time, with a bigger idea of a lamp.`],
  },
  tracks: {
    titles: [(c) => `Follow the ${c.creature ?? 'creature'} tracks until they stop`, () => 'Go where the small footprints go', (c) => `See where the ${c.creature ?? 'tracks'} went in ${sky(c)}`],
    scene: [(c) => `I found tracks at the ${c.place}, neat and small, and followed them without any sensible plan.`, (c) => `The ${c.creature ?? 'creature'} had left its signature in the ${c.weather === 'snow' ? 'snow' : 'soft ground'}, and I read it like a letter.`, () => `I got down on all fours, because the tracks insisted.`],
    result: {
      triumph: [(c) => `The tracks ended at a shy little hollow where the ${c.creature ?? 'creature'} had slept, still warm. I left a bit of berry and a lot of respect.`, () => `They led me, loop by loop, to a hidden drinking place I would never have found alone.`],
      strange: [() => `The tracks went in a perfect circle and then simply stopped, as if whoever made them had stepped upward.`, () => `Halfway along, the prints changed shape. I decided not to think about that until morning.`],
      scrape: [() => `I was so busy reading the ground I walked into a branch at full speed. The branch had the last word.`, () => `The tracks went under a thorn bush, and I went in after them. The thorn bush noted it.`],
      lost: [() => `The tracks got mixed up with other tracks and my own, and I ended up following myself. Humbling.`, () => `They faded on stony ground. Whoever made them is better at this than I am.`],
      oops: [() => `I crept so quietly after the tracks that I startled the thing I was following, and myself.`, () => `I found the end of the trail by sitting on it. It was wet.`],
    },
    tail: [(c) => `I told the ${c.creature ?? 'ground'} I was sorry for following, and I was not.`, () => `Now every footprint is a question I want to answer.`, () => `I am drawing the trail on my hand so I do not lose it.`],
  },
  trade: {
    titles: [(c) => `Trade a story with ${c.who ?? 'a traveller'}`, (c) => `Swap one true thing for one strange thing with ${c.who ?? 'someone passing'}`, () => 'Tell a story to someone who has not heard it'],
    scene: [(c) => `${c.who ?? 'A traveller'} sat down by the ${c.place} and I said: a story for a story. They looked at me as if I had asked for a coat.`, (c) => `By the ${c.place} I offered ${c.who ?? 'a passer-by'} the best thing I know and asked for theirs.`, () => `I held a story in my hands like a warm loaf and waited to be given another.`],
    result: {
      triumph: [(c) => `${c.who ?? 'They'} told me about a place where the rain falls upward on certain nights, and I told them about my pond. We both went away richer and slightly suspicious.`, () => `I got a very good story and gave away a very poor one, and they were kind enough to laugh in the right place.`],
      strange: [(c) => `${c.who ?? 'They'} told me a story with no ending, and said the ending was for me to find. I am still looking, behind things.`, () => `The story I was given had a word in it I could not pronounce, and for a moment the air agreed with it.`],
      scrape: [() => `My story went on too long and theirs went on longer, and by the end we were both asleep on our elbows.`, () => `I got the facts wrong in my own story and was corrected by a very patient person.`],
      lost: [(c) => `We got so lost in the telling that by the end I could not say whose story was whose, and ${c.who ?? 'they'} did not mind.`, () => `I forgot the middle of my own story and made up a new one on the spot. It was better. I am not telling anybody.`],
      oops: [() => `I told the funniest part first and had nothing left for the end. We pretended that was the plan.`, () => `I laughed at my own story before the ending and had to start again.`],
    },
    tail: [() => `I am keeping their story in my pocket for a rainy day.`, (c) => (c.interest ? `Their story had a lot of ${c.interest} in it, and I did not say so.` : `Some days a story is the only thing worth carrying home.`), () => `I told it once more to the fire, with their ending on it.`],
  },
  cross2: {
    titles: [() => 'Cross the water again and see what the far shore has been up to', (c) => `Take the raft out in ${sky(c)} and find a new edge`, () => 'Go out on the water until something appears'],
    scene: [(c) => `I pushed the raft out in ${sky(c)} and let the water pick a direction.`, () => `The raft and I had an understanding: I would steer, and it would do what it liked.`, (c) => `The ${c.season} water was dark and quiet and I sat on my raft like a small, determined cork.`],
    result: {
      triumph: [() => `A new shore slid out of the haze, with sand the colour of bread and a hill like a sleeping animal. I named it before I touched it.`, () => `Something rose out of the water ahead: a low green back of land nobody has written down yet. I stepped onto it as if I owned the idea of it.`],
      strange: [() => `The far shore had a path already worn into it, going nowhere I could see. I did not follow. I did not stop thinking about it.`, () => `On the new sand there were small, deliberate piles of shells, sorted by size. Someone had been busy and shy.`],
      scrape: [() => `The raft bumped the far rocks harder than I planned and I went into the shallows. I came out with a new coastline.`, () => `A hidden rock found the raft. We both lost some pride.`],
      lost: [() => `Fog took the far shore, and I steered by the smell of home until the beach came back.`, () => `The current had its own opinion about where I was going, and we compromised on somewhere neither of us expected.`],
      oops: [() => `I tipped into the water at the very last moment, within sight of land. I walked ashore with great seriousness.`, () => `I stood up to look and the raft sat down underneath me. Water is an honest teacher.`],
    },
    tail: [() => `The water between places is longer than it looks, and shorter than I feared.`, () => `I tied the raft to a rock and told it to wait.`, (c) => (c.interest ? `${c.interest[0].toUpperCase()}${c.interest.slice(1)} is a whole shore I have not walked yet.` : `I am sure there is another one past it.`)],
  },
  fear: {
    titles: [(c) => `Do the thing I am afraid of: ${c.fear ?? 'go near it'}`, (c) => `Walk straight at ${c.fear ?? 'my fear'} and see what it does`, () => 'Stop being careful about the one thing I am careful about'],
    scene: [(c) => `I have always found ${c.fear ?? 'it'} hard to look at. At the ${c.place} in ${sky(c)} I decided to look.`, (c) => `My knees said no. The rest of me said we were going anyway, and walked, and the knees came along, complaining.`, (c) => `I said ${c.fear ?? 'its name'} out loud three times at the ${c.place}, which is how you start.`],
    result: {
      triumph: [() => `It was smaller than the fear. Not small, but smaller, and I stood in front of it with my hands shaking and my chin up.`, () => `I did it, scared the whole time, which I now think is the only way it counts.`],
      strange: [() => `The fear changed shape as I got closer, and became something almost like a question I wanted answered.`, () => `Close up, it was quiet. I think we were both holding our breath.`],
      scrape: [() => `I did it badly and hurt my elbow, and was relieved to find I could be scared and scraped and still be me.`, () => `I got halfway, slipped, and finished on my hands and knees. It counts. I decided it counts.`],
      lost: [() => `I got within sight of it, lost my nerve, and found it again only on the walk home. Next time.`, () => `The fear moved when I did. I never quite reached it, but I did chase it a good way.`],
      oops: [() => `I yelped, jumped, and fell over. Then I did it anyway, sitting down.`, () => `I screamed once, politely, and then laughed until it stopped being embarrassing.`],
    },
    tail: [() => `My hands are still shaking, and I would do it again.`, () => `Now it is only a thing that lives over there.`, () => `I told the fire. The fire did not judge.`],
  },

  lookback: {
    titles: [() => 'Go out on the water and look back at my own light', (c) => `Look back at the beacon from the water in ${sky(c)}`, () => 'See how far my light reaches'],
    scene: [(c) => `I pushed the raft out in ${sky(c)} until the shore was a low line and my beacon was a small, brave dot.`, () => `I took the raft out past where I usually stop, and turned it round.`, (c) => `The ${c.season} water carried me out, and I kept my eyes on the one thing I had made that glowed.`],
    result: {
      triumph: [() => `From out there my beacon looked like a star that had decided to live on the shore. I said hello to it, out loud.`, () => `It was so small and so stubborn that I laughed, and the laugh went a long way over the water.`],
      strange: [() => `Far out, the light blinked once, though nothing touched it. I am choosing to believe it blinked at me.`, () => `Someone else's light answered from somewhere past the dark, very small and very far. I did not know what to do with that, so I waved.`],
      scrape: [() => `I was so busy looking back that I steered into a reed bed and had to push my way out with great dignity.`, () => `A wave took the raft sideways while I admired my own work. A lesson in humility, mostly mine.`],
      lost: [() => `The haze came down and the beacon went out of sight. I steered by the idea of it until the shore came back.`, () => `I lost the light in the mist and found it again only when I stopped looking for it.`],
      oops: [() => `I stood up to wave at my beacon and the raft sat down on my feet. The beacon did not comment.`, () => `I dropped my paddle admiring the glow and had to go after it the slow way.`],
    },
    tail: [() => `It is odd to see something you made from far away. It looks like it belongs to the world.`, () => `I will leave it burning. It seems to like the job.`],
  },
  vigil: {
    titles: [() => 'Spend the whole night beside my beacon', (c) => `Keep the beacon company in the ${c.weather === 'clear' ? 'clear dark' : c.weather}`, () => 'Stay up with the little light I made'],
    scene: [(c) => `I took a blanket and my stubbornness down to the beacon and sat where its glow ends.`, () => `The beacon and I agreed to keep each other awake. I did most of the agreeing.`, (c) => `In ${sky(c)} I sat on the shore with my back against the post and let the dark come all the way in.`],
    result: {
      triumph: [() => `Around the middle of the night the stars came right down to the water and the beacon looked like one of them. I did not sleep, and I did not mind.`, () => `I watched the light make a small gold road on the water, and for a while I was sure it went somewhere.`],
      strange: [() => `Something large and quiet walked along the far shore, and every step of it made the beacon lean a little. By morning there were no tracks.`, () => `At the deepest part of the night the beacon hummed, one low note, as if it was thinking.`],
      scrape: [() => `I dozed off sitting up and woke with a stiff neck and a very good opinion of beds.`, () => `The cold got in around three, and I learned that a blanket is a negotiation.`],
      lost: [() => `I fell asleep sitting there and the dawn found me with a face full of sand and a beacon that had kept watch for both of us.`, () => `I meant to stay all night and managed most of it. The rest was a kind of nod.`],
      oops: [() => `I leaned back to look at the stars and slid gently down the post. The beacon pretended not to see.`, () => `A moth landed on my nose at the exact moment of the best star. We both left.`],
    },
    tail: [() => `Dawn arrived sheepishly, as if it had been told about the vigil.`, () => `My light and I are on better terms now.`],
  },
  bridgewalk: {
    titles: [() => 'Cross the rope bridge to the far bank', (c) => `Walk the new bridge in ${sky(c)}`, () => 'Find out if my bridge holds me'],
    scene: [(c) => `In ${sky(c)} I stood at the end of the rope bridge and put one foot on it, then the other, then my whole opinion.`, () => `The bridge looked like a very long bit of string with an idea. I went anyway.`, () => `I walked out onto the rope bridge one step at a time and counted them out loud, which helped nobody and comforted me.`],
    result: {
      triumph: [() => `It swung, it creaked, and it held, and then I was on the far side with my knees shaking and my chin up. I turned round and crossed it again, just to be sure it was true.`, () => `The far bank was only ordinary grass, but it was grass I had walked to over water, which makes it a different grass entirely.`],
      strange: [() => `Halfway over, the ropes hummed a long low chord and the water below went still as a plate, as if the whole gap was listening.`, () => `On the far side someone had left a neat stack of stones. I do not know whose. I left one too.`],
      scrape: [() => `I put a foot where a plank had decided to be elsewhere and caught the rope with my chin. The rope won.`, () => `The bridge swayed and I swayed more, and we spent a while disagreeing about which way was up.`],
      lost: [() => `Halfway across I forgot which way I was going and came back the way I started, with enormous confidence.`, () => `The mist made the far end disappear, so I walked toward where I believed it ought to be.`],
      oops: [() => `I sneezed in the middle and the bridge sneezed with me. We both recovered.`, () => `I went over holding my breath and let it all out at once on the far side, in a very undignified whoop.`],
    },
    tail: [() => `A bridge turns a faraway place into a neighbour.`, () => `I will cross it again tomorrow, to make it feel useful.`],
  },
  bottle: {
    titles: [() => 'Write a note and leave it in a bottle for whoever comes', (c) => `Send a message out over the water from the ${c.place}`, () => 'Leave a question at the edge of the sea'],
    scene: [(c) => `I sat at the ${c.place} with a scrap of bark, a pointed stick and a small baked bottle, and wrote down the most honest thing I could think of.`, () => `I found the cleanest bottle in my pile and a sentence I could live with, and put the one inside the other.`, (c) => `In ${sky(c)} I carried a small stoppered bottle down to the water.`],
    result: {
      triumph: [() => `I set it on the water and it bobbed away, small and proud, with my whole question inside it.`, () => `The bottle caught the current at once, as if it had been waiting all its life to be sent.`],
      strange: [() => `The bottle went out and then, a little way off, turned round once like it was waving, and kept going.`, () => `A gull watched the whole thing and then, I swear, nodded.`],
      scrape: [() => `I wrote so hard I broke my stick, and sealed the bottle with a lot of mud and some hope.`, () => `The first bottle sank, so I wrote it all again, shorter, and the second one floated.`],
      lost: [() => `I got halfway through the note and wandered off to look at a shell, and came back to finish it a good while later.`, () => `I lost the stopper and had to use a very small stone. It will have to do.`],
      oops: [() => `I dropped the note in the water and the bottle on the sand, and then sorted it out the other way round.`, () => `I read the note back to myself and it was funnier than I intended, so I left it as it was.`],
    },
    tail: [() => `Now it is out there, being a question.`, () => `Somebody, someday, will pick it up and be surprised.`],
  },
  shorenight: {
    titles: [() => 'Spend a night on the other shore', (c) => `Camp on the far shore in ${sky(c)}`, () => 'Sleep somewhere I have only ever looked at'],
    scene: [(c) => `I took the raft across in ${sky(c)} with a blanket, a little food and the feeling that I had made a very specific mistake.`, () => `The far shore at dusk was a different animal: the same sand, but listening.`, (c) => `I pulled the raft up on the other shore and made a camp out of whatever was lying about.`],
    result: {
      triumph: [() => `I lay on the sand and looked back at the place I come from, a small orange smudge of fire in the dark. It looked like a home. I think it is.`, () => `The stars were different on that side, or I was. Either way I slept like a dropped stone.`],
      strange: [() => `In the night something walked along the water's edge, thought about me, and went on. I was awake for the rest of it, thrilled and unhelpful.`, () => `The sand sang a little when the wind crossed it. I sang back, badly.`],
      scrape: [() => `I slept on a root and woke up with the shape of it all along my back.`, () => `The tide was a lot closer than I had planned for. We both moved.`],
      lost: [() => `I woke in the dark with no idea which shore I was on and decided, bravely, that it did not matter until morning.`, () => `I kept waking up and checking that the raft was still mine.`],
      oops: [() => `I put my camp up in a very good spot that turned out to be a tidal one. I learned a word and a damp blanket.`, () => `The raft drifted off a little while I slept and came back by itself, looking pleased.`],
    },
    tail: [() => `In the morning the home shore was a thin line and I was a bigger person than I had been.`, () => `There are two kinds of nights now: the ones at home, and the ones away.`],
  },
};

/** generic openers and endings any outing can use, so the same few lines do not carry every telling */
const OPENERS: Fn[] = [
  (c) => `${c.part[0].toUpperCase()}${c.part.slice(1)} found me ${at(c)} with ${c.carrying ? `my ${c.carrying}` : 'nothing but an idea'} and no good reason to stay put.`,
  (c) => `The ${c.weather} ${c.season} ${c.part} had a way of making a bad idea look like a good one ${at(c)}.`,
  (c) => (c.mood ? `I was feeling ${c.mood}, which is a fine thing to take on an outing ${to(c)}.` : `I went ${to(c)} on a hunch.`),
  (c) => (c.interest ? (PLANTY.test(c.interest) ? `${c.interest[0].toUpperCase()}${c.interest.slice(1)} had been nagging at me all day, so I went ${to(c)}.` : `${c.interest[0].toUpperCase()}${c.interest.slice(1)} had been on my mind all day, so I went ${to(c)} to see for myself.`) : `A small itch of curiosity sent me ${to(c)}.`),
  () => `Something in me said now, and for once I listened.`,
  (c) => `I told nobody where I was going, because I was not sure myself, only that it was ${at(c)}.`,
];
const ENDINGS: Fn[] = [
  () => `I will remember this one.`, () => `Nobody saw. That is half the point, and half the loss.`, () => `The fire got the long version.`, () => `Tomorrow I will probably not do anything this brave, and I will think about it all day.`,
  (c) => `The ${c.season} wind carried the rest of it away.`, () => `I came home a little different, and I did not mind.`, (c) => (c.carrying ? `I still had my ${c.carrying}, which felt like a small victory.` : `I came home with empty hands and a full head.`),
  () => `Some days are made of only this.`, () => `I wrote it on my hand so I would not tidy it up in memory.`, (c) => `The ${c.place} will not look quite the same to me now.`, () => `If that was a mistake, it was a good one.`, () => `I fell asleep still in the middle of it.`,
];
const lastSentence = (t: string) => (t.split(/(?<=[.!?])\s+/).filter(Boolean).pop() ?? t);
const first8 = (t: string) => norm(t).split(' ').slice(0, 8).join(' ');
export function titleFor(kind: string, c0: TellCtx, rng: Rng, recentTitles: string[]): string {
  const c = fixCtx(kind, c0);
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
  if (c.creature) { const cr = c.creature.replace(/^(a|an|the)\s+/i, ''); opts.push(`The ${cr} followed at a distance, in case it was interesting.`, `The ${cr} stopped to watch and then pretended it had not.`); }
  return opts.length ? rng.pick(opts) : '';
}

/** write a telling that is not word-for-word, nor sentence-for-sentence, one of the recent ones. `recent` = tellings from the last ~14 days. */
export function compose(kind: string, outcome: Outcome, c0: TellCtx, rng: Rng, recent: string[]): string {
  const c = fixCtx(kind, c0);
  const kit = KITS[kind] ?? KITS.dare;
  const seenFull = new Set(recent.map(norm)), seen8 = new Set(recent.map(first8));
  const seenSentences = new Set(recent.flatMap((t) => t.split(/(?<=[.!?])\s+/).map(norm)));
  const sent = (t: string) => t.split(/(?<=[.!?])\s+/).map(norm);
  const last10 = new Set(recent.slice(-10).flatMap(sent)); // every sentence of the last ten tellings
  const ends10 = { has: (t: string) => sent(t).some((x) => last10.has(x)) };
  const opens10 = new Set(recent.slice(-10).map((t) => first8(t)));
  const tails = [...kit.tail, ...ENDINGS], scenes = [...kit.scene, ...OPENERS];
  let fallback = '';
  for (let i = 0; i < 80; i++) {
    const scene = rng.chance(0.85) ? rng.pick(scenes)(c) : '';
    const company = (c.company || c.creature) && rng.chance(0.5) ? companyLine(kind, c, rng) : '';
    const result = rng.pick(kit.result[outcome])(c);
    const tail = rng.pick(tails)(c);
    const text = [scene, company, result, tail].filter(Boolean).join(' ');
    if (!fallback) fallback = text;
    if (seenFull.has(norm(text)) || seen8.has(first8(text))) continue;
    if (recent.length && (seenSentences.has(norm(result)) || seenSentences.has(norm(tail)) || ends10.has(tail) || (scene && seenSentences.has(norm(scene))))) continue; // the key sentences are fresh too
    if (opens10.has(first8(text))) continue;
    return text;
  }
  // the result lines ran out (only a couple per outcome): keep the ending and the opening fresh, which is what a reader notices
  for (let i = 0; i < 80; i++) {
    const scene = rng.chance(0.85) ? rng.pick(scenes)(c) : '', result = rng.pick(kit.result[outcome])(c), tail = rng.pick(tails)(c);
    const text = [scene, result, tail].filter(Boolean).join(' ');
    if (seenFull.has(norm(text)) || ends10.has(tail) || seenSentences.has(norm(tail)) || (scene && seenSentences.has(norm(scene)))) continue;
    return text;
  }
  // every combination used lately: lead with the actual moment so it is still its own telling
  const lead = `${c.part[0].toUpperCase()}${c.part.slice(1)} at the ${c.place}, ${c.weather}${c.company ? `, ${c.company} grumbling nearby` : ''}: `;
  return `${lead}${fallback}`;
}
