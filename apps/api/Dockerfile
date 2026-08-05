FROM node:22-alpine AS base
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json

RUN npm install

COPY . .
RUN npm run build --workspace @aetherintel/shared && npm run build --workspace @aetherintel/api

WORKDIR /app/apps/api
EXPOSE 4000
CMD ["node", "dist/index.js"]
