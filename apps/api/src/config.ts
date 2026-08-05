import { config } from "dotenv";
import { z } from "zod";

config();

const envSchema = z.object({
  API_PORT: z.coerce.number().default(4000),
  REDIS_URL: z.string().url().or(z.string().startsWith("redis://")),
  GITHUB_WEBHOOK_SECRET: z.string().min(1),
  SLACK_SIGNING_SECRET: z.string().min(1)
});

export const env = envSchema.parse(process.env);
