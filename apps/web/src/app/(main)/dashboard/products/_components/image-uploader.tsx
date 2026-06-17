"use client";

import { useCallback, useRef, useState } from "react";

import { Image as ImageIcon, Star, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { extractErrorMessage } from "@/lib/api/client";
import { storage, type UploadResult } from "@/lib/api/storage";

export interface UploadedImage {
  url: string;
  key: string;
  width?: number;
  height?: number;
  altText?: string;
  isPrimary?: boolean;
}

interface Props {
  value: UploadedImage[];
  onChange: (next: UploadedImage[]) => void;
  /** Max number of images. Default 12. */
  max?: number;
}

export function ImageUploader({ value, onChange, max = 12 }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const upload = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      const room = max - value.length;
      if (list.length > room) {
        toast.warning(`Only first ${room} files will be uploaded (max ${max}).`);
      }
      const slice = list.slice(0, room);
      setUploading(true);
      const next: UploadedImage[] = [...value];
      for (const file of slice) {
        try {
          const r: UploadResult = await storage.upload(file);
          next.push({
            url: r.url,
            key: r.key,
            width: r.width,
            height: r.height,
            isPrimary: next.length === 0,
          });
        } catch (err) {
          toast.error(extractErrorMessage(err, `Upload failed: ${file.name}`));
        }
      }
      onChange(next);
      setUploading(false);
    },
    [value, max, onChange],
  );

  const setPrimary = (idx: number) => {
    onChange(value.map((img, i) => ({ ...img, isPrimary: i === idx })));
  };

  const removeAt = (idx: number) => {
    const wasPrimary = value[idx]?.isPrimary;
    const next = value.filter((_, i) => i !== idx);
    if (wasPrimary && next.length > 0) next[0].isPrimary = true;
    onChange(next);
  };

  return (
    <div
      className={`rounded-md border-2 border-dashed p-4 transition-colors ${
        dragOver ? "border-primary bg-primary/5" : "border-border"
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        upload(e.dataTransfer.files);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) upload(e.target.files);
          e.target.value = "";
        }}
      />

      {value.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center text-sm text-muted-foreground">
          <ImageIcon className="size-8" />
          <div>Drag &amp; drop images here, or click to choose</div>
          <Button type="button" variant="secondary" onClick={() => inputRef.current?.click()} disabled={uploading}>
            <Upload className="size-4" /> {uploading ? "Uploading…" : "Choose images"}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {value.map((img, idx) => (
              <div
                key={img.key}
                className="group relative aspect-square overflow-hidden rounded-md border bg-muted"
              >
                <img src={img.url} alt={img.altText ?? ""} className="size-full object-cover" />
                {img.isPrimary && (
                  <div className="absolute left-1 top-1 rounded-md bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">
                    Primary
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 flex justify-between gap-1 bg-gradient-to-t from-black/60 p-1.5 opacity-0 transition-opacity group-hover:opacity-100">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-7 px-2"
                    onClick={() => setPrimary(idx)}
                    title="Set as primary"
                  >
                    <Star className="size-3" />
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-7 px-2"
                    onClick={() => removeAt(idx)}
                    title="Remove"
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
          {value.length < max && (
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
            >
              <Upload className="size-4" /> {uploading ? "Uploading…" : "Add more"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
