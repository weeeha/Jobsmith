import type { EmailData } from "../driver";
import { render } from "./shared";

export function globalCapAlert(data: EmailData["global_cap_alert"]) {
  return render(
    "Jobsmith daily credit cap is nearly reached",
    `All accounts together have used ${data.used} of the ${data.cap} credits allowed today (UTC). Writing pauses for everyone at the cap and resumes at 00:00 UTC.`,
  );
}
