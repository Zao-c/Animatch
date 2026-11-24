import { redirect } from "next/navigation";

export default function LegacyCeremoniesRedirect() {
  redirect("/awards");
}
