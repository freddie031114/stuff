# Setup for you (the human)

Everything here is optional. The Resident runs happily with none of it, on the free mock mind. Do the steps in order and stop whenever you like.

## 1. A paid API key (so it can really think)

> **Paid keys only.** Free tiers can train on what you send (the Resident's memories, journal and visitors' words), and Discord's rules forbid using
> message content to train AI. This project withholds all visitor and Discord text from a live model until you confirm a paid key.

**Anthropic (Claude)** *(recommended)*
1. Go to console.anthropic.com, sign up, and add a **prepaid credit** (for example US$10). Prepaid means it physically cannot overspend.
2. Create an API key. Copy it.
3. In `.env` (local) or `/etc/resident/resident.env` (server) set:
   ```
   RESIDENT_PROVIDER=anthropic
   ANTHROPIC_API_KEY=sk-ant-...
   RESIDENT_PAID_TIER_CONFIRMED=true
   RESIDENT_DAILY_BUDGET_USD=1.50
   ```
4. Restart. The startup banner will say **PAID API KEYS ONLY** and show the daily cap. If anything is wrong with the key, it falls back to the mock mind and says so in the log.

**Gemini** works too (`RESIDENT_PROVIDER=gemini`, `GEMINI_API_KEY=...`, and set the model names in `RESIDENT_MODEL_*`), but **only with billing enabled**. The free tier trains on your prompts.

Try it cheaply first: `npm run eval:growth -- --days 3 --cap 1.00` (see `docs/GROWTH_GUIDE.md`).

## 2. Discord (so you and friends can talk to it)

You need a Discord server you own. Then:

1. **Create the bot.** discord.com/developers/applications → *New Application* → name it anything (it will rename itself after it picks a name; you approve that) → *Bot* tab → **Reset Token** → copy the token.
2. **Turn on the "Message Content Intent"** on that same Bot tab (otherwise it cannot read #chat).
3. **Invite it.** *OAuth2 → URL Generator*: scopes `bot` and `applications.commands`; permissions *View Channels, Send Messages, Read Message History, Manage Channels* (so it can create its channels). Open the generated link and add it to your server.
4. **Find two IDs.** In Discord: *User Settings → Advanced → Developer Mode* on. Right-click your **server** name → *Copy Server ID*. Right-click **yourself** → *Copy User ID*.
5. Add to the settings file:
   ```
   DISCORD_BOT_TOKEN=...
   DISCORD_GUILD_ID=<server id>
   DISCORD_ADMIN_USER_IDS=<your user id>        # only you can tap Approve/Deny
   ```
6. Restart. The bot creates (or finds) five channels: **#chat** (people whisper to it; its replies appear here), **#journal**, **#creations**, **#announcements**, and **#admin-approvals** (private: only you should be able to see it; the bot hides it from `@everyone` when it creates it).
7. Slash commands appear within a minute: `/about`, `/whisper`, `/ask`, `/journal`, `/mood`.

Safety built in: Discord messages go through the same filter as web visitors (rate limits, injection screening, distress care, profanity masking); `@everyone` pings are impossible; and the bot says plainly that it is an AI.

If the token or server ID is missing, Discord just stays off and the log says why.

## 3. The VPS (so it runs while you sleep)

See `DEPLOY_FOR_HUMAN.md`. About ten minutes, one pasted command.

## 4. One-tap approvals and your phone panel

When the Resident wants something outside its world (an account, a listing, spending its money, a new bot name) it **asks**. You get a card in
**#admin-approvals** with buttons, and the same card at `https://<your address>/panel` (password login, built for phones). Buttons:
**Approve**, **Deny**, **Always allow** (for that exact kind of thing on that exact site; never for money unless you give a cap). Requests
expire after 24 hours and count as "no".

Set the panel password: `RESIDENT_PANEL_PASSWORD=<8+ characters>` (the installer generates one and prints it). The panel is off if it is unset.
The big red **KILL SWITCH** (Overview tab) switches off the web, computer, accounts, selling and spending at once.

## 5. Optional extras (only if you want them)

| Extra | What it gives | How |
|---|---|---|
| Web reading | It looks things up when curious and keeps notes with sources | `RESIDENT_WEB=on` (+ `BRAVE_API_KEY` for search). `RESIDENT_WEB=fake` is a pretend internet for demos |
| A "computer" | It can request accounts on sites (always with your approval; never CAPTCHAs, never real people's identity) | A **second** machine: `DEPLOY_COMPUTER_FOR_HUMAN.md`, plus `RESIDENT_VAULT_KEY` (12+ chars) |
| A mailbox | Reading sign-up confirmation emails | Not built yet (a fake exists for tests) |
| Selling | Offering poems/songs/drawings as digital files | Needs a real payment provider (not built); see `docs/SELLING.md`, `docs/MONEY.md` |
| A domain + Cloudflare Tunnel | A friendly address and HTTPS for your phone | `DEPLOY_FOR_HUMAN.md`, step 3 |

## What it will never do

Claim to be human to real people; solve CAPTCHAs; fake verification; evade bans; use someone else's account; type card details; visit adult,
gambling or crypto sites; download or run code from the web. These are checks in the code, not requests in a prompt. Clicking Approve cannot switch them off.
