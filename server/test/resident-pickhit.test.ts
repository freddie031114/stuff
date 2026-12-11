import { describe, it, expect } from 'vitest';
import { pickHit } from '../src/resident/outside/learn.js';

describe('pickHit', () => {
  it('prefers reference sources', () => {
    const h = pickHit([{ url: 'https://blog.example.net/fire' }, { url: 'https://en.wikipedia.org/wiki/Fire' }]);
    expect(h?.url).toContain('wikipedia');
  });
  it('never picks shops, maps, video or social pages', () => {
    expect(pickHit([{ url: 'https://www.jbhifi.com.au/collections/computer-parts/' }, { url: 'https://www.windy.com/' }, { url: 'https://www.youtube.com/watch?v=1' }, { url: 'https://shop.example.com/x' }])).toBeNull();
  });
  it('skips private addresses and keeps order among equals', () => {
    const h = pickHit([{ url: 'http://127.0.0.1/x' }, { url: 'https://a.example.org/1' }, { url: 'https://b.example.org/2' }]);
    expect(h?.url).toBe('https://a.example.org/1');
  });
});

describe('films and songs are not answers', () => {
  it('skips a film page when a better page is there', async () => {
    const { pickHit } = await import('../src/resident/outside/learn');
    const hit = pickHit([{ url: 'https://en.wikipedia.org/wiki/Stay_(2005_film)', title: 'Stay (2005 film) - Wikipedia' }, { url: 'https://en.wikipedia.org/wiki/Star', title: 'Star - Wikipedia' }]);
    expect(hit?.url).toBe('https://en.wikipedia.org/wiki/Star');
    expect(pickHit([{ url: 'https://en.wikipedia.org/wiki/Stay_(2005_film)', title: 'Stay' }])).toBeNull();
  });
});
