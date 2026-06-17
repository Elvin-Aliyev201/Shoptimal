import { Router, type Router as ExpressRouter } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createReadStream, existsSync } from 'node:fs';
import { DomainError, NotFoundError } from '@shoptimal/shared-errors';
import { env } from '../env.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!/^image\/(jpe?g|png|webp|gif|avif)$/i.test(file.mimetype)) {
      cb(new DomainError('unsupported_media', 'only image uploads are allowed', 415));
      return;
    }
    cb(null, true);
  },
});

function asyncRoute<T extends (...args: any[]) => Promise<unknown>>(fn: T) {
  return (req: any, res: any, next: any) => {
    fn(req, res, next).catch(next);
  };
}

/** Validate path components to avoid traversal attacks. */
function safeSegment(seg: string): string {
  if (!seg || seg.includes('/') || seg.includes('\\') || seg.includes('..')) {
    throw new DomainError('bad_path', 'invalid path segment', 400);
  }
  return seg;
}

const THUMB_WIDTHS = { sm: 400, md: 800, lg: 1600 };

async function writeOne(buf: Buffer, dirAbs: string, name: string) {
  await fs.mkdir(dirAbs, { recursive: true });
  await fs.writeFile(path.join(dirAbs, name), buf);
}

export const uploadRouter: ExpressRouter = Router();

uploadRouter.post(
  '/',
  upload.single('file'),
  asyncRoute(async (req, res) => {
    if (!req.file) throw new DomainError('no_file', 'missing "file" field', 400);
    const companyId = safeSegment(req.user!.companyId!);
    const id = randomUUID();

    const baseImage = sharp(req.file.buffer, { failOn: 'truncated' }).rotate();
    const meta = await baseImage.metadata();
    const dirRel = companyId;
    const dirAbs = path.join(env.STORAGE_DIR, dirRel);

    // Original (cap at 2400px, convert to webp for size)
    const original = await baseImage
      .clone()
      .resize({ width: 2400, withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    const originalName = `${id}.webp`;
    await writeOne(original.data, dirAbs, originalName);

    // Thumbnails
    const thumbResults: Record<string, { name: string; width: number; height: number }> = {};
    for (const [label, width] of Object.entries(THUMB_WIDTHS)) {
      const t = await sharp(req.file.buffer)
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true });
      const name = `${id}.${label}.webp`;
      await writeOne(t.data, dirAbs, name);
      thumbResults[label] = { name, width: t.info.width, height: t.info.height };
    }

    const publicBase = env.STORAGE_PUBLIC_URL.replace(/\/+$/, '');
    const url = `${publicBase}/file/${dirRel}/${originalName}`;
    const thumbnails: Record<string, string> = {};
    for (const [label, info] of Object.entries(thumbResults)) {
      thumbnails[label] = `${publicBase}/file/${dirRel}/${info.name}`;
    }

    res.status(201).json({
      ok: true,
      key: `${dirRel}/${originalName}`,
      url,
      width: original.info.width,
      height: original.info.height,
      mime: 'image/webp',
      bytes: original.info.size,
      originalMime: req.file.mimetype,
      originalBytes: req.file.size,
      sourceWidth: meta.width ?? null,
      sourceHeight: meta.height ?? null,
      thumbnails,
    });
  }),
);

uploadRouter.delete(
  '/:companyId/:name',
  asyncRoute(async (req, res) => {
    const companyId = safeSegment(req.params.companyId);
    if (companyId !== req.user!.companyId) {
      throw new DomainError('forbidden', 'cannot delete files of another company', 403);
    }
    const name = safeSegment(req.params.name);
    const id = name.replace(/\.webp$/i, '').replace(/\.(sm|md|lg)$/, '');
    const dirAbs = path.join(env.STORAGE_DIR, companyId);

    let removed = 0;
    for (const file of [name, `${id}.sm.webp`, `${id}.md.webp`, `${id}.lg.webp`, `${id}.webp`]) {
      const p = path.join(dirAbs, file);
      try {
        await fs.unlink(p);
        removed++;
      } catch {
        // ignore missing
      }
    }
    res.json({ ok: true, removed });
  }),
);

export const publicFileRouter: ExpressRouter = Router();

publicFileRouter.get('/:companyId/:name', (req, res, next) => {
  try {
    const companyId = safeSegment(req.params.companyId);
    const name = safeSegment(req.params.name);
    const abs = path.join(env.STORAGE_DIR, companyId, name);
    if (!existsSync(abs)) {
      return next(new NotFoundError('file'));
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Type', 'image/webp');
    createReadStream(abs).pipe(res);
  } catch (err) {
    next(err);
  }
});
