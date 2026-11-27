# App image. The worker reuses the `deps` stage; see docker-compose.yml.
FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
# Server action IDs are hashed with this key. Without a fixed one every build
# gets a random key, so each deploy breaks saving on pages left open.
ARG NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
ENV NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=$NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
# Only checked at import time during the build; nothing connects.
RUN DATABASE_URL=postgres://build@localhost/build npm run build

FROM node:22-slim AS app
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
RUN useradd -m safokids && mkdir -p /srv/uploads && chown safokids /srv/uploads
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# The image optimizer keeps its cache here.
RUN mkdir -p .next/cache && chown safokids .next/cache
USER safokids
EXPOSE 3000
CMD ["node", "server.js"]

# Migrations, imports and background jobs need the sources and dev tools.
FROM deps AS worker
# Fonts for the report pictures the Telegram bot draws.
RUN apt-get update && apt-get install -y --no-install-recommends fontconfig fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
COPY . .
CMD ["npx", "tsx", "scripts/worker.ts"]
