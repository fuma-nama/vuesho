import type { AppShape, Plugin } from "vuesho/config";
import type { ActionResponse } from "./ui/components/feedback/schema";
import { feedbackPlugin, type FeedbackPluginTypes } from "./plugin";
import { VueshoError } from "vuesho/config";

export interface EmailFeedbackPluginOptions {
  /**
   * Your Resend API key, from the [Resend dashboard](https://resend.com/api-keys). Keep it secret: read it from the
   * server's environment.
   */
  apiKey: string;
  /** The sender, an address on a domain verified in Resend, like `Docs <feedback@example.com>`. */
  from: string;
  /** The address or addresses that receive feedback. */
  to: string | string[];
  /** Text before every email's subject. @defaultValue "[Docs feedback]" */
  subjectPrefix?: string;
}

async function sendResendEmail(opts: {
  apiKey: string;
  from: string;
  to: string[];
  subject: string;
  text: string;
}): Promise<ActionResponse> {
  if (!opts.apiKey) {
    throw new VueshoError(
      "`apiKey` of `emailFeedbackPlugin()` is empty: set it in the environment of the server, like `RESEND_API_KEY`.",
    );
  }

  const resend = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: opts.from,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
    }),
  });

  // A thrown `Response` is the answer to the form, so the reader sees Resend's status and reason.
  if (!resend.ok) throw new Response(await resend.text(), { status: resend.status });

  return { emailSent: true };
}

/** Sends feedback as emails through [Resend](https://resend.com). */
export function emailFeedbackPlugin<C extends AppShape>(
  options: EmailFeedbackPluginOptions,
): Plugin<C, FeedbackPluginTypes> {
  const { apiKey, from } = options;
  const to = Array.isArray(options.to) ? options.to : [options.to];
  const subjectPrefix = options.subjectPrefix ?? "[Docs feedback]";

  return feedbackPlugin<C>({
    async onPageFeedbackAction(feedback) {
      const url = new URL(feedback.url);

      return sendResendEmail({
        apiKey,
        from,
        to,
        subject: `${subjectPrefix} ${url.pathname}`,
        text: `[${feedback.opinion}] ${feedback.message}\n\n> Forwarded from user feedback.\n\nPage: ${feedback.url}\nPath: ${url.pathname}`,
      });
    },
    async onTextFeedbackAction(feedback) {
      const url = new URL(feedback.url);
      url.hash = feedback.blockId;

      return sendResendEmail({
        apiKey,
        from,
        to,
        subject: `${subjectPrefix} text on ${url.pathname}`,
        text:
          `${feedback.message}\n\n` +
          `Quoted selection:\n> ${feedback.blockBody.replace(/\n/g, "\n> ")}\n\n` +
          `> [Forwarded from user feedback](${url.href}).`,
      });
    },
  });
}
