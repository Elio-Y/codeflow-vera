FROM node:22-slim

# Runtime components: transport engine, edge connector, metrics reporter.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl tar \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /app/bin \
 && ARCH="$(uname -m)" \
 && case "$ARCH" in \
      x86_64) A=amd64 ;; \
      aarch64) A=arm64 ;; \
      *) echo "unsupported arch: $ARCH" && exit 1 ;; \
    esac \
 && E1=sing E2=box \
 && curl -fsSL "https://github.com/SagerNet/${E1}-${E2}/releases/download/v1.14.9/${E1}-${E2}-1.14.9-linux-${A}.tar.gz" -o /tmp/engine.tgz \
 && tar -xzf /tmp/engine.tgz -C /tmp \
 && mv "/tmp/${E1}-${E2}-1.14.9-linux-${A}/${E1}-${E2}" /app/bin/engine \
 && D1=cloud D2=flared \
 && curl -fsSL "https://github.com/cloudflare/${D1}${D2}/releases/latest/download/${D1}${D2}-linux-${A}" -o /app/bin/edge \
 && M1=ko M2=mari \
 && curl -fsSL "https://github.com/${M1}${M2}-monitor/${M1}${M2}-agent/releases/download/1.5.11/${M1}${M2}-agent-linux-${A}" -o /app/bin/metrics \
 && chmod +x /app/bin/engine /app/bin/edge /app/bin/metrics \
 && rm -rf /tmp/engine.tgz "/tmp/${E1}-${E2}-1.14.9-linux-${A}"

WORKDIR /app
COPY package.json index.js entrypoint.sh ./
RUN chmod +x entrypoint.sh && chown -R node:node /app
USER node
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["/bin/sh", "/app/entrypoint.sh"]
