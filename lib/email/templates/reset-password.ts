import type { EmailData } from "../driver";
import { render } from "./shared";

export function resetPassword(data: EmailData["reset_password"]) {
  return render(
    "Reset your Jobsmith password",
    `Someone asked to reset the password for this Jobsmith account. The link works for 60 minutes:\n\n${data.url}\n\nIf this was not you, you can ignore this message. Your password stays as it is.`,
  );
}
