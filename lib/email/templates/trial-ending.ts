import type { EmailData } from "../driver";
import { render } from "./shared";

export function trialEnding(data: EmailData["trial_ending"]) {
  return render(
    "Your Jobsmith trial ends soon",
    `Your Jobsmith trial ends on ${data.endsOn}. After that your account moves to the free plan with no credits.\n\nSee the plans:\n\n${data.pricingUrl}`,
  );
}
