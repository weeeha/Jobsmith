import { getUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { handleCharacterImage } from "@/lib/illustrate/image-route";

export async function GET(request: Request) {
  const user = await getUser();
  return handleCharacterImage({ db: getDb(), userId: user?.id ?? null }, new URL(request.url));
}
