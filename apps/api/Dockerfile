# Multi-stage build for NestJS API
FROM node:20-alpine AS builder
WORKDIR /workspace
RUN apk add --no-cache openssl

COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json packages/shared/
COPY apps/api/package.json apps/api/tsconfig.json apps/api/tsconfig.seed.json apps/api/nest-cli.json apps/api/
COPY packages/shared/src packages/shared/src
COPY apps/api/src apps/api/src
COPY apps/api/prisma apps/api/prisma

RUN npm ci --workspaces --include-workspace-root
RUN npm --workspace @box/shared run build
RUN npm --workspace @box/api run db:generate
RUN npm --workspace @box/api run build
RUN cd apps/api && npx tsc -p tsconfig.seed.json

# ---- runner ----
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache openssl

COPY --from=builder /workspace/node_modules ./node_modules
COPY --from=builder /workspace/package.json ./package.json
COPY --from=builder /workspace/packages ./packages
COPY --from=builder /workspace/apps/api/dist ./apps/api/dist
COPY --from=builder /workspace/apps/api/prisma ./apps/api/prisma
COPY --from=builder /workspace/apps/api/package.json ./apps/api/package.json

EXPOSE 3001
CMD ["sh", "-c", "cd apps/api && npx prisma migrate deploy && node dist/prisma/seed.js && node dist/main.js"]
