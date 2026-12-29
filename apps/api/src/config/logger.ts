import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "*.pan",
      "*.aadhaar",
      "*.password",
      "*.otp",
      "*.rawPayload",
      "*.accountNumber",
      "*.email",
      "*.phone",
    ],
    censor: "[REDACTED]",
  },
});
