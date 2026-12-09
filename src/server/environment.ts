export interface RuntimeEnvironment {
  APP_ENV?: string;
  APP_TIMEZONE?: string;
  HEALTH_CHECK_TOKEN?: string;
  AUTH_SECRET?: string;
  SESSION_JWT_SECRET?: string;
  JWT_ISSUER?: string;
  JWT_AUDIENCE?: string;
  GOOGLE_DRIVE_ENABLED?: string;
  GOOGLE_DRIVE_CLIENT_ID?: string;
  GOOGLE_DRIVE_CLIENT_SECRET?: string;
  GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY?: string;
  GOOGLE_DRIVE_REDIRECT_URI?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_CALLBACK_URL?: string;
  OTP_HMAC_SECRET?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  DB?: unknown;
  FILES?: unknown;
  AUTH_RATE_LIMITER?: unknown;
  OTP_RATE_LIMITER?: unknown;
  QDTR_RATE_LIMITER?: unknown;
  FILES_RATE_LIMITER?: unknown;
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
  const authSecret = environment.AUTH_SECRET ?? environment.SESSION_JWT_SECRET;
  if (!authSecret || authSecret.length < 32) {
    errors.push("AUTH_SECRET");
  }
  if (environment.JWT_ISSUER !== undefined && !environment.JWT_ISSUER.trim()) errors.push("JWT_ISSUER");
  if (environment.JWT_AUDIENCE !== undefined && !environment.JWT_AUDIENCE.trim()) errors.push("JWT_AUDIENCE");
  const googleConfiguration = [
    ["GOOGLE_CLIENT_ID", environment.GOOGLE_CLIENT_ID],
    ["GOOGLE_CLIENT_SECRET", environment.GOOGLE_CLIENT_SECRET],
    ["GOOGLE_CALLBACK_URL", environment.GOOGLE_CALLBACK_URL],
  ] as const;
  if (googleConfiguration.some(([, value]) => value) && googleConfiguration.some(([, value]) => !value)) {
    for (const [name, value] of googleConfiguration) {
      if (!value) errors.push(name);
    }
  }
  if (environment.GOOGLE_CALLBACK_URL) {
    try {
      const callback = new URL(environment.GOOGLE_CALLBACK_URL);
      const localHttp = environment.APP_ENV === "local"
        && callback.protocol === "http:"
        && ["localhost", "127.0.0.1", "[::1]"].includes(callback.hostname);
      if (
        (!localHttp && callback.protocol !== "https:")
        || callback.pathname !== "/api/v1/auth/google/callback"
        || callback.search
        || callback.hash
        || callback.username
        || callback.password
      ) errors.push("GOOGLE_CALLBACK_URL");
    } catch {
      errors.push("GOOGLE_CALLBACK_URL");
    }
  }
  if (environment.GOOGLE_DRIVE_ENABLED === "true") {
    if (!environment.GOOGLE_DRIVE_CLIENT_ID || environment.GOOGLE_DRIVE_CLIENT_ID === environment.GOOGLE_CLIENT_ID) errors.push("GOOGLE_DRIVE_CLIENT_ID");
    if (!environment.GOOGLE_DRIVE_CLIENT_SECRET) errors.push("GOOGLE_DRIVE_CLIENT_SECRET");
    if (!/^[A-Za-z0-9_-]{43}$/.test(environment.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY ?? "")) errors.push("GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY");
    try {
      const callback = new URL(environment.GOOGLE_DRIVE_REDIRECT_URI ?? "");
      const local = environment.APP_ENV === "local" && callback.hostname === "localhost" && callback.protocol === "http:";
      if ((!local && callback.protocol !== "https:") || callback.pathname !== "/api/v1/intern/drive/callback" || callback.search || callback.hash || callback.username || callback.password) errors.push("GOOGLE_DRIVE_REDIRECT_URI");
    } catch { errors.push("GOOGLE_DRIVE_REDIRECT_URI"); }
  }
  if (!environment.OTP_HMAC_SECRET || environment.OTP_HMAC_SECRET.length < 32) {
    errors.push("OTP_HMAC_SECRET");
  }
  if (!environment.RESEND_API_KEY) errors.push("RESEND_API_KEY");
  if (!environment.RESEND_FROM_EMAIL) errors.push("RESEND_FROM_EMAIL");

  if (!environment.DB) errors.push("DB");
  if (!environment.FILES) errors.push("FILES");
  if (!environment.AUTH_RATE_LIMITER) errors.push("AUTH_RATE_LIMITER");
  if (!environment.OTP_RATE_LIMITER) errors.push("OTP_RATE_LIMITER");
  if (!environment.QDTR_RATE_LIMITER) errors.push("QDTR_RATE_LIMITER");
  if (!environment.FILES_RATE_LIMITER) errors.push("FILES_RATE_LIMITER");

  return errors;
}
