"use client";

import { Chip, Spinner } from "@heroui/react";
import { useQuery } from "@tanstack/react-query";
import { labels } from "@/data/labels";
import { api } from "@/lib/api";

async function fetchHealth(): Promise<boolean> {
  try {
    const res = await api.get<{ status?: string }>("/health", {
      validateStatus: () => true,
    });
    return res.status === 200 && res.data.status === "ok";
  } catch {
    return false;
  }
}

export function BackendStatus() {
  const { data, isPending } = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    refetchInterval: 10_000,
  });

  if (isPending) return <Spinner size="sm" />;

  return (
    <Chip color={data ? "success" : "danger"} variant="soft">
      {data ? labels.status.online : labels.status.offline}
    </Chip>
  );
}
