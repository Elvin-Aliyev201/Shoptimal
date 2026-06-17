import { Resend } from 'resend';
import { createLogger } from '@shoptimal/shared-logger';

const log = createLogger('auth-service:mailer');

export interface Mailer {
  sendOtp(params: { to: string; code: string; purpose: 'register' | 'login' }): Promise<void>;
}

class ResendMailer implements Mailer {
  private client: Resend;
  constructor(
    apiKey: string,
    private from: string,
  ) {
    this.client = new Resend(apiKey);
  }

  async sendOtp({ to, code, purpose }: { to: string; code: string; purpose: 'register' | 'login' }) {
    const subject =
      purpose === 'register' ? 'Shoptimal — confirm your email' : 'Shoptimal — login code';
    const html = `
      <div style="font-family: system-ui, sans-serif; line-height: 1.5;">
        <h2>Shoptimal</h2>
        <p>Your one-time code:</p>
        <p style="font-size: 32px; font-weight: 700; letter-spacing: 6px;">${code}</p>
        <p>It expires in 10 minutes. If you did not request this, ignore this email.</p>
      </div>
    `;
    const result = await this.client.emails.send({
      from: this.from,
      to,
      subject,
      html,
    });
    if (result.error) {
      log.error({ err: result.error }, 'resend send failed');
      throw new Error(`resend: ${result.error.message}`);
    }
  }
}

class ConsoleMailer implements Mailer {
  async sendOtp({ to, code, purpose }: { to: string; code: string; purpose: 'register' | 'login' }) {
    log.warn({ to, code, purpose }, 'OTP not sent — RESEND_API_KEY missing. Code logged for dev.');
  }
}

export function createMailer(env: {
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
}): Mailer {
  if (env.RESEND_API_KEY) {
    return new ResendMailer(env.RESEND_API_KEY, env.RESEND_FROM ?? 'Shoptimal <onboarding@resend.dev>');
  }
  return new ConsoleMailer();
}
