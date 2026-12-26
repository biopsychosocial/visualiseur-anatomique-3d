// SPDX-License-Identifier: CC-BY-SA-4.0
import { MODEL_CREDITS, MODEL_LICENSE, MODEL_SOURCE } from "./credit";

/** Attribution du modèle, avec mention des modifications (exigée par la licence). */
export function ModelCredit({ className }: { className?: string }) {
  const link = (l: { label: string; href: string }) => (
    <a
      key={l.href}
      href={l.href}
      target="_blank"
      rel="noreferrer"
      className="underline underline-offset-2"
    >
      {l.label}
    </a>
  );
  return (
    <p className={className ?? "text-[11px] text-muted-foreground"}>
      Modèle anatomique : {link(MODEL_CREDITS[0])}, d'après {link(MODEL_CREDITS[1])}, modifié,{" "}
      {link(MODEL_LICENSE)} ({link(MODEL_SOURCE)}).
    </p>
  );
}
