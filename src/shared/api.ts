export type FieldErrors = Record<string, string>;

export type ApiSuccess<T> = { success: true; data: T; requestId: string };
export type ApiFailure = {
  success: false;
  error: { code: string; message: string; fields?: FieldErrors };
  requestId: string;
};
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
