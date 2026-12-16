# Backgammon Coach: the web app, the account server and the gnubg engine in one image.
# gnubg runs unmodified as its own process (engine/server.py inside gnubg's Python);
# the Node server talks to it over HTTP on localhost.

FROM node:24-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:24-slim
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends gnubg \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY engine/server.py engine/server.py
COPY server/server.mjs server/server.mjs
# the game rules, shared with the web app; the server runs them for friend games
COPY web/package.json web/package.json
COPY web/src/game/rules.ts web/src/game/match.ts web/src/game/online.ts web/src/game/
COPY --from=web /web/dist web/dist
ENV PORT=8080 \
    DATA_DIR=/data \
    STATIC_DIR=/app/web/dist \
    ENGINE_URL=http://127.0.0.1:8765 \
    ENGINE_CMD="/usr/games/gnubg -q -t -p /app/engine/server.py" \
    NODE_NO_WARNINGS=1
EXPOSE 8080
CMD ["node", "server/server.mjs"]
