"use client";
import { Search } from "lucide-react";
import { Button } from "./ui/button";
import { Kbd } from "./ui/misc";
import { openCommandPalette } from "./command-palette";

export function SearchButton() {
  return (
    <Button variant="outline" onClick={openCommandPalette} className="text-muted-foreground">
      <Search />
      Suchen
      <Kbd className="ml-1 hidden sm:inline-flex">⌘K</Kbd>
    </Button>
  );
}
