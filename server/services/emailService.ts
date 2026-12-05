import type { ServerConfig } from '../config.ts';
import {
  createEmailTransportFromConfig,
  type EmailSendResult,
  type EmailTransport,
} from './emailTransports.ts';

export type SecurityAlertEventType =
  | 'new_signin'
  | 'password_changed'
  | 'email_change_requested'
  | 'session_revoked';

export interface SecurityAlertPayload {
  toEmail: string;
  displayName?: string;
  eventType: SecurityAlertEventType;
  deviceSummary?: string;
  occurredAtIso?: string;
}

export type { EmailSendResult };

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildEmailShell(options: {
  preheader: string;
  heading: string;
  bodyHtml: string;
  appUrl: string;
}): string {
  const safePreheader = escapeHtml(options.preheader);
  const safeHeading = escapeHtml(options.heading);
  const safeAppUrl = escapeHtml(options.appUrl);

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${safeHeading}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#031726;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#E6F1F8;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#031726;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#092033;border:1px solid #16364F;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:28px 28px 18px 28px;border-bottom:1px solid #16364F;">
                <div style="font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#38BDF8;">
                  Opastar Accounts
                </div>
                <h1 style="margin:10px 0 0 0;font-size:22px;line-height:1.3;font-weight:600;color:#FFFFFF;">
                  ${safeHeading}
                </h1>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 28px;font-size:15px;line-height:1.6;color:#CFE2EE;">
                ${options.bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px 24px 28px;border-top:1px solid #16364F;font-size:12px;line-height:1.5;color:#84A2B8;">
                This security notification was sent by Opastar Accounts (${safeAppUrl}). Never share verification codes or sign-in links with anyone.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function getSecurityEventCopy(eventType: SecurityAlertEventType): {
  subject: string;
  heading: string;
  summary: string;
  guidance: string;
} {
  switch (eventType) {
    case 'password_changed':
      return {
        subject: 'Opastar Account security alert: Password changed',
        heading: 'Your password was changed',
        summary: 'The password for your Opastar Account was recently updated.',
        guidance:
          'If you made this change, no further action is needed. If you did not make this change, reset your password immediately and review your active devices.',
      };
    case 'email_change_requested':
      return {
        subject: 'Opastar Account security alert: Recovery email update requested',
        heading: 'Email address update requested',
        summary:
          'A request was initiated to update the recovery email address on your Opastar Account.',
        guidance:
          'Your current email remains active until the new address is verified. If you did not request this change, update your password and sign out unknown devices immediately.',
      };
    case 'session_revoked':
      return {
        subject: 'Opastar Account security alert: Device signed out',
        heading: 'A device session was signed out',
        summary: 'A browser or device session was removed from your Opastar Account.',
        guidance:
          'If you signed out of an old or unfamiliar device, your account is protected. Review your Security settings if anything looks unexpected.',
      };
    case 'new_signin':
    default:
      return {
        subject: 'Opastar Account security alert: New sign-in detected',
        heading: 'New sign-in to your Opastar Account',
        summary: 'Your Opastar Account was signed into from a browser or device.',
        guidance:
          'If this was you, you can safely ignore this message. If you do not recognize this sign-in, change your password and sign out other devices right away.',
      };
  }
}

/**
 * Provider-agnostic EmailService rendering Opastar transactional templates and delegating
 * delivery to the injected `EmailTransport` (`ResendTransport` or future `SmtpTransport`).
 */
export class EmailService {
  private readonly config: ServerConfig;
  private readonly transport: EmailTransport;

  constructor(config: ServerConfig, transport?: EmailTransport) {
    this.config = config;
    this.transport = transport ?? createEmailTransportFromConfig(config);
  }

  getTransportName(): string {
    return this.transport.name;
  }

  isConfigured(): boolean {
    return this.transport.isConfigured();
  }

  async sendVerificationOtpEmail(params: {
    toEmail: string;
    displayName?: string;
    code: string;
    expiresInMinutes: number;
    verificationUrl?: string;
  }): Promise<EmailSendResult> {
    const safeName = escapeHtml(params.displayName?.trim() || 'there');
    const safeCode = escapeHtml(params.code);
    const safeMinutes = String(params.expiresInMinutes);
    const safeUrl = params.verificationUrl ? escapeHtml(params.verificationUrl) : '';

    const linkSectionHtml = safeUrl
      ? `
        <div style="margin:20px 0 18px 0;text-align:center;">
          <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;background-color:#38BDF8;color:#031726;font-weight:600;font-size:14px;text-decoration:none;border-radius:999px;">
            Verify Email Address
          </a>
        </div>
      `
      : '';

    const html = buildEmailShell({
      preheader: `Your Opastar Accounts verification code is ${params.code}`,
      heading: 'Verify your Opastar Account',
      appUrl: this.config.appUrl,
      bodyHtml: `
        <p style="margin:0 0 14px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 18px 0;">Enter this 6-digit verification code to confirm your email address. This code expires in ${safeMinutes} minutes.</p>
        <div style="margin:20px 0;padding:16px 20px;background-color:#041A2B;border:1px solid #224B6B;border-radius:12px;text-align:center;">
          <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:0.24em;color:#FFFFFF;">${safeCode}</span>
        </div>
        ${linkSectionHtml}
        <p style="margin:0;font-size:13px;color:#93B0C4;">If you did not request this verification code, you can safely ignore this email.</p>
      `,
    });

    const text = [
      'Opastar Accounts - Email Verification',
      '',
      `Hello ${params.displayName?.trim() || 'there'},`,
      `Your verification code is: ${params.code}`,
      `This code expires in ${safeMinutes} minutes.`,
      ...(params.verificationUrl ? ['', `Or verify directly: ${params.verificationUrl}`] : []),
      '',
      'If you did not request this code, you can safely ignore this email.',
    ].join('\n');

    return this.transport.send({
      from: this.transport.defaultFromEmail,
      to: params.toEmail,
      subject: `${params.code} is your Opastar verification code`,
      html,
      text,
    });
  }

  async sendUsernameRecoveryEmail(params: {
    toEmail: string;
    usernames: string[];
    signInUrl: string;
  }): Promise<EmailSendResult> {
    const safeSignInUrl = escapeHtml(params.signInUrl);
    const itemsHtml = params.usernames
      .map(
        (username) =>
          `<li style="margin:6px 0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:15px;color:#FFFFFF;">${escapeHtml(
            `${username}@opastar.com`
          )}</li>`
      )
      .join('');

    const html = buildEmailShell({
      preheader: 'Your Opastar Account username reminder',
      heading: 'Your Opastar Account username',
      appUrl: this.config.appUrl,
      bodyHtml: `
        <p style="margin:0 0 14px 0;">Hello,</p>
        <p style="margin:0 0 14px 0;">Here ${params.usernames.length === 1 ? 'is the Opastar Account' : 'are the Opastar Accounts'} associated with this recovery email address:</p>
        <div style="margin:18px 0;padding:14px 18px;background-color:#041A2B;border:1px solid #224B6B;border-radius:12px;">
          <ul style="margin:0;padding-left:18px;">
            ${itemsHtml}
          </ul>
        </div>
        <div style="margin:18px 0;">
          <a href="${safeSignInUrl}" style="display:inline-block;padding:11px 20px;background-color:#38BDF8;color:#031726;font-weight:600;font-size:14px;text-decoration:none;border-radius:999px;">
            Sign In to Opastar
          </a>
        </div>
        <p style="margin:0;font-size:13px;color:#93B0C4;">If you did not request this reminder, you can safely ignore this email.</p>
      `,
    });

    const text = [
      'Opastar Accounts - Username Reminder',
      '',
      'Accounts associated with this recovery email:',
      ...params.usernames.map((u) => ` - ${u}@opastar.com`),
      '',
      `Sign in: ${params.signInUrl}`,
    ].join('\n');

    return this.transport.send({
      from: this.transport.defaultFromEmail,
      to: params.toEmail,
      subject: 'Your Opastar Account username',
      html,
      text,
    });
  }

  async sendPasswordResetEmail(params: {
    toEmail: string;
    displayName?: string;
    resetUrl: string;
    expiresInMinutes: number;
  }): Promise<EmailSendResult> {
    const safeName = escapeHtml(params.displayName?.trim() || 'there');
    const safeResetUrl = escapeHtml(params.resetUrl);
    const safeMinutes = String(params.expiresInMinutes);

    const html = buildEmailShell({
      preheader: 'Reset your Opastar Account password',
      heading: 'Reset your password',
      appUrl: this.config.appUrl,
      bodyHtml: `
        <p style="margin:0 0 14px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 18px 0;">We received a request to reset the password for your Opastar Account. Use the button below within ${safeMinutes} minutes to choose a new password.</p>
        <div style="margin:20px 0;">
          <a href="${safeResetUrl}" style="display:inline-block;padding:12px 22px;background-color:#38BDF8;color:#031726;font-weight:600;font-size:14px;text-decoration:none;border-radius:999px;">
            Reset Password
          </a>
        </div>
        <p style="margin:0 0 12px 0;font-size:13px;color:#93B0C4;word-break:break-all;">If the button does not work, copy this link into your browser:<br />${safeResetUrl}</p>
        <p style="margin:0;font-size:13px;color:#93B0C4;">If you did not request a password reset, no changes were made and you can safely ignore this email.</p>
      `,
    });

    const text = [
      'Opastar Accounts - Password Reset',
      '',
      `Hello ${params.displayName?.trim() || 'there'},`,
      `Reset your password within ${safeMinutes} minutes:`,
      params.resetUrl,
      '',
      'If you did not request this, you can safely ignore this email.',
    ].join('\n');

    return this.transport.send({
      from: this.transport.defaultFromEmail,
      to: params.toEmail,
      subject: 'Reset your Opastar Account password',
      html,
      text,
    });
  }

  async sendEmailChangeVerificationEmail(params: {
    toEmail: string;
    displayName?: string;
    verificationUrl: string;
    expiresInMinutes: number;
  }): Promise<EmailSendResult> {
    const safeName = escapeHtml(params.displayName?.trim() || 'there');
    const safeUrl = escapeHtml(params.verificationUrl);
    const safeMinutes = String(params.expiresInMinutes);

    const html = buildEmailShell({
      preheader: 'Confirm your new Opastar Account recovery email',
      heading: 'Confirm your new recovery email',
      appUrl: this.config.appUrl,
      bodyHtml: `
        <p style="margin:0 0 14px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 18px 0;">Confirm that you want to use this address as the primary recovery email for your Opastar Account. This link expires in ${safeMinutes} minutes.</p>
        <div style="margin:20px 0;">
          <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;background-color:#38BDF8;color:#031726;font-weight:600;font-size:14px;text-decoration:none;border-radius:999px;">
            Confirm New Email
          </a>
        </div>
        <p style="margin:0;font-size:13px;color:#93B0C4;">If you did not request this change, ignore this email and change your Opastar Account password.</p>
      `,
    });

    const text = [
      'Opastar Accounts - Confirm New Email',
      '',
      `Hello ${params.displayName?.trim() || 'there'},`,
      `Confirm your new recovery email within ${safeMinutes} minutes:`,
      params.verificationUrl,
    ].join('\n');

    return this.transport.send({
      from: this.transport.defaultFromEmail,
      to: params.toEmail,
      subject: 'Confirm your new Opastar recovery email',
      html,
      text,
    });
  }

  async sendSecurityAlertEmail(payload: SecurityAlertPayload): Promise<EmailSendResult> {
    const copy = getSecurityEventCopy(payload.eventType);
    const safeName = escapeHtml(payload.displayName?.trim() || 'Opastar User');
    const safeDevice = escapeHtml(payload.deviceSummary?.trim() || 'Web browser session');
    const safeTime = escapeHtml(payload.occurredAtIso || new Date().toISOString());
    const safeSecurityUrl = escapeHtml(
      `${this.config.appUrl.replace(/\/+$/, '')}/account/security`
    );

    const html = buildEmailShell({
      preheader: copy.summary,
      heading: copy.heading,
      appUrl: this.config.appUrl,
      bodyHtml: `
        <p style="margin:0 0 14px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 18px 0;">${escapeHtml(copy.summary)}</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px 0;background-color:#041A2B;border:1px solid #224B6B;border-radius:12px;">
          <tr>
            <td style="padding:14px 16px;font-size:13px;line-height:1.6;color:#CFE2EE;">
              <div><strong style="color:#FFFFFF;">Activity:</strong> ${escapeHtml(copy.heading)}</div>
              <div><strong style="color:#FFFFFF;">Device:</strong> ${safeDevice}</div>
              <div><strong style="color:#FFFFFF;">Time (UTC):</strong> ${safeTime}</div>
            </td>
          </tr>
        </table>
        <p style="margin:0 0 18px 0;">${escapeHtml(copy.guidance)}</p>
        <a href="${safeSecurityUrl}" style="display:inline-block;padding:11px 18px;background-color:#38BDF8;color:#031726;font-weight:600;font-size:14px;text-decoration:none;border-radius:999px;">
          Review Account Security
        </a>
      `,
    });

    const text = [
      `Opastar Accounts - ${copy.heading}`,
      '',
      `Hello ${payload.displayName?.trim() || 'Opastar User'},`,
      copy.summary,
      `Device: ${payload.deviceSummary?.trim() || 'Web browser session'}`,
      `Time (UTC): ${payload.occurredAtIso || new Date().toISOString()}`,
      '',
      copy.guidance,
      `Review Security: ${this.config.appUrl.replace(/\/+$/, '')}/account/security`,
    ].join('\n');

    return this.transport.send({
      from: this.transport.defaultFromEmail,
      to: payload.toEmail,
      subject: copy.subject,
      html,
      text,
    });
  }
}

export { ResendEmailServiceLegacyAdapter as ResendEmailService };
class ResendEmailServiceLegacyAdapter extends EmailService {}
