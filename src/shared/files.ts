export const FILE_PURPOSES = [
  "PROFILE_IMAGE",
  "CLASSROOM_IMAGE",
  "REQUIREMENT_TEMPLATE",
  "REQUIREMENT_SUBMISSION",
  "DAILY_REPORT_ATTACHMENT",
  "ANNOUNCEMENT_ATTACHMENT",
] as const;

export type FilePurpose = (typeof FILE_PURPOSES)[number];
export type FileCategory = FilePurpose | "GENERATED_PDF";

export const FILE_POLICIES: Record<FilePurpose, {
  label: string;
  maxBytes: number;
  maxFiles: number;
  accept: string;
  mimeTypes: readonly string[];
  extensions: readonly string[];
}> = {
  PROFILE_IMAGE: {
    label: "Profile image",
    maxBytes: 5 * 1024 * 1024,
    maxFiles: 1,
    accept: ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp",
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
    extensions: ["jpg", "jpeg", "png", "webp"],
  },
  CLASSROOM_IMAGE: {
    label: "Classroom image",
    maxBytes: 5 * 1024 * 1024,
    maxFiles: 1,
    accept: ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp",
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
    extensions: ["jpg", "jpeg", "png", "webp"],
  },
  REQUIREMENT_TEMPLATE: {
    label: "Requirement template",
    maxBytes: 10 * 1024 * 1024,
    maxFiles: 1,
    accept: ".pdf,application/pdf",
    mimeTypes: ["application/pdf"],
    extensions: ["pdf"],
  },
  REQUIREMENT_SUBMISSION: {
    label: "Requirement submission",
    maxBytes: 20 * 1024 * 1024,
    maxFiles: 5,
    accept: ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp",
    mimeTypes: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    extensions: ["pdf", "jpg", "jpeg", "png", "webp"],
  },
  DAILY_REPORT_ATTACHMENT: {
    label: "Daily report attachment",
    maxBytes: 10 * 1024 * 1024,
    maxFiles: 5,
    accept: ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp",
    mimeTypes: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    extensions: ["pdf", "jpg", "jpeg", "png", "webp"],
  },
  ANNOUNCEMENT_ATTACHMENT: {
    label: "Announcement attachments",
    maxBytes: 10 * 1024 * 1024,
    maxFiles: 5,
    accept: ".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp",
    mimeTypes: ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "image/jpeg", "image/png", "image/webp"],
    extensions: ["pdf", "doc", "docx", "jpg", "jpeg", "png", "webp"],
  },
};

export interface FileMetadataDto {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: FileCategory;
  createdAt: string;
}

export interface FileUploadIntentDto {
  id: string;
  expiresAt: string;
  uploadUrl: string;
}
