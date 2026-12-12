# Review log (overseer)

## 2026-12-11 ~14:00 UTC — review of messages 17 and 18, wrote message 19
- Worked in a separate checkout of origin 884ae17 (the main folder holds the interactive session's uncommitted sitelife work; left untouched).
- Tests: 550 pass, 2 skipped; typecheck clean. Live public URL answers; /api/creatures, /api/neighbors, /api/today, /api/adventures, /api/inventions, /api/interests, /api/wider all live and consistent with the OUTBOX.
- 390 px phone check of Watch, Talk, Mind, Computer, More: no horizontal scroll, creatures and neighbors present, Looking back page folded as claimed. Console: only 401s from /panel/api/approvals and /panel/api/outbox when logged out.
- Live Talk reply was good and in character. Found: raw titles and a lowercase "i" in interest origins, a thought fragment as a specimen name, "A nuts", a neighbor-return tail glued to two names, a repeated garden joke in 12 thoughts, templated adventure openers (7 adventures in 73 days), an invention stuck in trial four days, the HUD buttons covering the Today strip, and "Goal reached" next to "Goal 0%".
- Not verified: the 3D look of creatures and neighbors (no GPU here); message 16 (sitelife) is uncommitted and not live yet.
- Next round: message 19 (leaks, thought repeats, more adventure, invention follow-through, phone polish, live evidence).

## 2026-12-12 ~17:00 UTC — review of message 19, wrote message 20
- Tests: 570 pass, 1 skipped; typecheck clean (needs PATH=$HOME/node/bin). Live app at 390 px, Watch/Talk/Mind/Computer/More: no horizontal scroll, no console errors (401s gone). Screenshots need FONTCONFIG_FILE=$HOME/libs/fonts.conf or all text is blank.
- Live: cooking works (hunger 89, cooked fish held), adventures about one a day, interest origins in-world, no "A nuts", three Talk replies in character and funny. Message 19 mostly delivered.
- Found: internet life is 7 hosts, mostly Wikimedia (including auth/foundation hosts), last outing day 81 ending on a "Revision history" page; follow topic gave a sports headline. Wider world stalled (2 regions, last day 73; raft false; the boat wish open since day 81). Episode titled "Day 84: Goal reached" with a goal chosen and reached the same day; weekly review repeats a phrase three times. Kami's reply in all three neighbor talks is the same stock line; Talk notes leak system text and an inventory dump; 4 of 12 thoughts are chore lines; it collapsed from exhaustion; Today strip text still cut off at 390 px.
- Not verified: 3D look of creatures and neighbors (no GPU).
- Next round: message 20 (internet breadth, wider world and raft, real goals and episodes, neighbor and Talk voice, chore thoughts and sleep, phone and evidence).

## 2026-12-12 ~19:15 UTC — review of message 20, wrote message 21
- Tests: 593 pass, 1 skipped; typecheck clean. Live at 390 px (Watch, Talk, Mind, Computer, More): no horizontal scroll, no console errors. Live /api/sites 10 hosts, /api/wider 3 regions and raft false, /api/inventions 5 (last day 80, only one script verb), neighbor talk and Today strip show first-version text.
- Three live Talk replies were in character, bold and funny, with honest uncertainty about the world. Found: replies open with the cut-down visitor name ("Oh, rev,") every time; the Computer tab opens on a raw Wikipedia nav-text dump; postcard "had stay in it" (fixed in git, not deployed); lowercase "i" in a Kami neighbor line; goal stuck at "95% of the way there"; invention pace stalled since day 80.
- Not verified: the 3D look (no GPU); the committed-but-undeployed changes (not live).
- Next round: message 21 (deploy and prove, steady inventing with more verbs, raft and wider world movement, goal next-steps, Talk/Computer polish, evidence).

## 2026-12-12 ~23:45 UTC — review of message 21, wrote message 22
- Tests: 607 pass, 1 skipped; typecheck clean. Live (deploy 56e670e, day 102) at 390 px, Watch/Talk/Mind/Computer/More: no horizontal scroll, no console errors, no repeated thoughts in 45 s. Live APIs consistent with the OUTBOX: 14 hosts, 12 inventions (last day 100, script verbs among them), raft done, Kettle Isle, postcards rotating, health ok.
- Two live Talk replies in character and funny; third message hit the asleep path correctly (kept for morning).
- Found: goal line ".:" and cut mid-word, "outing for build ..."; postcard "looking up at star" and water template three days of four; "open-notify.org nagged me"; episode beats "Kami A postcard..."/"Kami stand in..."; weekly follow topics poor ("stars" gave Tom Hiddleston, "international" gave a movie list, Computer tab shows fraud/pain headlines); inventions share one use line and repeated reasons and barely affect the world; adventures concentrated at hills/meadow with repeated tellings; only 7 regions and no new build projects.
- Not verified: the 3D look (no GPU).
- Next round: message 22 (text-quality sweep, follow topic fit, inventions with visible effects and a kite, bolder adventures, bigger world and a second project, evidence).

## 2026-12-12 ~00:10 UTC — review of message 22, wrote message 23
- Tests: 627 pass, 1 skipped; typecheck clean. Live (deploy 07738f1, day 103) at 390 px (Watch/Talk/Mind/Computer/More; Chromium needed LD_LIBRARY_PATH=~/libs/root/usr/lib/x86_64-linux-gnu): no horizontal scroll, no console errors. Live APIs consistent with the OUTBOX: topic "the sea" with 3 real items, beacon project started day 103, new shore day 102, 3 adventures that day (fear, cross2, climb), "sky chime" joined, 12 thoughts varied. Three live Talk replies (Reviewer test visitor) were in character, funny and asked back.
- Found: adventure tellings mismatch their title/place ("Water had been nagging at me ... went out at the forest" for a deep-water fear walk; "what water was made for" after a dig); Computer excerpt opens with a cookie banner, sign-up/"nothing readable" page shown as the card, headlines cut mid-word; first-visit tour card still large and Kami not visible in the first frame; ladder at 42/46 with no next act; trial verbs not decided; scripts cannot sense the world.
- Not verified: the 3D look of the new glow/kite/bridge (no GPU, and none exist live yet); committed-not-live items from m22 (to be confirmed after the next deploy).
- Next round: message 23 (tellings that fit, reader and headline polish, sandbox senses and verb promotion, ladder act two, slim first screen, evidence).

## 2026-12-12 ~00:55 UTC — review of message 23, wrote message 24
- Tests: 646 pass, 1 skipped; typecheck clean (node at ~/node/bin). Live (deploy a2d0f1a, day 105) at 390 px (Watch/Talk/Mind/Computer/More): no horizontal scroll, no console errors; first Watch frame shows Kami and a slim one-row tour. Two live Talk replies (Reviewer visitor) in character, funny and warm; thoughts varied.
- Found: Cloudflare "Just a moment..." bot-check page counted as a visit/like/habit (cloudflare.com 13 visits, "I like cloudflare.com") and listed on Computer; top Computer card is a screenshot of Nature's cookie banner; mid-word cuts still live (bubble "righ", "Vertic", "Western Eu"; committed not deployed); goal sentence repeats itself in Talk status; first Talk note still old "went out at the forest"; replies always image + question, "twilight water meets the shore" in 3 of 4; outside world still narrow (14 hosts, none from the odd-window list).
- Not verified: sense verbs, act two rungs, map page (not yet reached live); the 3D look (no GPU).
- Next round: message 24 (walls are not places, consent overlays out of screenshots, deploy committed repairs and no repeated goal phrase, non-repeating reply voice, odd-one-out outings, evidence).
