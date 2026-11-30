export type ImageMimeType = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

export type FigureImage = {
  id: string;
  name: string;
  mediaType: ImageMimeType;
  size: number;
  modified: string;
};

export type FigureFolder = {
  id: string;
  name: string;
  createdAt: string;
  images: FigureImage[];
};

export type FigureImageUpload = {
  name: unknown;
  mediaType: unknown;
  data: unknown;
};

export type FigureImageData = FigureImage & { dataUrl: string };
