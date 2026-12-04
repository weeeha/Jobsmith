import { getUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { handleCharacterImage } from "@/lib/illustrate/image-route";

export async function GET(request: Request) {
  const user = await getUser();
  return handleCharacterImage({ s: user ? scopedFor(user.id) : null }, new URL(request.url));
}
