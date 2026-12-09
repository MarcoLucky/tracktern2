export type ClassroomAttendanceProgress = {
  renderedMinutes: number;
  targetMinutes: number;
  remainingMinutes: number;
  progressPercent: number;
};

export function calculateClassroomAttendanceProgress(
  renderedMinutes: number,
  targetMinutes: number,
): ClassroomAttendanceProgress {
  const remainingMinutes = Math.max(0, targetMinutes - renderedMinutes);
  return {
    renderedMinutes,
    targetMinutes,
    remainingMinutes,
    progressPercent: targetMinutes > 0
      ? Math.min(100, Math.max(0, Math.round((renderedMinutes / targetMinutes) * 100)))
      : 0,
  };
}
