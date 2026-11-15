export interface RuntimeEnvironment {
  APP_ENV?: string;
  APP_TIMEZONE?: string;
  HEALTH_CHECK_TOKEN?: string;
  DB?: unknown;
  FILES?: unknown;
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
  if (!environment.DB) errors.push("DB");
  if (!environment.FILES) errors.push("FILES");

  return errors;
}
