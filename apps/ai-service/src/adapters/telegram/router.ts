import { Router } from 'express';
import { handleIncoming } from '../../agent/runner.js';

export const telegramRouter = Router();

telegramRouter.post('/:botToken', async (req, res) => {
  res.sendStatus(200);
  if (req.params.botToken !== process.env.TELEGRAM_BOT_TOKEN) return;
  const msg = req.body?.message;
  if (msg?.text) await handleIncoming({ channel: 'telegram', from: String(msg.chat.id), text: msg.text });
});
