import { handleListFeed } from "@/lib/bridge/feed";
import { productionDeps } from "@/lib/bridge/deps";

export async function GET(request: Request) {
  return handleListFeed(productionDeps(), request);
}
