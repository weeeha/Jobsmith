import { getUser } from "@/lib/auth/session";
import { productionDeps } from "@/lib/bridge/deps";
import { scopedFor } from "@/lib/db/scoped";
import { env } from "@/lib/env";
import { getMeter } from "@/lib/credits/meter";
import { chatModelFromConfig } from "@/lib/chat/model";
import { handleChat } from "@/lib/chat/handler";

export const maxDuration = 60;

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized", message: "Sign in again." }, { status: 401 });
  return handleChat(
    { model: chatModelFromConfig(env().AI), bridge: productionDeps(), meter: getMeter(), now: () => new Date() },
    { id: user.id, s: scopedFor(user.id) },
    request,
  );
}
