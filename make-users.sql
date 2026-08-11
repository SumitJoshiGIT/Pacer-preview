-- Generated from users.json — creates the 7 fake identities as real rows in
-- `users`, plus a matching `accounts` row for each so they can log in with
-- email + password through Better Auth's normal /sign-in/email flow.
--
-- Password for every user below: TestPass123!
--
-- The password hash format/algorithm below is NOT arbitrary — it has to
-- match exactly what Better Auth's own verifyPassword() expects, or login
-- will fail with "invalid password" even though the row exists:
--   scrypt(password.normalize("NFKC"), salt, dkLen=64, { N: 16384, r: 16, p: 1 })
--   stored as `<32-hex-char-salt>:<128-hex-char-key>` in accounts.password
-- (source: @better-auth/utils/password, apps/api/src/auth/better-auth.instance.ts).
-- Postgres's pgcrypto has no scrypt mode with these params, so this could
-- not be generated in pure SQL — it was computed once with Node's
-- crypto.scryptSync using these exact settings and pasted in below.
--
-- Two of the seven (sophia.nguyen@, ethan.kim@) have email_verified = false
-- in users.json, preserved as-is here. Better Auth is configured with
-- requireEmailVerification: true, so those two will have a working
-- password on paper but /sign-in/email will still reject them with a
-- 403 EMAIL_NOT_VERIFIED until email_verified is flipped to true — that's
-- the JSON's own data, not a mistake in this file. Flip it by hand first
-- (`UPDATE users SET email_verified = true WHERE email = '...'`) if you
-- want those two to log in too.
--
-- Safe to re-run: both inserts are ON CONFLICT ... DO NOTHING, so running
-- this twice does not duplicate rows or errors out on existing users.

INSERT INTO users (name, email, handle, email_verified, image, created_at, updated_at)
VALUES
  ('Ava Thompson',    'ava.thompson@example.com',   'ava-thompson',    true,  NULL, '2026-01-12T09:15:00Z', '2026-01-12T09:15:00Z'),
  ('Liam Carter',      'liam.carter@example.com',    'liam-carter',     true,  NULL, '2026-02-03T14:22:00Z', '2026-02-03T14:22:00Z'),
  ('Sophia Nguyen',    'sophia.nguyen@example.com',  'sophia-nguyen',   false, NULL, '2026-02-19T11:47:00Z', '2026-02-19T11:47:00Z'),
  ('Noah Patel',       'noah.patel@example.com',     'noah-patel',      true,  NULL, '2026-03-05T08:30:00Z', '2026-03-05T08:30:00Z'),
  ('Isabella Rossi',   'isabella.rossi@example.com', 'isabella-rossi',  true,  NULL, '2026-04-21T16:05:00Z', '2026-04-21T16:05:00Z'),
  ('Ethan Kim',        'ethan.kim@example.com',      'ethan-kim',       false, NULL, '2026-05-30T13:40:00Z', '2026-05-30T13:40:00Z'),
  ('Mia Alvarez',      'mia.alvarez@example.com',    'mia-alvarez',     true,  NULL, '2026-06-14T10:12:00Z', '2026-06-14T10:12:00Z')
ON CONFLICT (email) DO NOTHING;

-- account_id = the user's own id for the 'credential' provider — matches
-- Better Auth's own convention (mirrors how it creates this row itself on
-- a real /sign-up/email call), and satisfies the accounts_by_provider
-- UNIQUE (provider_id, account_id) index since each user's id is unique.
INSERT INTO accounts (user_id, account_id, provider_id, password)
SELECT id, id::text, 'credential', 'b1b0e7ea85a51967f146e4d1047e6d93:12c889733155279bcd8a7e434c86b76f2ec48ad8fe5aaff54807afed1c973390948b248a5427bd576ae03592eba72b59a71cbe5297b97f115c42072abee7a645'
FROM users WHERE email = 'ava.thompson@example.com'
ON CONFLICT (provider_id, account_id) DO NOTHING;

INSERT INTO accounts (user_id, account_id, provider_id, password)
SELECT id, id::text, 'credential', '1b3c1cd76f14930d59f0acbfee6b4898:b2b49be10fe528c85b1604ee7e941126cdf01ae963aa2003497f1c855d1da1064476276226dc921028d7a92da823990e929ae4deeccab4623c69de479a32cd8f'
FROM users WHERE email = 'liam.carter@example.com'
ON CONFLICT (provider_id, account_id) DO NOTHING;

INSERT INTO accounts (user_id, account_id, provider_id, password)
SELECT id, id::text, 'credential', 'b8524e12c43afc3ff6079c727ea583a5:e318eab3cc1955d39c1988c9a228419e4f8353587e0606548676f6108b5b3732308deb1d4bfc2d7f0ce7b4c7c35cd303624677be0b4295ba00f542aa16f9c885'
FROM users WHERE email = 'sophia.nguyen@example.com'
ON CONFLICT (provider_id, account_id) DO NOTHING;

INSERT INTO accounts (user_id, account_id, provider_id, password)
SELECT id, id::text, 'credential', '0f29400ec9cc27896a10322f77b5d9cb:bac0feaa89416e041fe59ba2194badb4279bf8564ab8a4ac707acb86b2621af0f64ab840b7e7d8ff0d53918bc55c35a375418a9666e92df159dbd9ea8341b087'
FROM users WHERE email = 'noah.patel@example.com'
ON CONFLICT (provider_id, account_id) DO NOTHING;

INSERT INTO accounts (user_id, account_id, provider_id, password)
SELECT id, id::text, 'credential', '06c6e1ecc54153b8b3531069a122de49:415e62607ef71a89fb8c4aeac1dd803e2a636b7cb27f79a333ec5e5446c5a47be34b0a72a977dcd461a8289b1e5389594701cb526bcb72533c53da3d8695a169'
FROM users WHERE email = 'isabella.rossi@example.com'
ON CONFLICT (provider_id, account_id) DO NOTHING;

INSERT INTO accounts (user_id, account_id, provider_id, password)
SELECT id, id::text, 'credential', 'a3e74955491f3d17f494675734f1d78e:7c4ab2da95362eda5e5e36fb5215e6f8273b96d06c051a9ef17b261cd4bdaf7f599833a58fc2ad3f14949164f260108d51ff9521850bc9191b97faab8ace9bb3'
FROM users WHERE email = 'ethan.kim@example.com'
ON CONFLICT (provider_id, account_id) DO NOTHING;

INSERT INTO accounts (user_id, account_id, provider_id, password)
SELECT id, id::text, 'credential', '05e4babfa5694196cfec0fa76d7adfbc:05f01011871cf3508fcdc80fcd052908f97cfc90e5c52080e9c71cb2df333edd07210e8ff960914e9cc2bc1c4804a567a7031f846729aef0d75ee06f590805c9'
FROM users WHERE email = 'mia.alvarez@example.com'
ON CONFLICT (provider_id, account_id) DO NOTHING;

-- Sanity check: confirm all 7 users + their credential accounts landed.
SELECT u.email, u.email_verified, (a.id IS NOT NULL) AS has_password
FROM users u
LEFT JOIN accounts a ON a.user_id = u.id AND a.provider_id = 'credential'
WHERE u.email IN (
  'ava.thompson@example.com', 'liam.carter@example.com', 'sophia.nguyen@example.com',
  'noah.patel@example.com', 'isabella.rossi@example.com', 'ethan.kim@example.com',
  'mia.alvarez@example.com'
)
ORDER BY u.created_at;
