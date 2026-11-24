import { CeremonyWorkspace } from "@/components/awards/CeremonyWorkspace";

export default function CeremonyPage({ params }: { params: { id: string } }) {
  return <CeremonyWorkspace ceremonyId={params.id} />;
}
