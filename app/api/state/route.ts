import { route, ok } from "@/lib/api";
import { buildView } from "@/lib/view";
export const dynamic = "force-dynamic";
export const GET = route(null, async () => ok(await buildView()));
