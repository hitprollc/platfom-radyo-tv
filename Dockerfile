# Tout platfòm nan nan yon sèl imaj: Node, Nginx, Icecast, Liquidsoap ak FFmpeg.
FROM node:22-bookworm-slim AS node
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# Motè soutit la: whisper.cpp, konpile pou menm sistèm ki nan imaj final la.
FROM ubuntu:24.04 AS whisper
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates curl cmake make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /w
RUN curl -fsSL --retry 5 https://github.com/ggml-org/whisper.cpp/archive/refs/tags/v1.9.6.tar.gz -o w.tgz && echo "7ab15dc88022d2425ad94dcffd8abbf1b6d7018089b4e48d6b40780738e0b445  w.tgz" | sha256sum -c && tar xzf w.tgz --strip-components=1 && rm w.tgz
# GGML_NATIVE=OFF: imaj la dwe mache sou nenpòt pwosesè, pa sèlman sa ki konpile l la.
RUN cmake -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF >/dev/null && cmake --build build -j"$(nproc)" --target whisper-cli

FROM ubuntu:24.04
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ca-certificates tini tzdata ffmpeg nginx libnginx-mod-rtmp icecast2 liquidsoap coturn libgomp1 fonts-dejavu-core media-types \
  && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=node /app/node_modules ./node_modules
COPY --from=whisper /w/build/bin/whisper-cli /usr/local/bin/whisper-cli
COPY --from=whisper /w/models/for-tests-silero-v6.2.0-ggml.bin /usr/local/share/whisper/silero.bin
COPY package.json ./
COPY server ./server
COPY web ./web
COPY app/www ./app/www
RUN mkdir -p /data /hls && chown 1000:1000 /data /hls
ENV NODE_ENV=production NODE_NO_WARNINGS=1 DATA_DIR=/data RUN_DIR=/data/run HLS_DIR=/hls PORT=8080
# UID 1000 se itilizatè senp ki deja nan imaj Ubuntu a.
USER 1000
VOLUME /data
EXPOSE 8080 1935 8100-8119 9000-9019/udp
HEALTHCHECK --interval=20s --timeout=5s --start-period=30s CMD ["node", "-e", "fetch('http://127.0.0.1:8080/api/me').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["tini", "-g", "--"]
CMD ["node", "server/index.js"]
