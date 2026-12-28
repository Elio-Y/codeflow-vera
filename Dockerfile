FROM node:22-alpine

RUN apk add --no-cache ca-certificates curl tar \
 && mkdir -p /app/bin \
 && ARCH="$(uname -m)" \
 && case "$ARCH" in \
      x86_64) A=amd64 ;; \
      aarch64) A=arm64 ;; \
      *) echo "unsupported arch: $ARCH" && exit 1 ;; \
    esac \
 && curl -fsSL "https://github.com/SagerNet/sing-box/releases/download/v1.14.9/sing-box-1.14.9-linux-${A}.tar.gz" -o /tmp/sb.tgz \
 && tar -xzf /tmp/sb.tgz -C /tmp \
 && mv "/tmp/sing-box-1.14.9-linux-${A}/sing-box" /app/bin/sing-box \
 && curl -fsSL "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${A}" -o /app/bin/cloudflared \
 && curl -fsSL "https://github.com/komari-monitor/komari-agent/releases/download/1.5.11/komari-agent-linux-${A}" -o /app/bin/komari-agent \
 && chmod +x /app/bin/sing-box /app/bin/cloudflared /app/bin/komari-agent \
 && rm -rf /tmp/sb.tgz "/tmp/sing-box-1.14.9-linux-${A}"

WORKDIR /app
COPY package.json index.js entrypoint.sh ./
RUN chmod +x entrypoint.sh && chown -R node:node /app
USER node
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["/bin/sh", "/app/entrypoint.sh"]
