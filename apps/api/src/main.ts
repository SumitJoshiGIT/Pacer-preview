// Must run before any other import — better-auth.instance.ts reads
// process.env.POSTGRES_URL etc. at module-load time, so .env has to be
// loaded before that module (or anything importing it) is evaluated.
//
// Explicit path, not the bare `import 'dotenv/config'` magic import: that
// resolves .env relative to process.cwd(), but `pnpm --filter @aetherintel/api
// dev` (what `dev:api` runs) executes with cwd = apps/api, not the repo
// root where the single shared .env actually lives — so the default lookup
// silently finds nothing and every process.env.* read below stays
// undefined. __dirname here is apps/api/src (dev, via ts-node) or
// apps/api/dist (prod build) — both three levels below the repo root.
import { config } from 'dotenv';
import path from 'node:path';
config({ path: path.resolve(__dirname, '../../../.env') });

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { TransformInterceptor } from './utils/transform.interceptor';
import { RequestMethod, ValidationPipe } from '@nestjs/common';
import { toNodeHandler } from 'better-auth/node';
import express from 'express';
import type { Request } from 'express';
import { auth } from './auth/better-auth.instance';

// Augmented onto every request by express.json()'s verify callback below —
// the GitHub webhook handler needs the exact raw bytes GitHub signed, not a
// value re-serialized from the parsed JSON (whitespace/key-order differences
// would break the HMAC comparison).
declare module 'express' {
  interface Request {
    rawBody?: Buffer;
  }
}

async function bootstrap() {
  // bodyParser: false — Better Auth reads the raw request body itself (it
  // builds a Fetch API Request internally), so its handler must run before
  // any body-parser middleware consumes the request stream. express.json()
  // is applied manually below, after the Better Auth mount, for every other
  // route.
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  // Must be registered before the Better Auth mount below. Express runs
  // middleware in registration order, and toNodeHandler's handler fully
  // resolves every /api/v1/auth/* request itself (it never calls next()) —
  // so CORS headers registered after it would never actually reach those
  // routes, even though enableCors() "succeeds" and works fine for routes
  // that come later (Nest's own controllers). Same origin-resolution
  // fallback as authBaseUrl in better-auth.instance.ts. Better Auth's own
  // `trustedOrigins` only governs cookies it sets itself — without this,
  // the browser blocks every credentialed cross-origin request from
  // apps/web before it reaches Nest at all.
  app.enableCors({
    origin: process.env.WEB_ORIGIN ?? `http://localhost:${process.env.WEB_PORT ?? 3000}`,
    credentials: true,
  });

  app.use('/api/v1/auth', toNodeHandler(auth));
  app.use(
    express.json({
      verify: (req: Request, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: true }));

  // github/setup and github/webhook are excluded because both paths are
  // already configured verbatim in the GitHub App's dashboard (Setup URL /
  // Webhook URL) without the /api/v1 prefix — GitHub calls the exact URL
  // configured there, so matching it here avoids going back to reconfigure
  // the App. Every other route keeps the prefix as normal.
  app.setGlobalPrefix('api/v1', {
    exclude: [
      { path: 'github/setup', method: RequestMethod.GET },
      { path: 'github/webhook', method: RequestMethod.POST },
    ],
  });
  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  // API_PORT is what docker-compose.yml maps (4000:4000) and what
  // better-auth.instance.ts's own baseURL fallback assumes — PORT (unset in
  // this project's .env) is only honored first for platforms that inject it.
  await app.listen(process.env.PORT ?? process.env.API_PORT ?? 4000);
}
bootstrap();
