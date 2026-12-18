export type FieldErrors = Record<string, string>;

export type AccountRole = "INTERN" | "INSTRUCTOR";
export type AccountStatus = "PENDING_VERIFICATION" | "ACTIVE" | "SUSPENDED" | "DISABLED";
export type AttendanceStatus = "OPEN" | "COMPLETE" | "FLAGGED";
export type AttendanceAction = "TIME_IN" | "TIME_OUT";
export const MAX_ATTENDANCE_LOCATION_ACCURACY_METERS = 100;
export interface AttendanceLocationCapture {
  latitude: number;
  longitude: number;
  accuracyM: number;
  capturedAt: string;
}
export type PermittedAttendanceAction = AttendanceAction | "REQUEST_TIMEOUT_REVIEW" | "NONE";
export type AttendanceCorrectionStatus = CorrectionStatus | "NONE";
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
      courseLocked: boolean;
      savedLocations: Array<{ id: string; companyName: string; mapAddress: string | null; latitude: number; longitude: number }>;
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

export interface AttendanceRecordDto {
  id: string;
  attendanceDate: string;
  timeInAt: string;
  timeOutAt: string | null;
  renderedMinutes: number | null;
  renderedHours: string | null;
  renderedDuration: string | null;
  timezone: string;
  status: AttendanceStatus;
  correctionStatus: AttendanceCorrectionStatus;
  correctionRequest: {
    id: string;
    status: CorrectionStatus;
    requestedTimeInAt: string;
    requestedTimeOutAt: string;
    reason: string;
    createdAt: string;
  } | null;
  classroom: { id: string; name: string };
}

export interface InstructorAttendanceRecordDto extends Omit<AttendanceRecordDto, "correctionStatus" | "classroom"> {
  intern: { id: string; firstName: string; lastName: string; internCode: string; profileImageId: string | null };
}

export interface InstructorAttendanceSummaryDto {
  totalInterns: number;
  todayTimeIn: number;
  todayTimeOut: number;
  onDutyNow: number;
}

export interface InternAttendanceDto {
  internFirstName: string;
  serverTime: string;
  timezone: string;
  localDate: string;
  isWeekday: boolean;
  permittedAction: PermittedAttendanceAction;
  actionBlockedReason: "WEEKEND_ATTENDANCE_DISABLED" | "LOCATION_SETUP_REQUIRED" | null;
  activeMembership: {
    id: string;
    classroomId: string;
    classroomName: string;
    weekendAttendanceEnabled: boolean;
    locationRequired: boolean;
    registeredSlotCount: number;
    activePinCount: number;
  } | null;
  currentAttendance: AttendanceRecordDto | null;
  lastRecord: { attendanceDate: string; timeOutAt: string; timezone: string } | null;
  todayRenderedMinutes: number;
  todayRenderedHours: string;
  todayRenderedDuration: string;
  currentMonthRenderedDuration: string;
  currentWeekCompletedDates: string[];
  selectedMonth: string;
  selectedMonthRenderedMinutes: number;
  selectedMonthRenderedHours: string;
  activeSessionDuration: string | null;
  renderedMinutes: number;
  renderedHours: string;
  records: AttendanceRecordDto[];
}

export type { FileMetadataDto } from "./files";

export type ApiSuccess<T> = {
  success: true;
  data: T;
  requestId: string;
  meta?: { pagination?: PaginationMeta; summary?: InstructorAttendanceSummaryDto; selectedDate?: string | null };
};
export type ApiFailure = {
  success: false;
  error: { code: string; message: string; fields?: FieldErrors };
  requestId: string;
};
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
