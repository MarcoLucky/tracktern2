export type FieldErrors = Record<string, string>;

export type AccountRole = "INTERN" | "INSTRUCTOR";
export type AccountStatus = "PENDING_VERIFICATION" | "ACTIVE" | "SUSPENDED" | "DISABLED";
export type AttendanceStatus = "OPEN" | "COMPLETE" | "FLAGGED";
export type ReportStatus = "DRAFT" | "SUBMITTED" | "APPROVED" | "NEEDS_REVISION";
export type WeeklyReportStatus = "GENERATED" | "SUBMITTED" | "APPROVED" | "NEEDS_REVISION";
export type CorrectionStatus = "PENDING" | "APPROVED" | "REJECTED";
export type RequirementStatus = "OPEN" | "CLOSED" | "ARCHIVED";
export type SubmissionStatus = "SUBMITTED" | "ACCEPTED" | "NEEDS_REVISION";
export type EvaluationStatus = "DRAFT" | "PUBLISHED";

export interface AccountProfileBaseDto {
  id: string;
  firstName: string;
  lastName: string;
  role: AccountRole;
  email: string;
  emailVerifiedAt: string | null;
  pendingEmail: string | null;
  contactNumber: string | null;
  profileImage: import("./files").FileMetadataDto | null;
}

export type AccountProfileDto =
  | (AccountProfileBaseDto & {
    role: "INTERN";
    internCode: string;
    companyName: string | null;
    companyLocation: string | null;
    course: string | null;
  })
  | (AccountProfileBaseDto & {
    role: "INSTRUCTOR";
  });

export interface IdentityDto {
  id: string;
  firstName: string;
  lastName: string;
  role: AccountRole;
  internCode?: string;
}

export interface InternRegistrationResponse {
  role: "INTERN";
}

export interface InstructorRegistrationResponse {
  role: "INSTRUCTOR";
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export type { FileMetadataDto } from "./files";

export type ApiSuccess<T> = {
  success: true;
  data: T;
  requestId: string;
  meta?: { pagination?: PaginationMeta };
};
export type ApiFailure = {
  success: false;
  error: { code: string; message: string; fields?: FieldErrors };
  requestId: string;
};
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
