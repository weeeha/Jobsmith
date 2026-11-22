"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { setupAction, type SetupState } from "./actions";

export type SetupPack = { id: string; name: string; description: string };

const DEFAULT_PACK_ID = "product-design";

export function SetupForm({ requireSetupToken, packs }: { requireSetupToken: boolean; packs: SetupPack[] }) {
  const [packId, setPackId] = useState(DEFAULT_PACK_ID);
  const items = packs.map((pack) => ({ value: pack.id, label: pack.name }));
  const [state, action, pending] = useActionState<SetupState, FormData>(setupAction, undefined);

  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          required
          minLength={12}
          autoComplete="new-password"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="packId">Roles you&apos;re looking for</Label>
        <Select name="packId" items={items} value={packId} onValueChange={(value) => setPackId(String(value))}>
          <SelectTrigger id="packId" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {packs.map((pack) => (
              <SelectItem key={pack.id} value={pack.id}>
                {pack.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {packs.find((pack) => pack.id === packId)?.description}
        </p>
      </div>
      {requireSetupToken && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="setupToken">Setup token</Label>
          <Input id="setupToken" name="setupToken" type="password" required autoComplete="off" />
        </div>
      )}
      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        Create account
      </Button>
    </form>
  );
}
