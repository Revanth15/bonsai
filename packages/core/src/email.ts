import { ApiError } from "../../contracts/src/index";

export interface RevmailEnvConfig {
  REVMAIL_URL?: string;
  REVMAIL_API_KEY?: string;
}

export interface RevmailSendRequest {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  from?: string;
  replyTo?: string | string[];
  priority?: "high" | "normal";
  idempotency_key?: string;
  tags?: Record<string, string>;
}

export interface RevmailSendResponse {
  job_id: string;
  status: "queued" | "sent" | "suppressed";
  message_id?: string;
  suppressed_recipients: string[];
  deduplicated?: boolean;
}

export type BonsaiOtpEmailKind = "email-verification" | "forget-password";

const BONSAI_ICON_URL = "https://app.mybonsai.space/icon-192.png";
const BONSAI_SITE_LABEL = "mybonsai.space";

export function isRevmailConfigured(env: RevmailEnvConfig): boolean {
  return Boolean(env.REVMAIL_URL?.trim() && env.REVMAIL_API_KEY?.trim());
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface RenderedBonsaiEmail {
  subject: string;
  html: string;
  text: string;
}

/**
 * Renders Bonsai's custom Editorial Paper OTP email with top-right emerald glow.
 *
 * Keeps the 6-digit code in the subject line and as a single contiguous text node
 * (spaced visually via CSS letter-spacing) so Gmail "Copy code" summary cards and
 * iOS/macOS AutoFill pick it up reliably and one-tap copy works without spaces.
 */
export function renderBonsaiOtpEmail(options: {
  kind: BonsaiOtpEmailKind;
  otp: string;
  expiresInMinutes?: number;
}): RenderedBonsaiEmail {
  const expiresInMinutes = options.expiresInMinutes ?? 10;
  const code = options.otp.trim();
  const safeCode = escapeHtml(code);

  const isReset = options.kind === "forget-password";
  const subject = isReset
    ? `${code} is your Bonsai password reset code`
    : `${code} is your Bonsai verification code`;
  const title = isReset ? "Reset your password" : "Verify your email";
  const body = isReset
    ? "Enter this reset code in Bonsai to choose a new password."
    : "Enter this verification code in Bonsai to finish creating your account.";
  const footer = isReset
    ? "Didn't request a password reset? You can safely ignore this email."
    : "Didn't sign up for Bonsai? You can safely ignore this email.";
  const preheader = isReset
    ? `Your Bonsai password reset code is ${code}. Expires in ${expiresInMinutes} minutes.`
    : `Your Bonsai verification code is ${code}. Expires in ${expiresInMinutes} minutes.`;

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <meta name="supported-color-schemes" content="light" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f5f5f5;color:#171717;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background-color:#f5f5f5;">
      <tr>
        <td align="center" style="padding:40px 16px 36px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:460px;width:100%;background-color:#ffffff;background-image:radial-gradient(340px 180px at 94% 0%,rgba(46,160,106,0.16) 0%,rgba(46,160,106,0.05) 48%,rgba(255,255,255,0) 76%);border:1px solid #e4e4e4;border-radius:24px;box-shadow:0 2px 12px rgba(0,0,0,0.04);">
            <tr>
              <td style="padding:32px;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:24px;">
                  <tr>
                    <td style="vertical-align:middle;padding-right:9px;">
                      <img src="${BONSAI_ICON_URL}" width="26" height="26" alt="Bonsai" style="display:block;width:26px;height:26px;border-radius:7px;border:0;outline:none;text-decoration:none;" />
                    </td>
                    <td style="vertical-align:middle;font-size:15px;font-weight:600;letter-spacing:-0.02em;color:#171717;">
                      Bonsai
                    </td>
                  </tr>
                </table>

                <h1 style="margin:0 0 8px 0;font-family:ui-serif,'New York','Iowan Old Style',Georgia,'Times New Roman',serif;font-size:26px;line-height:1.18;font-weight:600;letter-spacing:-0.025em;color:#171717;">
                  ${escapeHtml(title)}
                </h1>

                <p style="margin:0 0 24px 0;font-size:14.5px;line-height:1.55;color:#525252;">
                  ${escapeHtml(body)}
                </p>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background-color:#fafafa;border:1px solid #e4e4e4;border-radius:12px;margin-bottom:20px;">
                  <tr>
                    <td align="center" style="padding:20px 16px;">
                      <div style="font-family:ui-monospace,'SF Mono',SFMono-Regular,Menlo,Consolas,monospace;font-size:32px;font-weight:600;line-height:1.1;letter-spacing:0.28em;padding-left:0.28em;color:#171717;">${safeCode}</div>
                      <div style="margin-top:8px;font-size:12px;line-height:1.4;color:#737373;">
                        Expires in ${expiresInMinutes} minutes
                      </div>
                    </td>
                  </tr>
                </table>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:22px 0 16px 0;">
                  <tr>
                    <td style="border-top:1px solid #efefef;font-size:1px;line-height:1px;">&nbsp;</td>
                  </tr>
                </table>

                <p style="margin:0;font-size:12px;line-height:1.55;color:#737373;">
                  ${escapeHtml(footer)}
                </p>
              </td>
            </tr>
          </table>

          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:460px;width:100%;margin-top:14px;">
            <tr>
              <td align="center" style="font-size:11.5px;line-height:1.4;color:#8a8a8a;">
                Bonsai &middot; ${BONSAI_SITE_LABEL}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = isReset
    ? [
        "Reset your Bonsai password",
        "",
        `Your Bonsai password reset code is: ${code}`,
        "",
        `This code expires in ${expiresInMinutes} minutes.`,
        "",
        footer,
        `Bonsai · ${BONSAI_SITE_LABEL}`,
      ].join("\n")
    : [
        "Verify your Bonsai email",
        "",
        `Your Bonsai verification code is: ${code}`,
        "",
        `This code expires in ${expiresInMinutes} minutes.`,
        "",
        footer,
        `Bonsai · ${BONSAI_SITE_LABEL}`,
      ].join("\n");

  return { subject, html, text };
}

export async function sendRevmailEmail(
  env: RevmailEnvConfig,
  payload: RevmailSendRequest,
  opts?: { idempotencyKey?: string; fetchImpl?: typeof fetch },
): Promise<RevmailSendResponse> {
  const baseUrl = env.REVMAIL_URL?.trim();
  const apiKey = env.REVMAIL_API_KEY?.trim();
  if (!baseUrl || !apiKey) {
    throw new ApiError(
      500,
      "EMAIL_CONFIG_ERROR",
      "REVMAIL_URL and REVMAIL_API_KEY must be configured to send emails.",
    );
  }

  const fetchFn = opts?.fetchImpl ?? fetch;
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/v1/send`;
  const idempotencyKey = opts?.idempotencyKey ?? payload.idempotency_key;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }

  const body = JSON.stringify(payload);
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetchFn(endpoint, {
        method: "POST",
        headers,
        body,
      });

      if (res.ok) {
        return (await res.json()) as RevmailSendResponse;
      }

      const errText = await res.text().catch(() => "");
      const shouldRetry = attempt === 0 && (res.status >= 500 || res.status === 429);
      if (!shouldRetry) {
        throw new ApiError(
          502,
          "EMAIL_DELIVERY_FAILED",
          `RevMail delivery failed (${res.status}): ${errText.slice(0, 200)}`,
        );
      }
      lastError = new Error(`RevMail ${res.status}: ${errText.slice(0, 200)}`);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt > 0) break;
    }
  }

  throw new ApiError(
    502,
    "EMAIL_DELIVERY_FAILED",
    `RevMail delivery failed: ${lastError?.message ?? "network error"}`,
  );
}

export async function sendBonsaiOtpEmail(
  env: RevmailEnvConfig,
  options: {
    to: string;
    otp: string;
    kind: BonsaiOtpEmailKind;
    expiresInMinutes?: number;
    fetchImpl?: typeof fetch;
  },
): Promise<RevmailSendResponse> {
  const rendered = renderBonsaiOtpEmail({
    kind: options.kind,
    otp: options.otp,
    expiresInMinutes: options.expiresInMinutes,
  });

  const normalizedEmail = options.to.trim().toLowerCase();
  const digest = await sha256Hex(
    `${options.kind}:${normalizedEmail}:${options.otp.trim()}`,
  );
  const idempotencyKey = `bonsai-${options.kind}-${digest.slice(0, 28)}`;

  return sendRevmailEmail(
    env,
    {
      to: normalizedEmail,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      priority: "high",
      tags: {
        flow: options.kind,
      },
    },
    { idempotencyKey, fetchImpl: options.fetchImpl },
  );
}
