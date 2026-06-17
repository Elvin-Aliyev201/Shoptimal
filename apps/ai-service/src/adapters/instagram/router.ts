import { Router } from 'express';
import { handleIncoming } from '../../agent/runner.js';

export const instagramRouter = Router();

instagramRouter.get('/', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  if (mode === 'subscribe' && token === process.env.INSTAGRAM_VERIFY_TOKEN) {
    return res.status(200).send(req.query['hub.challenge']);
  }
  res.sendStatus(403);
});

instagramRouter.post('/', async (req, res) => {
  res.sendStatus(200);
  for (const entry of req.body?.entry ?? []) {
    for (const ev of entry.messaging ?? []) {
      if (ev.message?.text) await handleIncoming({ channel: 'instagram', from: ev.sender.id, text: ev.message.text });
    }
  }
});
