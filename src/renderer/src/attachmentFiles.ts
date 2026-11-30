export type ClipboardFileSource = {
  files?: ArrayLike<File> | null;
  items?: ArrayLike<{ kind: string; getAsFile: () => File | null }> | null;
};

export function filesFromClipboard(data: ClipboardFileSource): File[] {
  const files = [
    ...Array.from(data.files ?? []),
    ...Array.from(data.items ?? [])
      .filter((item) => item.kind === "file")
      .map((item) => item.getAsFile())
      .filter((file): file is File => Boolean(file)),
  ];
  return [...new Set(files)];
}
