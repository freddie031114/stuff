# An "ops box" so Claude can run commands for you

A small second server where Claude Code runs. Claude can then connect to it and run commands (including logging in to your Resident server) so you don't
have to paste anything. Keep it **separate from the VPN server**.

## What you do (about 10 minutes, once)

1. **Vultr: deploy a server.** Dashboard → *Deploy +* → *Deploy New Server* → **Cloud Compute (Regular / Shared CPU)** → any location near you →
   **Ubuntu 24.04** → the **cheapest plan with at least 2 GB RAM** → *Additional features:* leave everything off → **Startup Script**: *Add New* →
   name `ops-box`, type *Boot*, paste exactly this (one line after the first):

   ```
   #!/bin/bash
   curl -fsSL https://raw.githubusercontent.com/freddie031114/stuff/claude/new-session-gpxl57/deploy/ops-box.sh | bash
   ```

   Select it → name the server `ops-box` → *Deploy Now*. Wait about 5 minutes (it shows *Running*, then give it two more minutes to finish installing).

2. **Log in to Claude on it (once).** In Vultr, open the `ops-box` server and copy its **IP address** and **root password**. In Termux (or any terminal):

   ```
   ssh root@<IP>
   su - ops
   claude
   ```

   `claude` asks you to log in: pick *Claude account*, open the link it shows on your phone, sign in, paste the code back. Accept the "trust this folder" question
   (press Enter). Then type `/exit`.

3. **Start Remote Control** (still as `ops`):

   ```
   ./start-remote.sh
   ```

   Then tell Claude: **"the ops box is ready"**. You will get an approval prompt in the Claude app to let Claude use that computer: tap approve.

4. **Done.** Claude runs the commands from the ops box from now on.

## Notes

- Remote Control needs a Claude account on a plan that includes it (Pro, Max, Team or Enterprise), not just an API key.
- If the ops box restarts (rare), log in as `ops` and run `./start-remote.sh` again.
- Cost: the server's monthly plan price (shown in Vultr before you deploy). Destroy it any time from the Vultr dashboard.
- The ops box holds no secrets of its own. Do not put your API keys on it; Claude puts those only on the Resident's server.
