import axios from 'axios';

const CATALOG_URL = process.env.CATALOG_URL ?? 'http://shoptimal-catalog:4002';
const WEB_URL = process.env.WEB_URL ?? 'https://shoptimal.holy-water.app';

interface IncomingMessage {
  channel: 'whatsapp' | 'instagram' | 'telegram';
  from: string;
  text: string;
}

/**
 * AI sales agent.
 *
 * TODO(phase-2):
 *   1. Use Claude with tool-use to extract intent + filters from `text`
 *   2. Call catalog-service /search/products
 *   3. Pick top hit; build link ${WEB_URL}/<company-slug>/products/<id>
 *   4. POST /send to ai-service itself to send reply
 *
 * Current behaviour: logs and best-effort fires a search call.
 */
export async function handleIncoming(msg: IncomingMessage): Promise<void> {
  console.log('[agent] incoming', msg);
  try {
    await axios.post(`${CATALOG_URL}/search/products`, {
      companyId: 'demo',
      query: msg.text,
    }, { timeout: 5000 });
  } catch (err) {
    console.error('[agent] search failed', (err as Error).message);
  }
  const reply = `Спасибо! Ищем для вас: «${msg.text}». ${WEB_URL}`;
  console.log('[agent] would reply', reply);
}
