export interface KindStyle {
  label: string;
  color: string;
  icon: string;
  group: 'talk' | 'mind' | 'social' | 'town';
}
export const KINDS: Record<string, KindStyle> = {
  say: { label: 'Speech', color: '#7fb6e8', icon: '💬', group: 'talk' },
  conversation: { label: 'Chat', color: '#7fb6e8', icon: '🗨️', group: 'talk' },
  gossip: { label: 'Gossip', color: '#c39bf0', icon: '🤫', group: 'talk' },
  secret: { label: 'Secret', color: '#e8826a', icon: '🗝️', group: 'talk' },
  relationship: { label: 'Bond', color: '#f28cb1', icon: '💞', group: 'social' },
  mood: { label: 'Mood', color: '#f2cf6e', icon: '🙂', group: 'mind' },
  reflection: { label: 'Reflection', color: '#6fd1c1', icon: '💭', group: 'mind' },
  think: { label: 'Thought', color: '#6fd1c1', icon: '💭', group: 'mind' },
  plan: { label: 'Plan', color: '#b9b0c9', icon: '📝', group: 'mind' },
  goal: { label: 'Goal', color: '#f2a65a', icon: '🎯', group: 'mind' },
  action: { label: 'Action', color: '#cfc8b8', icon: '🔹', group: 'town' },
  move: { label: 'Move', color: '#a39bb4', icon: '👣', group: 'town' },
  economy: { label: 'Coins', color: '#8fd19e', icon: '🪙', group: 'town' },
  world: { label: 'World', color: '#f2a65a', icon: '🌦️', group: 'town' },
  visitor: { label: 'Visitor', color: '#ffe38a', icon: '✨', group: 'town' },
  craft: { label: 'Craft', color: '#d9a46b', icon: '🔧', group: 'town' },
  arrival: { label: 'Arrival', color: '#ffe38a', icon: '🚪', group: 'town' },
  calendar: { label: 'Event', color: '#f2a65a', icon: '📅', group: 'town' },
  story: { label: 'Story', color: '#c39bf0', icon: '📰', group: 'town' },
  system: { label: 'System', color: '#8a8299', icon: '⚙️', group: 'town' },
};
export const kindStyle = (k: string): KindStyle => KINDS[k] ?? { label: k, color: '#b9b0c9', icon: '•', group: 'town' };
