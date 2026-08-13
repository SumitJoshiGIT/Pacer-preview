# Stage 1: Build and prune monorepo workspace
FROM node:22-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.20.0 --activate

# Copy root configurations and relevant workspace package manifests
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/worker/package.json ./apps/worker/

# Install dependencies required for the build phase
RUN pnpm install --frozen-lockfile

# Copy only the source code required by worker and its shared internal packages
COPY packages/shared ./packages/shared
COPY apps/worker ./apps/worker

# Compile shared libraries and the worker service
RUN pnpm --filter @aetherintel/shared build
RUN pnpm --filter @aetherintel/worker build

# Isolate worker + prod dependencies + compiled dist into /prod/worker
RUN pnpm --filter=@aetherintel/worker deploy --prod /prod/worker

# Stage 2: Minimal production runtime environment
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

# Copy pre-compiled, pruned application bundle from builder stage
COPY --from=builder /prod/worker ./

CMD ["node", "dist/index.js"]
