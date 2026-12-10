// web-push 4.x is plain ESM without bundled types: the small part we use
declare module 'web-push' {
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
  export function sendNotification(sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string, opts?: { TTL?: number; urgency?: string; vapidDetails?: { subject: string; publicKey: string; privateKey: string } }): Promise<{ statusCode: number }>;
  export function setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
}
