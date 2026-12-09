export const DOCUMENT_FORMAT_TYPES = ["MONTHLY_DTR", "WEEKLY_ACCOMPLISHMENT"] as const;
export type DocumentFormatType = (typeof DOCUMENT_FORMAT_TYPES)[number];

export const DOCUMENT_FORMAT_LABELS: Record<DocumentFormatType, string> = {
  MONTHLY_DTR: "Monthly DTR",
  WEEKLY_ACCOMPLISHMENT: "Weekly Accomplishment Report",
};

export const DOCUMENT_FORMAT_FIELDS: Record<DocumentFormatType, Array<{ field: string; label: string }>> = {
  MONTHLY_DTR: [
    { field: "intern.fullName", label: "Intern name" },
    { field: "intern.internCode", label: "Intern ID" },
    { field: "intern.companyName", label: "Company" },
    { field: "instructor.fullName", label: "Instructor name" },
    { field: "classroom.name", label: "Class" },
    { field: "month.label", label: "Month and year" },
    { field: "month.year", label: "Year" },
    { field: "month.number", label: "Month number" },
    { field: "totals.hours", label: "Total hours" },
    { field: "totals.minutes", label: "Total minutes" },
    { field: "signature.internLabel", label: "Intern signature line" },
    { field: "signature.instructorLabel", label: "Instructor signature line" },
  ],
  WEEKLY_ACCOMPLISHMENT: [
    { field: "intern.fullName", label: "Intern name" },
    { field: "intern.internCode", label: "Intern ID" },
    { field: "intern.companyName", label: "Company" },
    { field: "instructor.fullName", label: "Instructor name" },
    { field: "classroom.name", label: "Class" },
    { field: "week.start", label: "Week start" },
    { field: "week.end", label: "Week end" },
    { field: "week.label", label: "Week period" },
    { field: "totals.hours", label: "Total hours" },
    { field: "totals.minutes", label: "Total minutes" },
    { field: "signature.internLabel", label: "Intern signature line" },
    { field: "signature.instructorLabel", label: "Instructor signature line" },
  ],
};

export const DOCUMENT_REPEAT_FIELDS: Record<string, Array<{ field: string; label: string }>> = {
  "monthly.attendance": [
    { field: "attendance.date", label: "Date" },
    { field: "attendance.timeIn", label: "Time in" },
    { field: "attendance.timeOut", label: "Time out" },
    { field: "attendance.hours", label: "Hours" },
    { field: "attendance.status", label: "Status" },
  ],
  "weekly.days": [
    { field: "day.date", label: "Date" },
    { field: "day.title", label: "Daily title" },
    { field: "day.activities", label: "Activities" },
    { field: "day.hours", label: "Hours" },
    { field: "day.attachmentNames", label: "Attachments" },
  ],
};
