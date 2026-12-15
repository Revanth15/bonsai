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
 * Renders Bonsai's clean, image-free OTP email.
 *
 * Uses zero external images (avoiding Gmail's "images not displayed" banner) and
 * no hidden preheader text (so the inbox preview snippet matches the visible body).
 * Keeps the 6-digit code contiguous in HTML (spaced visually via CSS letter-spacing)
 * so one-tap copy and OS AutoFill pick it up cleanly without spaces.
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
    ? `Bonsai password reset code: ${code}`
    : `Bonsai verification code: ${code}`;
  const title = isReset ? "Reset your password" : "Confirm your email address";
  const body = isReset
    ? "Enter the code below to reset your password and continue in Bonsai."
    : "Enter the code below to verify your email and continue in Bonsai.";
  const footer = `Expires in ${expiresInMinutes} minutes. Do not share this code with anyone else.`;

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <meta name="supported-color-schemes" content="light" />
    <title>${escapeHtml(subject)}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700&display=swap" rel="stylesheet" />
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700&display=swap');
    </style>
  </head>
  <body style="margin:0;padding:0;background-color:#ffffff;color:#262626;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background-color:#ffffff;">
      <tr>
        <td align="center" style="padding:48px 24px 44px 24px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:460px;width:100%;">
            <tr>
              <td align="center" style="padding-bottom:24px;">
                <span style="font-family:'Bricolage Grotesque',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:24px;font-weight:700;letter-spacing:-0.035em;line-height:1;color:#a3a3a3;">
                  Bonsai
                </span>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:10px;">
                <h1 style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:28px;font-weight:500;line-height:1.25;letter-spacing:-0.02em;color:#262626;">
                  ${escapeHtml(title)}
                </h1>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:32px;">
                <p style="margin:0;font-size:15px;line-height:1.5;color:#737373;">
                  ${escapeHtml(body)}
                </p>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:28px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:360px;width:100%;background-color:#efefef;border-radius:16px;">
                  <tr>
                    <td align="center" style="padding:22px 24px;">
                      <div style="font-family:ui-monospace,'SF Mono',SFMono-Regular,Menlo,Consolas,monospace;font-size:32px;font-weight:500;line-height:1.1;letter-spacing:0.28em;padding-left:0.28em;color:#111111;">${safeCode}</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="center">
                <p style="margin:0;font-size:12.5px;line-height:1.5;color:#737373;">
                  ${escapeHtml(footer)}
                </p>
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
        "Reset your password",
        "",
        body,
        "",
        code,
        "",
        footer,
        `Bonsai · ${BONSAI_SITE_LABEL}`,
      ].join("\n")
    : [
        "Confirm your email address",
        "",
        body,
        "",
        code,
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
