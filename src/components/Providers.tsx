import React from "react";
import { BoxikProvider } from "@/lib/store";

export default function RootAppProviders({
  children,
}: {
  children: React.ReactNode;
}) {
  return <BoxikProvider>{children}</BoxikProvider>;
}
