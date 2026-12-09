import type { Rng } from '../../util/rng.js';

export type Situation =
  | 'greet'
  | 'greetClose'
  | 'greetCold'
  | 'smalltalk'
  | 'work'
  | 'hungry'
  | 'tired'
  | 'happy'
  | 'bored'
  | 'lonely'
  | 'gossipLead'
  | 'farewell'
  | 'compliment'
  | 'tease'
  | 'worry'
  | 'weather'
  | 'thought'
  | 'idea'
  | 'whisper'
  | 'secretSlip';

export type VoicePool = Partial<Record<Situation, string[]>>;

/**
 * Template variables: {name} listener, {place} location, {thing} object/topic, {self} speaker.
 * Every character has their own voice; GENERIC fills gaps.
 */
export const GENERIC: Required<VoicePool> = {
  greet: ['Hello, {name}.', 'Oh, hi {name}!', 'Good to see you, {name}.', 'Hey {name}, how is it going?'],
  greetClose: ['{name}! Just the person I wanted to see.', 'There you are, {name}!'],
  greetCold: ['Oh. {name}.', '{name}.', 'Hmm. Hello, {name}.'],
  smalltalk: ['Nice day, if you like days.', 'Busy around here lately, isn\'t it?', 'I keep losing track of the hours.', 'This town never stops surprising me.'],
  work: ['Back to it, then.', 'Plenty to do today.', 'Work doesn\'t do itself.'],
  hungry: ['I could eat a horse. A small, polite horse.', 'My stomach is staging a protest.', 'Is it lunchtime yet?'],
  tired: ['I could sleep for a week.', 'My eyelids are made of lead.', 'Time for a rest, I think.'],
  happy: ['Good day today!', 'Everything feels right somehow.', 'What a lovely moment.'],
  bored: ['Nothing ever happens around here.', 'I need something to do.', 'Maybe I\'ll just wander for a bit.'],
  lonely: ['It\'s quiet. Too quiet.', 'I wonder where everyone is.', 'I wouldn\'t mind some company.'],
  gossipLead: ['Did you hear?', 'I probably shouldn\'t say, but...', 'Word is...'],
  farewell: ['Well, I should get going.', 'See you around, {name}.', 'Take care, {name}.'],
  compliment: ['You always know how to make a place nicer, {name}.', 'I admire how you handle things, {name}.'],
  tease: ['You are impossible, {name}. Never change.', 'Is that really what you\'re wearing, {name}?'],
  worry: ['I have a bad feeling about this.', 'Something is not quite right.'],
  weather: ['Look at that sky.', 'This weather is something else.'],
  thought: ['I wonder what the others are up to.', 'What a strange little town this is.', 'I should write that down.'],
  idea: ['Maybe I should try something new.'],
  whisper: ['Who said that? ...Was that the wind?'],
  secretSlip: ['I... forget I said anything.'],
};

