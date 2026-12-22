import Link from "next/link";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="Nicht gefunden"
      description="Der Eintrag existiert nicht (mehr) oder wurde in Baserow gelöscht."
      action={<Button asChild variant="outline"><Link href="/accounts">Zur Account-Liste</Link></Button>}
    />
  );
}
