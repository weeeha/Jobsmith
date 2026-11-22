import type { EmailData } from "../driver";
import { render } from "./shared";

export function verifyEmail(data: EmailData["verify_email"]) {
  return render(
    "Confirm your email for Jobsmith",
    `Hello ${data.name},\n\nConfirm your email address to finish creating your Jobsmith account. The link works for 24 hours:\n\n${data.url}\n\nIf you did not sign up, you can ignore this message.`,
  );
}
