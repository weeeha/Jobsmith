import type { EmailData } from "../driver";
import { render } from "./shared";

export function accountDeleted(data: EmailData["account_deleted"]) {
  void data;
  return render(
    "Your Jobsmith account is deleted",
    "Your Jobsmith account and everything in it have been deleted. This is the last message you will get from us.",
  );
}