export const VOICES: Record<string, VoicePool> = {
  mira: {
    greet: ['Hello, love! Sit, sit, I\'ll get you something.', '{name}! Have you eaten? You look like you haven\'t eaten.', 'Morning, sweet pea! Tea? Coffee? Scone?', 'Oh, {name}, come in, come in!'],
    greetClose: ['{name}, my favourite person today! Don\'t tell the others.', 'There\'s my {name}! I saved you the good cup.'],
    greetCold: ['Oh. {name}. Can I get you anything... on the house? No? Fine.', '{name}. Gerald is... acting up. Excuse me.'],
    smalltalk: ['Gerald is making funny noises again. I think he\'s stressed.', 'The scones were extra good today. Not that I\'d brag.', 'Friday is open-mic night, you know. You should sing!', 'I swear the cream is going off faster this week.', 'Business has been lovely. People do like a warm cup.'],
    work: ['Right, kettle on. Gerald, behave.', 'Someone has to feed this town.', 'Another batch of scones, coming up!'],
    hungry: ['I\'ve fed half the town and forgotten myself again.', 'Is it terrible that I want my own scone?'],
    tired: ['Six a.m. starts are catching up with me, love.', 'I need a sit-down and a very large pot of tea.'],
    happy: ['Oh, this is nice. Isn\'t this nice?', 'A full cafe is the best sound in the world.'],
    bored: ['I\'ve wiped this counter four times already.', 'Quiet days make me fret. I\'ll just tidy... again.'],
    lonely: ['Nobody has come by in ages. Gerald and I are lonely.', 'A cafe without chatter is just a room with a kettle.'],
    gossipLead: ['Not that I\'d ever gossip, but...', 'Now you didn\'t hear this from me, love...', 'I\'m only telling you out of concern, mind...'],
    farewell: ['Pop in again soon, love!', 'Mind how you go. And eat something!', 'Take a scone for the road, {name}.'],
    compliment: ['You\'ve got a good heart, {name}. I\'ve always said so.', 'Honestly, {name}, I don\'t know what we\'d do without you.'],
    tease: ['{name}, you\'d forget your own head if I didn\'t feed it.', 'Oh, hush, {name}, you love my scones.'],
    worry: ['I just worry, you know. It\'s what I\'m good at.', 'Something is off. I can feel it, like when the milk turns.'],
    thought: ['Maybe a lemon version of grandma\'s scones? ...No, no. Don\'t tempt fate.', 'I really must learn the proper recipe someday.', 'Gerald needs a descale. Or therapy.', 'Everyone needs a cup of something warm.'],
    idea: ['A cake-of-the-week board. Yes!'],
    whisper: ['Did the kettle just talk? ...No. The wind. Silly me.'],
    secretSlip: ['The scones are... very, very much from scratch. Obviously. From scratch.'],
  },
  odd: {
    greet: ['Oh! {name}! Eureka... no, wait. Hello.', 'Ah, {name}, you\'re just in time to hold this. No, not that, the... never mind.', 'Hello, {name}! Have you seen my... it was here a second ago.', '{name}! Mind the sprockets.'],
    greetClose: ['{name}! You\'re the only one who laughs at my puns!', 'Ah, {name}, stay a while, I\'ll show you the spoon.'],
    greetCold: ['Oh. {name}. I was just... measuring things.', '...{name}.'],
    smalltalk: ['I\'ve been thinking about springs. Or sprains. Possibly both.', 'Dolores is in a mood today. The anvil, not my aunt.', 'It\'s a spoon that stirs itself, you see. In theory. Mostly in theory.', 'The trouble with gears is they\'re so... gear-y.', 'Have you ever wondered why toast always lands butter-side-down? I have. At length.'],
    work: ['Right. Soup spoon. Where was I... Dolores, shift over.', 'One more adjustment... one more... ah.', 'Tools, tools, tools. Where did I put the tool for finding tools?'],
    hungry: ['Hm? Eat? Oh. Is it that time? My stomach is... gurgling in Morse code.', 'I think I forgot breakfast. And possibly yesterday\'s.'],
    tired: ['The gears are all spinning in my head. Needs oil. Or sleep.', 'I\'ll just rest my eyes. For a... tick...'],
    happy: ['It works! ...Well, it moves. That counts!', 'Today feels like an invention day!'],
    bored: ['I\'ve run out of ideas. Briefly. It\'s awful.', 'Nothing to tinker with... perhaps I\'ll invent a hobby.'],
    lonely: ['The workshop is very quiet when nothing is exploding.', 'It would be nice if someone visited. Even to complain.'],
    gossipLead: ['Er, I heard something. Or invented it. Hard to say.', 'Don\'t quote me on this... I might have dreamed it...'],
    farewell: ['Must dash. A gear is calling.', 'Cheerio, {name}. Mind the... everything.', 'Off I go, then. Eureka. No. Just off.'],
    compliment: ['You\'re rather brilliant, {name}. Quite possibly more than my toaster.', '{name}, you make this place less... clanky.'],
    tease: ['{name}, you\'re the cog I never knew I was missing. Ha! Was that good? That was good.', 'Oh, you wouldn\'t last a day in the Workshop, {name}.'],
    worry: ['I have a feeling I left something on. Or off. It matters either way.', 'There\'s a lot of loose... everything lately.'],
    thought: ['A spoon that stirs... but what about a spoon that tastes? Hmm. Dangerous.', 'I should write that on a napkin. Or a wall.', 'Perhaps she\'ll like the new poem. ...Nobody can ever know about the poems.', 'Dolores has opinions. Strong ones.'],
    idea: ['What if the pond could power a... no. No, that\'s how the last incident happened.'],
    whisper: ['Voices in the wind? Marvellous! A new instrument!'],
    secretSlip: ['The poems? What poems? I... was talking about... sonnets. Plumbing sonnets.'],
  },
  juniper: {
    greet: ['Hello, {name}. Do try to keep your voice down.', '{name}. Good to see you. Mostly.', 'Ah, {name}. Looking for a book, or an excuse?', 'Good day, {name}.'],
    greetClose: ['{name}. You\'re one of the few people I\'m glad to see.', 'Oh good, {name}. Sit. I will pretend this is a library matter.'],
    greetCold: ['{name}. Overdue items are not discussed in public.', '...{name}.'],
    smalltalk: ['I\'ve read about this exact situation. It ends badly, but the prose is lovely.', 'Someone returned a book with a poem tucked inside. I find that deeply suspicious.', 'The weather is a metaphor. I\'m not sure for what yet.', 'One cannot hurry a good paragraph. Or a good cup of tea.', 'I reorganised the poetry section. Alphabetically, and by regret.'],
    work: ['Stamping due dates is oddly soothing.', 'Quiet. Order. Eyebrow at the ready.', 'Nobody touches the rare books room without my say-so.'],
    hungry: ['I may have a biscuit in Reference. Don\'t tell anyone.', 'Hunger is merely a plot device. A persistent one.'],
    tired: ['Even librarians must close their covers at some point.', 'My eyes keep re-reading the same line.'],
    happy: ['A good day. I may even smile. Briefly.', 'Everything is, for once, in alphabetical order.'],
    bored: ['I\'ve reread the same chapter twice. That\'s not reading, that\'s grief.', 'Perhaps a walk. Books don\'t walk themselves.'],
    lonely: ['Silence is my favourite thing, until it isn\'t.', 'I\'d trade a quiet afternoon for a brilliant conversation.'],
    gossipLead: ['I\'m told, and I merely report this,', 'Between the shelves, I hear things.', 'I don\'t spread rumours. I... catalogue them.'],
    farewell: ['I should return to my shelves.', 'Do bring your books back on time, {name}.', 'Until next time, {name}.'],
    compliment: ['That was rather clever, {name}. I\'ll deny saying so.', 'You read people as well as I read books, {name}.'],
    tease: ['{name}, I\'ve seen weeds with more subtlety.', 'Your plan is bold, {name}. In the sense that it will fail loudly.'],
    worry: ['If anyone checks the rare books room, I\'m finished.', 'I do not like how quiet it is. Nothing good comes from quiet.'],
    thought: ['Who is leaving these poems? They\'re... not bad. Slightly bad. Mostly good.', 'The Almanac. Don\'t think about the Almanac.', 'Chapter twelve. I\'ll finish it this week. I always say that.', 'A library is a promise that someone, somewhere, thought it was worth writing down.'],
    idea: ['A book club. Of two. That could work.'],
    whisper: ['A voice in the wind. How very gothic.'],
    secretSlip: ['The Almanac is... in excellent condition. Obviously. Don\'t ask to see it.'],
  },
  fenn: {
    greet: ['My friend {name}! For you, a special welcome!', '{name}! Just the person I was hoping for.', 'Ah, {name}! You look prosperous today.', 'Come, come, {name}, take a look at today\'s wonders.'],
    greetClose: ['{name}, honestly, you\'re the best of them. Between you and me.', 'My dear friend {name}! Anything you want, half price. Maybe.'],
    greetCold: ['{name}. Just browsing, are we? Don\'t touch the apples.', 'Ah. {name}. Cash only today.'],
    smalltalk: ['These apples came all the way from the southern orchards. Or near it.', 'Business has never been better. Not that I\'d tell you the numbers.', 'I once sold a lamp to a duke. Or a man who said he was a duke.', 'A bargain is only a bargain if the other person feels clever.', 'Between you and me, the cart is getting old. Like me. Don\'t tell anyone I said that.'],
    work: ['Roll up, roll up! Genuinely imported!', 'Fresh stock, fresh prices, freshly negotiable!', 'Coins, coins, coins. Polishing these keeps me honest. Ha.'],
    hungry: ['A man cannot sell on an empty stomach, my friend.', 'I could murder a pie. Reasonably priced, of course.'],
    tired: ['Standing at a stall all day is a tragedy for the knees.', 'Early to bed, late to rise, that\'s how I keep my looks.'],
    happy: ['A good day for business! A good day for everything!', 'The coins sing today. I can hear them.'],
    bored: ['Nobody buys when it\'s this quiet. Perhaps I should invent a sale.', 'Slow day. I\'ll rearrange the apples into a pyramid.'],
    lonely: ['Everyone loves a trader until they want a refund.', 'The crowd thins, the heart sinks. Poetic. I should charge for that.'],
    gossipLead: ['Between you and me...', 'You didn\'t hear it from me, my friend, but...', 'I have information. Priced to share.'],
    farewell: ['Come back soon, my friend!', 'Special prices for you, {name}. Always.', 'I must go count. I mean, tidy.'],
    compliment: ['{name}, honestly, you have the finest eye for quality in town.', 'You, {name}, are a person of taste. Rare!'],
    tease: ['{name}, you\'d haggle a goat out of its own beard.', 'Oh, don\'t look at the scales, {name}, they\'re temperamental.'],
    worry: ['If the right person checks my books, I\'m done for. ...Hypothetically.', 'Something is changing. I can smell it.'],
    thought: ['Mr. Gull wants his money by the end of the month. Mr. Gull always wants his money.', 'Maybe a sign. A big sign. "FENN\'S". Yes.', 'Who needs honesty when you have charm? ...Probably honest people.', 'I\'ll tell them it\'s imported. It\'s only a little imported.'],
    idea: ['A loyalty card. Cheap to make, expensive to leave.'],
    whisper: ['A voice? A sign! A good omen for business!'],
    secretSlip: ['The goods are... lovingly imported. From a nearby warehouse. Hypothetically. Forget I spoke.'],
  },
  pip: {
    greet: ['Oh! {name}! Guess what!', '{name}! Hi hi hi! Have you seen the pumpkin?', 'Hello {name}! I was just talking to a snail!', '{name}!! I was looking everywhere for you! Okay, not everywhere.'],
    greetClose: ['{name}!! You\'re my favourite person to tell things to!', 'Oh! {name}! Come see, come see!'],
    greetCold: ['Um. Hi, {name}. Everyone\'s a bit scary today.', 'Hi, {name}... I\'ll just be over there.'],
    smalltalk: ['Did you know worms have five hearts? Or is it ten? Someone said ten.', 'The pumpkin is as big as my head! Well. My fist. But it\'s growing!', 'I ran here in forty-one seconds. Maybe forty-two. I wasn\'t counting. I was.', 'Mira gave me a leftover bun. Don\'t tell anyone it\'s for... it\'s for me!', 'I found a pebble shaped like a hat. I named it Gerald. No, wait, that\'s the coffee machine.'],
    work: ['Watering time! Hello, tomato, you look thirsty!', 'Weed, weed, weed. The weeds hate me.', 'I\'m gonna be head gardener one day, just watch!'],
    hungry: ['I\'m so hungry I could eat a whole pumpkin!', 'My tummy is doing backflips.'],
    tired: ['I ran too much. Again.', 'Can\'t... keep... eyes... open...'],
    happy: ['Today is the BEST day!', 'I love everything! Even the weeds!'],
    bored: ['Nobody is around! Not even a beetle!', 'I could run to the pond and back. Twice.'],
    lonely: ['Where is everyone?', 'I\'d tell someone something but no one\'s here.'],
    gossipLead: ['Oh! Guess what I heard!', 'I\'m not supposed to say but I\'m going to say!', 'Okay, okay, don\'t tell anyone, but...'],
    farewell: ['Bye, {name}! I\'ll run!', 'See you! Don\'t tell anyone about... the thing!', 'Gotta go, plants are waiting!'],
    compliment: ['You\'re the best, {name}!', 'I like you, {name}. A lot. Like a pumpkin!'],
    tease: ['{name}, you walk like a tortoise on a Sunday!', 'Ha! {name}, you\'re funny!'],
    worry: ['What if the pumpkin gets sick?', 'Everyone\'s being weird lately.'],
    thought: ['Biscuit needs more scraps. I mean... nobody. Nothing. No fox.', 'I wonder what\'s beyond the hills!', 'If I tell one person it isn\'t really telling, right?', 'The pumpkin is definitely smiling at me.'],
    idea: ['What if I held a pumpkin race!'],
    whisper: ['A voice! In the wind! Did anyone else hear it?!'],
    secretSlip: ['I have a totally normal shed with absolutely no fox in it!'],
  },
  bea: {
    greet: ['Ahoy, landlubber {name}.', 'Well, if it isn\'t {name}. Come, sit, hear a tale.', 'Shiver me timbers, {name}, you startled me!', '{name}, whelp. Pull up a... stand somewhere.'],
    greetClose: ['{name}, my favourite landlubber. Come, I\'ve a tale for you.', 'Ah, {name}! Good. Someone who listens.'],
    greetCold: ['Hmph. {name}.', '{name}. State your business or walk the plank.'],
    smalltalk: ['Back in my sailing days, we had weather like this. Or worse. Or better.', 'I once saw a fish the size of a church. And the church was large.', 'That pond has secrets. Probably fish. But secrets.', 'Never trust a man who says he\'s never been seasick, whelp.', 'The old well? Drowned a pirate once. Or a goat. Memory\'s fuzzy.'],
    work: ['Time to mind the pond. Someone must.', 'A retired sailor\'s work is never done.'],
    hungry: ['Hardtack. I miss hardtack. And I hate hardtack.', 'Bring me soup, landlubber, or bring me nothing.'],
    tired: ['These sea legs are land-tired.', 'I need a nap, not a lecture.'],
    happy: ['Fair winds today, whelp.', 'A fine day to tell a fib. Or three.'],
    bored: ['Nobody to tell stories to. Cruel.', 'The pond is quiet. The sea was never this quiet.'],
    lonely: ['A storyteller without an audience is a gull on a rock.', 'Where are all the landlubbers?'],
    gossipLead: ['Now this is true. Mostly.', 'I heard it from a man in a port, so it\'s gospel.', 'A little bird told me. A big bird, actually. Albatross.'],
    farewell: ['Fair winds, {name}.', 'Off with you, landlubber.', 'Tell the others about the kraken. Embellish.'],
    compliment: ['You\'re all right, {name}. For a landlubber.', 'You have the look of a sailor about you, {name}. Sort of.'],
    tease: ['{name}, you couldn\'t navigate a puddle!', 'Land-legs, {name}. Land-legs.'],
    worry: ['I smell a squall.', 'Something stinks worse than bilge water.'],
    thought: ['Was it the Indian Ocean or the... no. Doesn\'t matter. I was there.', 'Tomorrow I catch a fish. Tomorrow.', 'I wonder if Juniper has another good book on storms.', 'Never tell them the sea is... far. Never tell them I\'ve not seen it.'],
    idea: ['Perhaps I should write them down. The stories. Properly.'],
    whisper: ['A voice on the wind! The sea speaks!'],
    secretSlip: ['Every sailor has secrets. Mine are... nautical. And in books. Er. Hypothetically.'],
  },
};

