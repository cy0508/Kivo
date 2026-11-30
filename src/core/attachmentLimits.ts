export const MAX_ATTACHMENTS = 8;
export const MAX_ATTACHMENT_TOTAL_MB = 128;
export const MAX_ATTACHMENT_TOTAL_BYTES = MAX_ATTACHMENT_TOTAL_MB * 1024 * 1024;

export type UploadCandidate = {
  id: string;
  name: string;
  size: number;
};

export function validateUploadBatch<T extends UploadCandidate>(
  current: readonly UploadCandidate[],
  selected: readonly T[],
): { accepted: T[]; issues: string[] } {
  const known = new Set(current.map((file) => file.id));
  const accepted: T[] = [];
  const issues: string[] = [];
  let count = current.length;
  let totalBytes = current.reduce((sum, file) => sum + file.size, 0);

  for (const file of selected) {
    if (known.has(file.id)) continue;
    known.add(file.id);

    if (file.size <= 0) {
      issues.push(`${file.name} 为空`);
    } else if (count >= MAX_ATTACHMENTS) {
      issues.push(`${file.name} 超过最多 ${MAX_ATTACHMENTS} 个文件的限制`);
    } else if (totalBytes + file.size > MAX_ATTACHMENT_TOTAL_BYTES) {
      issues.push(`${file.name} 会使附件总大小超过 ${MAX_ATTACHMENT_TOTAL_MB} MB`);
    } else {
      accepted.push(file);
      count += 1;
      totalBytes += file.size;
    }
  }

  return { accepted, issues };
}
