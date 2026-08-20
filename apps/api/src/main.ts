// Must run before any other import — better-auth.instance.ts reads
// process.env.POSTGRES_URL etc. at module-load time, so apps/api/.env has to
// be loaded before that module (or anything importing it) is evaluated.
// dotenv's default lookup (relative to process.cwd()) is enough here since
// both `pnpm --filter @aetherintel/api dev` and the Dockerfile's `node
// dist/main.js` run with cwd = apps/api, right where .env lives.
import { config } from 'dotenv';
config();

import { NestFactory, Reflector } from '@nestjs/core';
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
  // the App. slack/oauth/callback and slack/events are excluded for the
  // same reason, matching what's configured in the Slack App's dashboard
  // (OAuth Redirect URL / Event Subscriptions Request URL). Every other
  // route keeps the prefix as normal.
  app.setGlobalPrefix('api/v1', {
    exclude: [
      { path: 'github/setup', method: RequestMethod.GET },
      { path: 'github/webhook', method: RequestMethod.POST },
      { path: 'slack/oauth/callback', method: RequestMethod.GET },
      { path: 'slack/events', method: RequestMethod.POST },
    ],
  });
  app.useGlobalInterceptors(new TransformInterceptor(app.get(Reflector)));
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