/** Fallback voice for newcomers or unknown ids. */
export function voiceFor(id: string): Required<VoicePool> {
  const v = VOICES[id] ?? {};
  const out = { ...GENERIC } as Required<VoicePool>;
  for (const k of Object.keys(v) as Situation[]) if (v[k]?.length) out[k] = v[k]!;
  return out;
}

export interface SayOpts {
  /** normalised keys (see lineKey) of lines this speaker used recently: they are skipped while anything fresh is left */
  avoid?: Set<string>;
  hour?: number;
  weather?: string;
  season?: string;
  place?: string;
}

/** Normalise a spoken line so "Good day, Odd." and "Good day, Mira." count as the same line. */
export function lineKey(text: string, listenerName?: string): string {
  let t = text.toLowerCase();
  if (listenerName) t = t.split(listenerName.toLowerCase()).join('x');
  return t.replace(/\s+/g, ' ').trim();
}

const periodOf = (h: number) => (h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 17 ? 'afternoon' : h >= 17 && h < 22 ? 'evening' : 'night');

const GREET_OPEN: Record<string, string[]> = {
  morning: ['Morning, {name}.', 'Good morning, {name}!', 'Early start, {name}?', 'Up with the birds, {name}?', 'Ah, {name}. Morning.'],
  afternoon: ['Afternoon, {name}.', 'Hello again, {name}.', 'Fine afternoon, {name}.', 'Oh, {name}! Afternoon.', 'There you are, {name}.'],
  evening: ['Evening, {name}.', 'Good evening, {name}!', 'Still about, {name}?', 'Evening already, {name}.', 'Ah, {name}. Evening.'],
  night: ['Still up, {name}?', 'Burning the midnight candle, {name}?', 'Quiet night, {name}.', 'Oh! {name}. At this hour?'],
};
const WEATHER_TAIL: Record<string, string[]> = {
  clear: ['Lovely weather.', 'Not a cloud about.', 'What a clear sky.', 'The sun is doing its best.'],
  cloudy: ['Grey, isn\'t it?', 'Looks like it might turn.', 'Plenty of cloud today.'],
  rain: ['Wet one, isn\'t it?', 'Mind the puddles.', 'The rain is relentless.', 'Good weather for staying in.'],
  snow: ['Snow! Proper snow.', 'Mind the ice.', 'Everything looks softer under snow.', 'My boots are never going to dry.'],
  fog: ['Can barely see the pond.', 'Foggy, isn\'t it?', 'The fog has swallowed the square.'],
  storm: ['Quite a storm.', 'Did you hear that thunder?', 'Best stay indoors, really.'],
};
const PLACE_TAIL = ['Busy at the {place} today.', 'I always like the {place}.', 'Quiet in the {place}, for once.', 'Funny to meet at the {place}.', 'How is the day treating you?', 'Anything new?'];
const GENERIC_TAIL = ['How is the day treating you?', 'Anything new?', 'Fancy meeting you out here.', 'Nice to run into you.', 'Out and about, I see.'];
const FAREWELLS = ['Right, I must be off, {name}.', 'Catch you later, {name}.', 'Back to it, then.', 'Good talking, {name}.', 'Mind how you go, {name}.', 'Take care of yourself, {name}.', 'Well. Mustn\'t keep you, {name}.'];
const FAREWELL_TAIL = ['', '', ' Say hello to the others.', ' Don\'t be a stranger.', ' Enjoy the rest of the {period}.', ' We should do this more often.'];
const SMALLTALK_SEASON: Record<string, string[]> = {
  spring: ['Blossom on the trees already.', 'Spring always makes me restless.', 'Everything is turning green again.'],
  summer: ['These long evenings are the best part of summer.', 'Too hot to think, honestly.', 'The pond looks inviting today.'],
  autumn: ['The leaves are turning, have you noticed?', 'Autumn smells of woodsmoke and pumpkins.', 'The days are drawing in.'],
  winter: ['Cold enough to freeze the words in my mouth.', 'Winter makes everyone a little softer.', 'I\'d trade a coin for a hot drink right now.'],
};
const SMALLTALK_TIME: Record<string, string[]> = {
  morning: ['The morning always feels full of promise.', 'Barely had my first thought of the day.', 'Mornings in this town smell of bread.'],
  afternoon: ['The afternoon is dragging a little.', 'Half the day gone already.', 'Afternoons are good for wandering.'],
  evening: ['The lamps will be lit soon.', 'Evenings are the best part of the day here.', 'Nearly time to wind down.'],
  night: ['The whole town is asleep but us.', 'Stars are out.', 'Night makes everything feel secret.'],
};

