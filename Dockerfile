# Tout platfòm nan nan yon sèl imaj: Node, Nginx, Icecast, Liquidsoap ak FFmpeg.
FROM node:22-bookworm-slim AS node
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM ubuntu:24.04
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ca-certificates tini tzdata ffmpeg nginx libnginx-mod-rtmp icecast2 liquidsoap coturn fonts-dejavu-core media-types \
  && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=node /app/node_modules ./node_modules
COPY package.json ./
COPY server ./server
COPY web ./web
RUN mkdir -p /data /hls && chown 1000:1000 /data /hls
ENV NODE_ENV=production NODE_NO_WARNINGS=1 DATA_DIR=/data RUN_DIR=/data/run HLS_DIR=/hls PORT=8080
# UID 1000 se itilizatè senp ki deja nan imaj Ubuntu a.
USER 1000
VOLUME /data
EXPOSE 8080 1935 8100-8119 9000-9019/udp
HEALTHCHECK --interval=20s --timeout=5s --start-period=30s CMD ["node", "-e", "fetch('http://127.0.0.1:8080/api/me').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["tini", "-g", "--"]
CMD ["node", "server/index.js"]
