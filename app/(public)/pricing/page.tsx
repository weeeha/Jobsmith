import { notFound } from "next/navigation";
import { PlanCards } from "@/components/billing/plan-cards";
import { getUser } from "@/lib/auth/session";
import { features } from "@/lib/hosted/features";
import { startCheckoutAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Plans" };

// Public: a signed-out visitor sees the plans and a link to sign up; a signed-in
// one gets the checkout buttons. With billing off the page does not exist.
export default async function PricingPage() {
  if (!features().billing) notFound();
  const user = await getUser();
  let current = null;
  if (user) {
    const { readPlanForUser } = await import("@/lib/billing/runtime");
    current = (await readPlanForUser(user.id)).plan;
  }
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-medium">Plans</h1>
      <PlanCards signedIn={Boolean(user)} current={current} startCheckout={startCheckoutAction} />
    </div>
  );
}
