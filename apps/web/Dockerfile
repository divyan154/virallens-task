FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm install --no-audit --no-fund
COPY packages/shared ./packages/shared
COPY apps/web ./apps/web
# Next's rewrites() is evaluated at build time and baked into the routes manifest,
# so the api hostname must be set here, not only at container runtime.
ARG API_INTERNAL_URL=http://api:4000
ENV API_INTERNAL_URL=$API_INTERNAL_URL
RUN npm --workspace @virallens/shared run build && npm --workspace @virallens/web run build

FROM node:20-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
# Next standalone output ships a minimal server + its own node_modules.
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
