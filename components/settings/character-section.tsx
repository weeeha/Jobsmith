import Link from "next/link";

import { SettingsSection } from "@/components/settings/settings-section";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CharacterSection() {
  return (
    <SettingsSection
      title="Your character"
      intro="Draw yourself once, and the job headers show you in the style you pick."
    >
      <div>
        <Link href="/settings/character" className={cn(buttonVariants({ variant: "outline" }))}>
          Make my character
        </Link>
      </div>
    </SettingsSection>
  );
}