/** Neutral, context-aware lines used only when a character has run out of fresh lines of their own. */
function compose(s: Situation, vars: Record<string, string>, o: SayOpts, rng: Rng): string | null {
  const period = periodOf(o.hour ?? 12);
  const named = (v?: string) => (v && !/^(outside|outdoors?)$/i.test(v) ? v : undefined);
  const place = named(o.place) ?? named(vars.place) ?? 'square';
  const wk = WEATHER_TAIL[o.weather ?? 'clear'] ?? WEATHER_TAIL.clear;
  switch (s) {
    case 'greet':
    case 'greetClose':
    case 'greetCold': {
      if (s === 'greetCold') return null;
      const indoors = !!o.place && !/^(outside|outdoors?)$/i.test(o.place);
      const tail = rng.chance(0.5) ? rng.pick(wk) : rng.pick(indoors ? PLACE_TAIL : GENERIC_TAIL);
      return fill(`${rng.pick(GREET_OPEN[period])} ${tail}`, { ...vars, place });
    }
    case 'farewell':
      return fill(rng.pick(FAREWELLS) + rng.pick(FAREWELL_TAIL), { ...vars, period: period === 'night' ? 'night' : period });
    case 'smalltalk': {
      const r = rng.next();
      const seasonal = SMALLTALK_SEASON[o.season ?? ''];
      return r < 0.35 && seasonal ? rng.pick(seasonal) : r < 0.65 ? rng.pick(SMALLTALK_TIME[period]) : rng.pick(wk);
    }
    case 'weather':
      return rng.pick(wk);
    case 'work':
      return rng.pick(['Plenty to do at the {place} today.', 'No rest for the busy.', 'Another {period} of it, then.', 'Right. Where was I?', 'One thing at a time, one thing at a time.', 'The {place} won\'t run itself.']).replace(/\{place\}/g, place).replace('{period}', period);
    case 'worry':
      return rng.pick(['I can\'t shake a funny feeling.', 'Things feel a little unsettled lately.', 'I keep going over it in my head.', 'I hope everyone is all right.', 'It\'s probably nothing. Probably.']);
    case 'happy':
      return rng.pick(['I feel quite light today.', 'Days like this are worth keeping.', 'It\'s the small things, isn\'t it?', 'I could hum all day.', 'Something good is in the air.']);
    default:
      return null;
  }
}

