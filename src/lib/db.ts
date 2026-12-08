import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";

export type D1QueryBinding = Pick<D1Database, "prepare" | "batch">;

export function createDatabase(binding: D1QueryBinding) {
  // Drizzle's D1 adapter uses only prepare and batch, which D1 sessions provide.
  return drizzle(binding as D1Database, { schema });
}

export type AppDatabase = ReturnType<typeof createDatabase>;