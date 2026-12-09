import { Banknote, Building2, MapPin, Tag, Users } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { CardFact, CardFactKind } from "@/lib/feed/row-model";
import { cn } from "@/lib/utils";

const ICONS: Record<CardFactKind, typeof MapPin> = { mode: Building2, place: MapPin, pay: Banknote, size: Users, industry: Tag };

/** The plain facts of a role (mode, place, pay, size, industry), each as a chip with its icon; children
 * add more items to the same list, such as the fit chip. */
export function FactChips({ facts, className, children }: { facts: CardFact[]; className?: string; children?: React.ReactNode }) {
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)} aria-label="About this role">
      {facts.map((fact) => {
        const Icon = ICONS[fact.kind];
        return (
          <li key={fact.kind}>
            <Badge variant="secondary" data-fact={fact.kind} className="gap-1.5 font-normal text-muted-foreground">
              <Icon aria-hidden="true" className="size-3.5" />
              {fact.text}
            </Badge>
          </li>
        );
      })}
      {children}
    </ul>
  );
}
