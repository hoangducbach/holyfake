import type { ReactNode } from "react";

/** A screen opens with its title and at most one line under it (MASTER.md 5.3). */
export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: ReactNode;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {subtitle ? <p className="text-muted [.light_&]:text-foreground">{subtitle}</p> : null}
      {children}
    </div>
  );
}
