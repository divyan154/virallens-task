FROM node:20-bookworm-slim AS build
WORKDIR /app
# Build-time deps so `canvas` (used by pdf-to-img) can compile if no prebuilt is available.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      build-essential python3 pkg-config \
      libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev \
 && rm -rf /var/lib/apt/lists/*
# Copy workspace manifests so npm install resolves @virallens/shared.
COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm install --no-audit --no-fund
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api
RUN npm --workspace @virallens/shared run build && npm --workspace @virallens/api run build
# Prune dev deps in-place so we can copy node_modules straight into the runtime image.
RUN npm prune --omit=dev --workspaces --include-workspace-root

FROM node:20-bookworm-slim
WORKDIR /app
# Runtime deps: tesseract (OCR), poppler (pdf rasterization fallback),
# and the cairo/pango runtime libraries that `canvas` needs to render PDF pages.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      tesseract-ocr poppler-utils ca-certificates \
      libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
# npm workspaces install some deps per-workspace when hoisting isn't possible
# (version conflicts with nested packages); pdfjs-dist lands here, so without
# this COPY the api can't import it at runtime.
COPY --from=build /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY apps/api/src/db/schema.sql ./apps/api/dist/db/schema.sql
EXPOSE 4000
CMD ["sh", "-c", "node apps/api/dist/db/migrate.js && node apps/api/dist/index.js"]
