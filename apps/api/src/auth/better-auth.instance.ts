import { betterAuth } from 'better-auth';
import { bearer, jwt, magicLink } from 'better-auth/plugins';
import { pool } from '../database/pool';
import { sendMail } from '../utils/mailer';

const authBasePath = '/api/v1/auth';
const webOrigin = process.env.WEB_ORIGIN ?? `http://localhost:${process.env.WEB_PORT ?? 3000}`;

// The real address this process is reachable at — used only for the
// self-fetch JwtAuthGuard makes against jwksUrl below, a direct
// server-to-server call with no reason to go through apps/web's proxy.
const internalApiUrl = process.env.API_BASE_URL ?? `http://localhost:${process.env.API_PORT ?? 4000}`;

// Better Auth's own understanding of its *public* address — what it uses to
// build the OAuth redirect_uri sent to GitHub/Google and to stamp cookies.
// Deliberately apps/web's origin, not apps/api's: apps/web's next.config.ts
// proxies /api/v1/auth/* through to this API server-side, so from the
// browser's (and GitHub's/Google's) point of view, that's where these
// routes actually live. Routing the public-facing address through apps/web
// instead of apps/api directly keeps every cookie Better Auth sets
// first-party to one domain, instead of a cross-site cookie apps/api would
// otherwise need the browser to keep across the OAuth provider round trip —
// unreliable in practice, see .dev/errors-frontend-auth-integration.md #11.
// The GitHub/Google OAuth Apps' registered callback URLs must point here
// accordingly (apps/web's domain), not at apps/api's own onrender.com
// address.
const authBaseUrl = webOrigin;

// Now that every browser-facing request round-trips through apps/web's own
// origin (see authBaseUrl above), Better Auth's cookies are same-site by
// construction and SameSite=Lax would already survive the OAuth redirect
// back (Lax explicitly allows top-level cross-site GET navigations, which
// is exactly what that redirect is). This SameSite=None override predates
// the proxy and is no longer load-bearing, but it's also not harmful — None
// is a strict superset of when a cookie gets sent — so it's left in place
// rather than touched mid-incident; safe to fold back to Better Auth's
// plain defaults in a later, non-urgent pass.
const isCrossSiteDeployment = authBaseUrl.startsWith('https://');

// The jwt() plugin below exposes key rotation-aware public keys here —
// JwtAuthGuard verifies bearer tokens against this, not a shared secret.
export const jwksUrl = `${internalApiUrl}${authBasePath}/jwks`;

/**
 * Owns the users/sessions/accounts/verifications tables in infra/postgres/init.sql.
 * generateId is disabled so Postgres assigns every id via gen_random_uuid(),
 * matching the UUID foreign keys the rest of the schema already expects
 * (Better Auth's own default id generator produces plain strings, not UUIDs).
 */
export const auth = betterAuth({
  database: pool,
  baseURL: authBaseUrl,
  basePath: authBasePath,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: [webOrigin],
  // Better Auth's own built-in /error page (what OAuth failures redirect to
  // when a call site doesn't pass its own errorCallbackURL) does a *relative*
  // redirect to "/" — fine when Better Auth is mounted at an app's root, but
  // here it's mounted under apps/api at /api/v1/auth while the actual UI
  // lives on apps/web, a different origin. Left unset, that relative "/"
  // resolves against the API's own origin, which has no route for it and
  // 404s instead of showing the user anything. Pointing it at the web app
  // itself fixes every error path this way (state mismatch, denied consent,
  // expired session, ...), not just the one that surfaced this.
  onAPIError: {
    errorURL: `${webOrigin}/login`,
  },
  advanced: {
    database: {
      generateId: false,
    },
    ...(isCrossSiteDeployment && {
      defaultCookieAttributes: {
        sameSite: 'none' as const,
        secure: true,
      },
    }),
  },
  user: {
    modelName: 'users',
    fields: {
      emailVerified: 'email_verified',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  session: {
    modelName: 'sessions',
    fields: {
      userId: 'user_id',
      expiresAt: 'expires_at',
      ipAddress: 'ip_address',
      userAgent: 'user_agent',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  account: {
    modelName: 'accounts',
    fields: {
      userId: 'user_id',
      accountId: 'account_id',
      providerId: 'provider_id',
      accessToken: 'access_token',
      refreshToken: 'refresh_token',
      idToken: 'id_token',
      accessTokenExpiresAt: 'access_token_expires_at',
      refreshTokenExpiresAt: 'refresh_token_expires_at',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
    // Without this, signing in via GitHub/Google for an email that already
    // has a password account throws "account not linked" instead of merging
    // — Better Auth's default guard against a shadow-account takeover (an
    // attacker pre-registering someone else's email, unverified, then
    // inheriting their later OAuth session once linked). trustedProviders
    // satisfies the *provider*-verified-email half of that check; the
    // *local* half (requireLocalEmailVerified, on by default) is left in
    // place deliberately — see the "known gap" note in authentication.md.
    accountLinking: {
      enabled: true,
      trustedProviders: ['google', 'github'],
    },
  },
  verification: {
    modelName: 'verifications',
    fields: {
      expiresAt: 'expires_at',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  // No jwks: { fields: {...} } here — verified empirically that the jwt()
  // plugin manages its own table independently of the core model
  // field-mapping mechanism above; a top-level `jwks` config is type-valid
  // but silently ignored at runtime. Its table keeps Better Auth's actual
  // default camelCase columns instead (see infra/postgres/init.sql).
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // Forces the two flows the frontend actually offers: password signup
    // now requires clicking a verification link before sign-in succeeds
    // (mirrors magic link's own proof-of-email-ownership, just deferred
    // instead of implicit) — resolves the account_not_linked gap noted in
    // authentication.md, since every password account now reaches
    // email_verified: true through a real flow instead of never.
    requireEmailVerification: true,
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      await sendMail({
        to: user.email,
        subject: 'Verify your Aether email',
        html: `<p>Click below to verify your email and finish signing up.</p><p><a href="${url}">${url}</a></p>`,
      });
    },
    // requireEmailVerification above already implies sending on sign-up,
    // but spelled out explicitly rather than relying on that fallback.
    sendOnSignUp: true,
    // Without this, a verified user still has to separately log in after
    // clicking the link — this signs them straight in instead, matching
    // magic link's own one-click-and-you're-in shape.
    autoSignInAfterVerification: true,
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_SECRET!,
    },
    github: {
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_SECRET!,
    },
  },
  plugins: [
    // Issues signed, stateless JWTs + a JWKS endpoint — matches openapi.yaml's
    // securitySchemes.bearerAuth.bearerFormat: JWT. JwtAuthGuard verifies
    // against this plugin's JWKS endpoint (see guards/jwt-auth.guard.ts).
    jwt(),
    // Also accepts `Authorization: Bearer <session-token>` directly against
    // Better Auth's own session store, for its own /api/v1/auth/* routes.
    bearer(),
    // Passwordless alternative to emailAndPassword above — reuses the same
    // `verifications` table (already mapped/renamed above) to store the
    // one-time token, no schema changes needed. `url` here is already
    // absolute (baseURL + basePath + /magic-link/verify?token=...); the
    // frontend's own callbackURL query param controls where the browser
    // lands *after* that verification redirect completes.
    magicLink({
      sendMagicLink: async ({ email, url }) => {
        await sendMail({
          to: email,
          subject: 'Your Aether sign-in link',
          html: `<p>Click below to sign in. This link expires in 5 minutes.</p><p><a href="${url}">${url}</a></p>`,
        });
      },
    }),
  ],
});
