import type { EmailData } from "../driver";
import { render } from "./shared";

export function signupExisting(data: EmailData["signup_existing"]) {
  return render(
    "You already have a Jobsmith account",
    `Someone tried to sign up with this address, which already has a Jobsmith account.\n\nSign in here:\n\n${data.signInUrl}\n\nForgot the password? Reset it here:\n\n${data.resetUrl}\n\nIf this was not you, you can ignore this message.`,
  );
}
