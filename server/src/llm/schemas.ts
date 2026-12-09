import { z } from 'zod';
import { ACTION_KINDS } from '../agent/types.js';

const short = (n: number) => z.string().trim().min(1).max(n);

export const ActionSchema = z
  .object({
    action: z.enum(ACTION_KINDS),
    target: z.string().trim().max(80).optional(),
    text: z.string().trim().max(400).optional(),
    item: z.string().trim().max(60).optional(),
    thought: z.string().trim().max(300).optional(),
    reason: z.string().trim().max(300).optional(),
  })
  .superRefine((a, ctx) => {
    const need = (k: 'target' | 'text' | 'item') => {
      if (!a[k]) ctx.addIssue({ code: 'custom', message: `${a.action} requires ${k}`, path: [k] });
    };
    switch (a.action) {
      case 'move_to':
      case 'use_object':
      case 'start_conversation':
        need('target');
        break;
      case 'say':
      case 'think':
        need('text');
        break;
      case 'give_item':
        need('target');
        need('item');
        break;
    }
  });
export type ActionOut = z.infer<typeof ActionSchema>;

export const ConversationSchema = z.object({
  lines: z.array(z.object({ speaker: short(40), text: short(400) })).min(2).max(8),
  topic: z.string().trim().max(120).default(''),
  summary: short(400),
  participants: z
    .array(
      z.object({
        id: short(40),
        memory: short(400),
        importance: z.number().min(1).max(10),
        affinityDelta: z.number().min(-15).max(15),
        trustDelta: z.number().min(-15).max(15).default(0),
        note: z.string().trim().max(200).default(''),
        mood: z.number().min(-1).max(1).default(0),
      }),
    )
    .min(2)
    .max(3),
  /** facts passed on during the conversation, optionally retold with a twist */
  shared: z
    .array(z.object({ from: short(40), factId: z.number().int(), retold: z.string().trim().max(300).optional() }))
    .max(4)
    .default([]),
  /** secrets voluntarily revealed: owner id + listener ids */
  revealed: z.array(z.object({ owner: short(40), to: z.array(short(40)).min(1).max(2) })).max(2).default([]),
});
export type ConversationOut = z.infer<typeof ConversationSchema>;

export const ReflectionSchema = z.object({
  insights: z
    .array(z.object({ text: short(300), importance: z.number().min(1).max(10).default(6), sources: z.array(z.number().int()).max(8).default([]) }))
    .min(1)
    .max(3),
});
export type ReflectionOut = z.infer<typeof ReflectionSchema>;

export const PlanSchema = z.object({
  intention: z.string().trim().max(300).default(''),
  steps: z
    .array(z.object({ hour: z.number().int().min(0).max(23), activity: short(120), place: short(40) }))
    .min(3)
    .max(16),
});
export type PlanOut = z.infer<typeof PlanSchema>;

export const DiarySchema = z.object({ text: short(1200) });
export type DiaryOut = z.infer<typeof DiarySchema>;

export const NewspaperSchema = z.object({
  headline: short(160),
  tagline: z.string().trim().max(160).default(''),
  stories: z
    .array(z.object({ title: short(120), body: short(700), tag: z.string().trim().max(30).default('news') }))
    .min(3)
    .max(5),
  weatherNote: z.string().trim().max(160).default(''),
});
export type NewspaperOut = z.infer<typeof NewspaperSchema>;

export const SummarySchema = z.object({ summary: short(500) });
export type SummaryOut = z.infer<typeof SummarySchema>;

export const NewcomerSchema = z.object({
  name: short(30),
  age: z.number().int().min(8).max(95),
  pronouns: short(20),
  personality: short(400),
  traits: z.array(short(30)).min(3).max(6),
  backstory: short(500),
  jobTitle: short(60),
  jobLocation: z.enum(['cafe', 'library', 'market', 'workshop', 'park', 'none']),
  shortGoals: z.array(short(120)).min(1).max(3),
  longGoals: z.array(short(120)).min(1).max(2),
  quirks: z.array(short(120)).min(2).max(3),
  speechStyle: short(300),
  catchphrases: z.array(short(80)).min(2).max(3),
  secret: short(300),
  arrivalLine: short(200),
  look: z.object({
    skin: z.string(),
    hair: z.string(),
    hairStyle: z.enum(['short', 'long', 'bun', 'spiky', 'cap', 'curly', 'bald', 'braid', 'wisp']),
    outfit: z.string(),
    outfit2: z.string(),
    accessory: z.enum(['glasses', 'apron', 'scarf', 'goggles', 'hat', 'shawl', 'bag', 'beard', 'bow', 'cane']).optional(),
  }),
});
export type NewcomerOut = z.infer<typeof NewcomerSchema>;
