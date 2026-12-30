# Both stages need OpenSSL, because Prisma downloads the migration engine that matches its version.
FROM node:22-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

FROM base AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY backend/package.json backend/prisma.config.ts backend/
COPY backend/prisma backend/prisma
COPY frontend/package.json frontend/
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev --ignore-scripts

FROM base
WORKDIR /app/backend
COPY --from=build /app/node_modules /app/node_modules
COPY --from=build /app/backend/package.json /app/backend/prisma.config.ts ./
COPY --from=build /app/backend/prisma prisma
COPY --from=build /app/backend/dist dist
COPY --from=build /app/frontend/dist /app/frontend/dist
ENV NODE_ENV=production PORT=4000 STATIC_DIR=/app/frontend/dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --start-period=30s CMD node -e "fetch('http://localhost:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# Applies new migrations first. "exec" lets the server receive the signal to shut down.
CMD ["sh", "-c", "/app/node_modules/.bin/prisma migrate deploy && exec node dist/server.js"]
