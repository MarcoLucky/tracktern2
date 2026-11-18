import { eq } from "drizzle-orm";
import { internProfiles, users } from "@/db/schema";
import { createDatabase } from "@/lib/db";
import { RequestError } from "@/server/http";
import type { IdentityDto } from "@/shared/api";
import { verifyPassword } from "./password";

export async function authenticatePassword(
  databaseBinding: D1Database,
  email: string,
  password: string,
): Promise<IdentityDto> {
  const normalizedEmail = email.trim().toLowerCase();
  const database = createDatabase(databaseBinding);
  const [user] = await database
    .select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      passwordHash: users.passwordHash,
      role: users.role,
      status: users.status,
      internCode: internProfiles.internCode,
    })
    .from(users)
    .leftJoin(internProfiles, eq(internProfiles.userId, users.id))
    .where(eq(users.normalizedEmail, normalizedEmail))
    .limit(1);

  const passwordMatches = await verifyPassword(password, user?.passwordHash ?? null);
  if (
    !user
    || !passwordMatches
    || user.status !== "ACTIVE"
    || (user.role !== "INTERN" && user.role !== "INSTRUCTOR")
  ) {
    throw new RequestError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }

  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    ...(user.role === "INTERN" && user.internCode ? { internCode: user.internCode } : {}),
  };
}
