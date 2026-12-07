import { Resend } from 'resend';
import type { ServerConfig } from '../config.ts';

export interface EmailMessage {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

export interface EmailSendResult {
  sent: boolean;
  transport: string;
  messageId?: string;
  reason?: 'not_configured' | 'provider_error';
}

export interface EmailTransport {
  readonly name: string;
  readonly defaultFromEmail: string;
  isConfigured(): boolean;
  send(message: EmailMessage): Promise<EmailSendResult>;
}

/**
 * Active transactional email transport backed by Resend API (`RESEND_API_KEY`).
 */
export class ResendTransport implements EmailTransport {
  readonly name = 'resend';
  readonly defaultFromEmail: string;
  private readonly client: Resend | null;

  constructor(options: { apiKey: string; fromEmail: string; client?: Resend | null }) {
    this.defaultFromEmail = options.fromEmail.trim();
    this.client =
      options.client !== undefined
        ? options.client
        : options.apiKey.trim()
          ? new Resend(options.apiKey.trim())
          : null;
  }

  isConfigured(): boolean {
    return Boolean(this.client && this.defaultFromEmail);
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (!this.client) {
      return { sent: false, transport: this.name, reason: 'not_configured' };
    }

    try {
      const sendPromise = this.client.emails.send({
        from: message.from || this.defaultFromEmail,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(message.replyTo ? { replyTo: message.replyTo } : {}),
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        const timer = setTimeout(() => {
          reject(new Error('Resend API request timed out after 8000ms'));
        }, 8_000);
        timer.unref?.();
      });

      const response = await Promise.race([sendPromise, timeoutPromise]);

      if (response.error) {
        console.error(
          '[email:resend] delivery failed:',
          response.error.name,
          response.error.message
        );
        return { sent: false, transport: this.name, reason: 'provider_error' };
      }

      return {
        sent: true,
        transport: this.name,
        messageId: response.data?.id,
      };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'Unknown email provider error';
      console.error('[email:resend] exception:', errMsg);
      return { sent: false, transport: this.name, reason: 'provider_error' };
    }
  }
}

export interface SmtpTransportConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromEmail: string;
}

export type SmtpMailSender = (
  message: EmailMessage,
  config: SmtpTransportConfig
) => Promise<{ messageId?: string }>;

/**
 * Self-hosted SMTP transport slot for future migration away from Resend.
 * Accepts any SMTP sender implementation (e.g. Postfix relay / nodemailer) without
 * modifying `EmailService` or authentication workflows.
 */
export class SmtpTransport implements EmailTransport {
  readonly name = 'smtp';
  readonly defaultFromEmail: string;
  private readonly smtpConfig: SmtpTransportConfig;
  private readonly sender?: SmtpMailSender;

  constructor(smtpConfig: SmtpTransportConfig, sender?: SmtpMailSender) {
    this.smtpConfig = smtpConfig;
    this.defaultFromEmail = smtpConfig.fromEmail.trim();
    this.sender = sender;
  }

  isConfigured(): boolean {
    return Boolean(
      this.smtpConfig.host.trim() &&
        this.smtpConfig.port > 0 &&
        this.defaultFromEmail &&
        this.sender
    );
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (!this.isConfigured() || !this.sender) {
      return { sent: false, transport: this.name, reason: 'not_configured' };
    }

    try {
      const result = await this.sender(
        {
          ...message,
          from: message.from || this.defaultFromEmail,
        },
        this.smtpConfig
      );
      return {
        sent: true,
        transport: this.name,
        messageId: result.messageId,
      };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'SMTP delivery failed';
      console.error('[email:smtp] exception:', errMsg);
      return { sent: false, transport: this.name, reason: 'provider_error' };
    }
  }
}

export function createEmailTransportFromConfig(config: ServerConfig): EmailTransport {
  if (config.emailTransport === 'smtp') {
    return new SmtpTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpSecure,
      user: config.smtpUser,
      pass: config.smtpPass,
      fromEmail: config.smtpFromEmail || config.resendFromEmail,
    });
  }

  return new ResendTransport({
    apiKey: config.resendApiKey,
    fromEmail: config.resendFromEmail,
  });
}
