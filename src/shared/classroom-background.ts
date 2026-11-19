const classroomBackgrounds = [
  "/bg/bg_1.webp",
  "/bg/bg_2.webp",
  "/bg/bg_3.webp",
  "/bg/bg_4.webp",
  "/bg/bg_5.webp",
];

export function classroomBackground(id: string): string {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }
  return classroomBackgrounds[hash % classroomBackgrounds.length];
}
