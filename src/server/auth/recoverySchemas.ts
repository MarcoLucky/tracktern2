import { z } from "zod";
import { isWeakPassword, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/server/auth/registration";

const email = z.string().trim().max(254).email();
const code = z.string().regex(/^\d{8}$/, "Enter the 8-digit code.");
export const emailRequestSchema = z.object({ email }).strict();
export const codeRequestSchema = z.object({ email, code }).strict();
export const verificationCodeSchema = z.object({ code }).strict();
export const passwordResetSchema = z.object({
  email,
  code,
  newPassword: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
  confirmPassword: z.string().min(1),
}).strict().superRefine((input, context) => {
  if (isWeakPassword(input.newPassword)) {
    context.addIssue({ code: "custom", path: ["newPassword"], message: "Choose a less common password." });
  }
  if (input.newPassword !== input.confirmPassword) {
    context.addIssue({ code: "custom", path: ["confirmPassword"], message: "Passwords do not match." });
  }
});
