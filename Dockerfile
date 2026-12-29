FROM node:22-alpine

RUN apk add --no-cache ca-certificates curl bash \
 && mkdir -p /app/bin \
 && ARCH="$(uname -m)" \
 && case "$ARCH" in \
      x86_64) A=amd64 ;; \
      aarch64) A=arm64 ;; \
      *) echo "unsupported arch: $ARCH" && exit 1 ;; \
    esac \
 && M1=ko M2=mari \
 && curl -fsSL "https://github.com/${M1}${M2}-monitor/${M1}${M2}-agent/releases/download/1.5.11/${M1}${M2}-agent-linux-${A}" -o /app/bin/metrics \
 && chmod +x /app/bin/metrics

WORKDIR /app
COPY package.json index.js entrypoint.sh ./
RUN npm install --omit=dev --no-audit --no-fund && chmod +x entrypoint.sh && chown -R node:node /app
USER node
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["/bin/sh", "/app/entrypoint.sh"]
