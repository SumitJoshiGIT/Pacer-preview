import { createTransport } from 'nodemailer';

interface SendMailInput {
  to: string;
  subject: string;
  html: string;
}

// Lazily constructed: MAILER_HOST etc. are only known once .env has been
// loaded by main.ts, which happens before this module is ever imported
// (better-auth.instance.ts, the only importer, is itself imported after
// that load) — but building it at call time rather than module-load time
// keeps this file safe to import in any order regardless.
function buildTransport() {
  if (!process.env.MAILER_HOST) {
    return null;
  }
  return createTransport({
    host: process.env.MAILER_HOST,
    port: Number(process.env.MAILER_PORT ?? 587),
    auth: {
      user: process.env.MAILER_USER,
      pass: process.env.MAILER_PASS,
    },
  });
}

/**
 * Falls back to logging the email to the console — both when MAILER_HOST
 * isn't configured at all, and when an actual send attempt fails (bad
 * credentials, provider outage, etc.) — so magic-link/verification flows
 * stay testable locally even with a dead or unconfigured SMTP account.
 * Never throws: a broken mailer must not turn into a 500 on every sign-in
 * attempt through Better Auth's sendMagicLink hook.
 */
export async function sendMail({ to, subject, html }: SendMailInput): Promise<void> {
  const transport = buildTransport();

  if (!transport) {
    console.warn(`[mailer] MAILER_HOST not set — logging email instead of sending.\nTo: ${to}\nSubject: ${subject}\n${html}`);
    return;
  }

  try {
    await transport.sendMail({
      from: process.env.MAILER_FROM ?? 'Aether <no-reply@aether.dev>',
      to,
      subject,
      html,
    });
  } catch (error) {
    console.error(
      `[mailer] send failed (${error instanceof Error ? error.message : error}) — logging email instead.\nTo: ${to}\nSubject: ${subject}\n${html}`,
    );
  }
}
