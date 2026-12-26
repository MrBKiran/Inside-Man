# The whole game in one image: the server also serves the built web client.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/engine/package.json packages/engine/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY packages packages
COPY apps apps
RUN npm run build

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/engine/package.json packages/engine/
COPY apps/server/package.json apps/server/
RUN npm ci --omit=dev --workspace @inside-man/server --workspace @inside-man/engine --workspace @inside-man/contracts \
  && npm cache clean --force
COPY --from=build /app/packages/contracts/dist packages/contracts/dist
COPY --from=build /app/packages/engine/dist packages/engine/dist
COPY --from=build /app/apps/server/dist apps/server/dist
COPY apps/server/migrations apps/server/migrations
COPY --from=build /app/apps/web/dist apps/web/dist

ENV HOST=0.0.0.0 PORT=3000 WEB_DIR=/app/apps/web/dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
# Migrations run first. `exec` lets the server receive the stop signal and shut down cleanly.
CMD ["sh", "-c", "node apps/server/dist/migrate.js && exec node apps/server/dist/main.js"]
