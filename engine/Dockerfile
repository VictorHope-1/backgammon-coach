# GNU Backgammon engine service. gnubg runs unmodified; the app talks to it over HTTP.
FROM ubuntu:24.04
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends gnubg \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /engine
COPY server.py .
ENV ENGINE_PORT=8765
EXPOSE 8765
CMD ["/usr/games/gnubg", "-q", "-t", "-p", "/engine/server.py"]
