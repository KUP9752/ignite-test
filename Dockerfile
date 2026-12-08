## all bun services built in this image

FROM oven/bun:1.4.5
WORKDIR /app

COPY . .
RUN bun install --frozen-lockfile \
 && bun run --filter @ignite/web build

ENV NODE_ENV=production
