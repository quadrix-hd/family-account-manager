import { startTransition, type FormEvent } from "react";

/**
 * Sendet ein Formular an eine useActionState-Action, OHNE dass React 19 das Formular danach
 * automatisch zurücksetzt (sonst wären bei Validierungsfehlern alle Eingaben weg).
 */
export function submitWithoutReset(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}
