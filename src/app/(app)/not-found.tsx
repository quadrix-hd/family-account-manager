import Link from "next/link";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getT } from "@/lib/i18n/server";

export default async function NotFound() {
  const t = await getT();
  return (
    <EmptyState
      icon={SearchX}
      title={t.shell.notFound.title}
      description={t.shell.notFound.description}
      action={<Button asChild variant="outline"><Link href="/accounts">{t.shell.notFound.backToList}</Link></Button>}
    />
  );
}
