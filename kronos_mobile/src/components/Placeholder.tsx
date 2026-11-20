import React from "react";
import { EmptyState, Screen } from "@/components/ui";

/** Temporary stand-in until the screen is built. */
export function Placeholder({ name }: { name: string }) {
  return (
    <Screen>
      <EmptyState icon="tool" title={name} message="This screen is being built." />
    </Screen>
  );
}
