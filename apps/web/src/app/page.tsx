import { Card, Link } from "@heroui/react";
import { BackendStatus } from "@/components/backend-status";
import { labels } from "@/data/labels";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-4">
      <Card>
        <Card.Header>
          <Card.Title>{labels.appName}</Card.Title>
          <Card.Description>{labels.tagline}</Card.Description>
        </Card.Header>
        <Card.Content>
          <BackendStatus />
        </Card.Content>
      </Card>
      <Link
        className="self-center text-sm text-muted"
        href={labels.attribution.href}
        rel="noreferrer"
        target="_blank"
      >
        {labels.attribution.text}
      </Link>
    </main>
  );
}
