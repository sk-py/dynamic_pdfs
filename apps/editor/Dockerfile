FROM node:24-bookworm-slim AS build
WORKDIR /workspace
COPY package*.json ./
COPY apps/editor/package.json apps/editor/
COPY packages/schema/package.json packages/schema/
RUN npm ci --workspace apps/editor --workspace packages/schema
COPY tsconfig.base.json ./
COPY packages/schema packages/schema
COPY apps/editor apps/editor
RUN npm run build -w apps/editor

FROM nginx:1.28-alpine
COPY --from=build /workspace/apps/editor/dist /usr/share/nginx/html
COPY deploy/web.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 deploy/configure-web.sh /docker-entrypoint.d/40-configure-web.sh
EXPOSE 8080
