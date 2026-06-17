import { Router } from 'express';
import { handleIncoming } from '../../agent/runner.js';

export const whatsappRouter = Router();

whatsappRouter.get('/', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  res.sendStatus(403);
});

whatsappRouter.post('/', async (req, res) => {
  res.sendStatus(200);
  // TODO(phase-2): proper Meta payload parsing
  const text = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0]?.text?.body ?? '';
  const from = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0]?.from ?? '';
  if (text && from) await handleIncoming({ channel: 'whatsapp', from, text });
});