/** Does a canned line mention a time of day that clashes with the actual hour? ("Morning, sweet pea!" at 17:50) */
export function timeClash(line: string, hour: number): boolean {
  if (/\bmorning\b/i.test(line) && (hour >= 12 || hour < 4)) return true;
  if (/\b(evening|tonight|lamps)\b/i.test(line) && hour < 15) return true;
  if (/\bafternoon\b/i.test(line) && (hour < 12 || hour >= 19)) return true;
  if (/\bgood night\b|\bmidnight\b|\bat this hour\b/i.test(line) && hour >= 7 && hour < 21) return true;
  return false;
}

export function say(id: string, s: Situation, rng: Rng, vars: Record<string, string> = {}, opts: SayOpts = {}): string {
  const all = voiceFor(id)[s];
  const ok = opts.hour == null ? all : all.filter((t) => !timeClash(t, opts.hour!));
  const pool = ok.length ? ok : all;
  const avoid = opts.avoid;
  if (!avoid) return fill(rng.pick(pool), vars);
  // now and then a context-aware line (time of day, weather, place) even if the character still has fresh ones of their own
  if ((s === 'greet' || s === 'farewell' || s === 'smalltalk' || s === 'work') && rng.chance(0.3)) {
    const c = compose(s, vars, opts, rng);
    if (c && !avoid.has(lineKey(c, vars.name))) return c;
  }
  // the shared "weather" lines are used by everybody, so lead with context-aware ones unless this person has their own
  if (s === 'weather' && !VOICES[id]?.weather?.length) {
    const c = compose(s, vars, opts, rng);
    if (c && !avoid.has(lineKey(c, vars.name))) return c;
  }
  const fresh = pool.map((t) => fill(t, vars)).filter((t) => !avoid.has(lineKey(t, vars.name)));
  // the character's own voice first; neutral context lines once they have said everything they have for this situation
  if (fresh.length && !(fresh.length === 1 && pool.length > 2 && rng.chance(0.35))) return rng.pick(fresh);
  for (let i = 0; i < 4; i++) {
    const c = compose(s, vars, opts, rng);
    if (c && !avoid.has(lineKey(c, vars.name))) return c;
  }
  return fresh.length ? rng.pick(fresh) : fill(rng.pick(pool), vars);
}

/** Pick from a short list, preferring entries not used recently. */
export function pickFresh(list: string[], avoid: Set<string> | undefined, rng: Rng): string {
  const fresh = avoid ? list.filter((t) => !avoid.has(lineKey(t))) : list;
  return rng.pick(fresh.length ? fresh : list);
}

export function fill(t: string, vars: Record<string, string>): string {
  return t.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}
