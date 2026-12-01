import type { EmailData } from "../driver";
import { render } from "./shared";

export function deleteConfirm(data: EmailData["delete_confirm"]) {
  return render(
    "Confirm deleting your Jobsmith account",
    `You asked to delete your Jobsmith account. This removes your jobs, documents, audio and billing link, and it cannot be undone. The link works for 60 minutes:\n\n${data.url}\n\nIf this was not you, ignore this message and change your password.`,
  );
}
