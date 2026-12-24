import { startTransition, type FormEvent } from "react";

/**
 * Submits a form to a useActionState action WITHOUT React 19 resetting the form afterwards
 * (otherwise all input would be lost on validation errors).
 */
export function submitWithoutReset(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}
