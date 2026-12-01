import { SettingsSection } from "@/components/settings/settings-section";
import { LocalTime } from "@/components/local-time";
import type { UsageLine } from "@/lib/credits/usage";

export function UsageSection({ lines }: { lines: UsageLine[] }) {
  return (
    <SettingsSection title="Usage" intro="Every change to your credits in the last 30 days, newest first.">
      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {lines.map((line, i) => (
            <li key={`${line.at.toISOString()}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm">
              <span className="min-w-0 break-words text-foreground">{line.text}</span>
              <span className="text-muted-foreground">
                <LocalTime value={line.at} mode="day" />
              </span>
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}
