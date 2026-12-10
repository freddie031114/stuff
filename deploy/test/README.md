Container smoke test for the installer (`Dockerfile` here). It was written but **not run** in the overnight build because the
build sandbox has no Docker daemon. The same checks run in `server/test/deploy.test.ts` (shellcheck, dry-run plan, port picking,
"never touches the VPN/firewall/SSH", backup + rotation) and pass there.
