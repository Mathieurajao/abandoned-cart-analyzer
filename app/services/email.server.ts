// Email sending service
// This is a stub implementation. In production, integrate with:
// - SendGrid
// - Mailgun
// - AWS SES
// - Postmark
// etc.

export interface SendEmailParams {
  to: string;
  from?: string;
  subject: string;
  htmlBody: string;
  textBody?: string;
  replyTo?: string;
}

export interface SendSMSParams {
  to: string;
  body: string;
  from?: string;
}

export interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

/**
 * Send email (stub implementation)
 * In production, replace with actual email service
 */
export async function sendEmail(params: SendEmailParams): Promise<EmailResult> {
  try {
    // TODO: Integrate with actual email service
    console.log("[EMAIL] Sending email:", {
      to: params.to,
      subject: params.subject,
      from: params.from || "noreply@example.com",
    });

    console.log("[EMAIL] Body:", params.htmlBody);

    // Simulate successful send
    return {
      success: true,
      messageId: `email_${Date.now()}_${Math.random().toString(36).substring(7)}`,
    };
  } catch (error) {
    console.error("[EMAIL] Failed to send:", error);
    return {
      success: false,
      error: (error as Error).message,
    };
  }
}

/**
 * Send SMS (stub implementation)
 * In production, replace with actual SMS service like Twilio
 */
export async function sendSMS(params: SendSMSParams): Promise<EmailResult> {
  try {
    // TODO: Integrate with Twilio or other SMS service
    console.log("[SMS] Sending SMS:", {
      to: params.to,
      from: params.from || "+1234567890",
      body: params.body,
    });

    // Simulate successful send
    return {
      success: true,
      messageId: `sms_${Date.now()}_${Math.random().toString(36).substring(7)}`,
    };
  } catch (error) {
    console.error("[SMS] Failed to send:", error);
    return {
      success: false,
      error: (error as Error).message,
    };
  }
}

/**
 * Convert plain text to HTML
 */
export function textToHtml(text: string): string {
  return text
    .split("\n")
    .map((line) => {
      // Convert markdown-style bold
      line = line.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

      // Convert links
      line = line.replace(
        /(https?:\/\/[^\s]+)/g,
        '<a href="$1" style="color: #0066cc;">$1</a>'
      );

      return line;
    })
    .join("<br>");
}

/**
 * Create HTML email template
 */
export function createHtmlEmail(
  subject: string,
  bodyHtml: string,
  preheader?: string
): string {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      line-height: 1.6;
      color: #333;
      max-width: 600px;
      margin: 0 auto;
      padding: 20px;
    }
    .header {
      background: #f8f9fa;
      padding: 20px;
      text-align: center;
      border-radius: 8px 8px 0 0;
    }
    .content {
      background: #ffffff;
      padding: 30px;
      border: 1px solid #e9ecef;
    }
    .footer {
      background: #f8f9fa;
      padding: 20px;
      text-align: center;
      font-size: 12px;
      color: #6c757d;
      border-radius: 0 0 8px 8px;
    }
    .button {
      display: inline-block;
      padding: 12px 24px;
      background: #0066cc;
      color: #ffffff !important;
      text-decoration: none;
      border-radius: 6px;
      margin: 20px 0;
    }
    a {
      color: #0066cc;
    }
    strong {
      color: #000;
    }
  </style>
</head>
<body>
  ${preheader ? `<div style="display:none;font-size:1px;color:#ffffff;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">${preheader}</div>` : ""}

  <div class="header">
    <h1 style="margin:0;color:#333;">Your Store</h1>
  </div>

  <div class="content">
    ${bodyHtml}
  </div>

  <div class="footer">
    <p>© ${new Date().getFullYear()} Your Store. All rights reserved.</p>
    <p><a href="#">Unsubscribe</a> | <a href="#">Privacy Policy</a></p>
  </div>
</body>
</html>
  `.trim();
}
