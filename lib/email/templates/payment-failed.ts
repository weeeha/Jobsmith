import type { EmailData } from "../driver";
import { render } from "./shared";

export function paymentFailed(data: EmailData["payment_failed"]) {
  return render(
    "Your Jobsmith payment did not go through",
    `We could not take the latest payment for your Jobsmith plan. Update your card by ${data.graceEndsOn} to keep it:\n\n${data.portalUrl}`,
  );
}
