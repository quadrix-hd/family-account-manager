import { Link } from "react-router";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { useTitle } from "@/lib/use-title";

export default function NotFoundPage() {
  const t = useT();
  useTitle(t.shell.notFound.title);
  return (
    <EmptyState
      icon={SearchX}
      title={t.shell.notFound.title}
      description={t.shell.notFound.description}
      action={<Button asChild variant="outline"><Link to="/accounts">{t.shell.notFound.backToList}</Link></Button>}
    />
  );
}
