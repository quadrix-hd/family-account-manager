"use client";
import { Search } from "lucide-react";
import { Button } from "./ui/button";
import { Kbd } from "./ui/misc";
import { openCommandPalette } from "./command-palette";
import { useT } from "@/lib/i18n/client";

export function SearchButton() {
  const t = useT();
  return (
    <Button variant="outline" onClick={openCommandPalette} className="text-muted-foreground">
      <Search />
      {t.common.search}
      <Kbd className="ml-1 hidden sm:inline-flex">⌘K</Kbd>
    </Button>
  );
}
