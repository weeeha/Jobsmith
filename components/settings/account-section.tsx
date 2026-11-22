import { SettingsSection } from "@/components/settings/settings-section";
import { ChangePasswordForm } from "@/components/settings/change-password-form";
import { DeleteAccountDialog } from "@/components/settings/delete-account-dialog";
import { confirmDeleteAction, startDeleteAction } from "@/app/(app)/settings/account-actions";
import type { AccountSummary } from "@/lib/account/summary";

export function AccountSection({
  email,
  summary,
  pendingToken,
}: {
  email: string;
  summary: AccountSummary;
  pendingToken?: string;
}) {
  return (
    <SettingsSection title="Account" intro="Your sign-in, your password and deleting everything.">
      <p className="text-sm text-muted-foreground">
        Signed in as <span className="break-all font-medium text-foreground">{email}</span>
      </p>
      <ChangePasswordForm />
      <DeleteAccountDialog
        counts={{ jobs: summary.jobs, documents: summary.documents, clips: summary.clips }}
        paid={summary.paid}
        onlyAccount={summary.onlyAccount}
        pendingToken={pendingToken}
        start={startDeleteAction}
        confirm={confirmDeleteAction}
      />
    </SettingsSection>
  );
}
