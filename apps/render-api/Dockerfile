FROM node:24-bookworm-slim AS dependencies
WORKDIR /workspace
COPY package*.json ./
COPY apps/render-api/package.json apps/render-api/
COPY packages/schema/package.json packages/schema/

FROM dependencies AS build
RUN npm ci --workspace apps/render-api --workspace packages/schema
COPY tsconfig.base.json ./
COPY packages/schema packages/schema
COPY apps/render-api apps/render-api
RUN ./node_modules/.bin/esbuild apps/render-api/src/server.ts apps/render-api/scripts/import-templates.ts \
    --bundle --platform=node --target=node24 --format=esm --packages=external \
    --alias:@pdf-templates/schema=./packages/schema/src/index.ts \
    --outbase=apps/render-api --outdir=build --out-extension:.js=.mjs

FROM dependencies AS production-dependencies
RUN npm ci --omit=dev --workspace apps/render-api --workspace packages/schema

FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000
WORKDIR /workspace
COPY --from=production-dependencies /workspace/ ./
WORKDIR /workspace/apps/render-api
COPY --from=build /workspace/build/ ./
COPY apps/render-api/scripts/admin-code.mjs scripts/
COPY apps/render-api/migrations migrations
COPY apps/render-api/templates templates
USER node
EXPOSE 4000
CMD ["node", "src/server.mjs"]
