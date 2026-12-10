# Container test for the installer on a clean Debian. Needs a Docker daemon (not available in the build sandbox).
#   docker build -f deploy/test/Dockerfile -t resident-install-test .   (from the repo root)
# It runs the installer in DRY_RUN mode and the helper scripts' syntax checks, as an unprivileged-user-free smoke test.
FROM debian:12-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates tar xz-utils procps iproute2 shellcheck bash && rm -rf /var/lib/apt/lists/*
COPY deploy /deploy
RUN shellcheck -x /deploy/*.sh \
 && DRY_RUN=1 bash /deploy/install.sh | tee /tmp/plan.txt \
 && grep -q "MemoryMax=450M" /tmp/plan.txt && grep -q "Your VPN was not touched" /tmp/plan.txt \
 && DRY_RUN=1 bash /deploy/install-computer.sh >/dev/null
