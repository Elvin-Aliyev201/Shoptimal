import { storageApi } from "./client";

export interface UploadResult {
  ok: true;
  key: string;
  url: string;
  width: number;
  height: number;
  mime: string;
  bytes: number;
  thumbnails: Record<"sm" | "md" | "lg", string>;
}

export const storage = {
  upload: async (file: File): Promise<UploadResult> => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await storageApi.post<UploadResult>("/uploads", fd, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data;
  },

  del: (companyId: string, key: string) =>
    storageApi.delete<void>(`/uploads/${companyId}/${key.split("/").pop()}`).then((r) => r.data),
};
