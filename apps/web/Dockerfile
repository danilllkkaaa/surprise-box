FROM node:20-alpine AS builder
WORKDIR /workspace
ARG VITE_API_URL=/api/v1
ENV VITE_API_URL=$VITE_API_URL

COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json packages/shared/
COPY apps/web/package.json apps/web/tsconfig.json apps/web/vite.config.ts apps/web/index.html apps/web/tailwind.config.js apps/web/postcss.config.js apps/web/
COPY packages/shared/src packages/shared/src
COPY apps/web/src apps/web/src

RUN npm ci --workspaces --include-workspace-root
RUN npm --workspace @box/shared run build
RUN npm --workspace @box/web run build

FROM nginx:1.27-alpine AS runner
COPY --from=builder /workspace/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx-spa.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
