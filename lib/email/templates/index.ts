import type { EmailData, EmailTemplateName } from "../driver";
import { verifyEmail } from "./verify-email";
import { resetPassword } from "./reset-password";
import { signupExisting } from "./signup-existing";
import { deleteConfirm } from "./delete-confirm";
import { accountDeleted } from "./account-deleted";
import { trialEnding } from "./trial-ending";
import { paymentFailed } from "./payment-failed";
import { globalCapAlert } from "./global-cap-alert";
import type { Rendered } from "./shared";

export type { Rendered } from "./shared";

const TEMPLATES: { [T in EmailTemplateName]: (data: EmailData[T]) => Rendered } = {
  verify_email: verifyEmail,
  reset_password: resetPassword,
  signup_existing: signupExisting,
  delete_confirm: deleteConfirm,
  account_deleted: accountDeleted,
  trial_ending: trialEnding,
  payment_failed: paymentFailed,
  global_cap_alert: globalCapAlert,
};

export function renderEmail<T extends EmailTemplateName>(template: T, data: EmailData[T]): Rendered {
  return TEMPLATES[template](data);
}
