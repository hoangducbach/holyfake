"use client";

import { Alert, Button } from "@heroui/react";
import { labels } from "@/data/labels";
import { ApiFailure } from "@/lib/api";

/** What happened and what to do. With `hasData` the page still shows the last data under it. */
export function LoadAlert({
  error,
  hasData,
  onRetry,
  retrying,
}: {
  error: unknown;
  hasData: boolean;
  onRetry: () => void;
  retrying: boolean;
}) {
  const unreadable = error instanceof ApiFailure && error.kind === "unreadable";
  const { errors } = labels;
  const title = unreadable ? errors.unreadableTitle : errors.unreachableTitle;
  const body = unreadable
    ? hasData
      ? errors.unreadableKeep
      : errors.unreadableNone
    : hasData
      ? errors.unreachableKeep
      : errors.unreachableNone;
  return (
    <Alert status="danger">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{title}</Alert.Title>
        <Alert.Description>{body}</Alert.Description>
        {hasData ? null : (
          <Button className="mt-2 w-fit" isPending={retrying} size="sm" onPress={onRetry}>
            {labels.errors.tryAgain}
          </Button>
        )}
      </Alert.Content>
    </Alert>
  );
}
