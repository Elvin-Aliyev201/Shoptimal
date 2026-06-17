import { Router } from 'express';

export const sendRouter = Router();

// TODO(phase-2): per-channel implementation (WA Cloud API, IG Graph, TG sendMessage)
sendRouter.post('/', (req, res) => {
  const { channel, to, text } = req.body ?? {};
  if (!channel || !to || !text) return res.status(400).json({ error: 'channel, to, text required' });
  console.log('[send] would send', { channel, to, text });
  res.json({ ok: true, todo: 'phase-2' });
});
