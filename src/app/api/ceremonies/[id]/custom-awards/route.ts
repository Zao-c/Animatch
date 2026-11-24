import { fromError, ok } from "@/lib/api-response";
import { requireCurrentUser } from "@/lib/auth-session";
import { awardBody, awardHeaders } from "@/lib/award-http";
import { addCustomAward } from "@/lib/award-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireCurrentUser();
    const result = await addCustomAward(params.id, user.id, await awardBody(request));
    return ok(result, { headers: awardHeaders });
  } catch (e) {
    return fromError(e);
  }
}
