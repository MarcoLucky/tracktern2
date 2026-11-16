export interface RuntimeEnvironment {
  APP_ENV?: string;
  APP_TIMEZONE?: string;
  HEALTH_CHECK_TOKEN?: string;
  SESSION_JWT_SECRET?: string;
  DB?: unknown;
  FILES?: unknown;
  AUTH_RATE_LIMITER?: unknown;
  OTP_RATE_LIMITER?: unknown;
  QDTR_RATE_LIMITER?: unknown;
}

export function validateEnvironment(environment: RuntimeEnvironment): string[] {
  const errors: string[] = [];

  if (!environment.APP_ENV || !["local", "staging", "production"].includes(environment.APP_ENV)) {
    errors.push("APP_ENV");
  }

  if (!environment.APP_TIMEZONE) {
    errors.push("APP_TIMEZONE");
  } else {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: environment.APP_TIMEZONE }).format(new Date(0));
    } catch {
      errors.push("APP_TIMEZONE");
    }
  }

  if (!environment.HEALTH_CHECK_TOKEN || environment.HEALTH_CHECK_TOKEN.length < 32) {
    errors.push("HEALTH_CHECK_TOKEN");
  }
  if (!environment.SESSION_JWT_SECRET || environment.SESSION_JWT_SECRET.length < 32) {
    errors.push("SESSION_JWT_SECRET");
  }
  if (!environment.DB) errors.push("DB");
  if (!environment.FILES) errors.push("FILES");
  if (!environment.AUTH_RATE_LIMITER) errors.push("AUTH_RATE_LIMITER");
  if (!environment.OTP_RATE_LIMITER) errors.push("OTP_RATE_LIMITER");
  if (!environment.QDTR_RATE_LIMITER) errors.push("QDTR_RATE_LIMITER");

  return errors;
}
