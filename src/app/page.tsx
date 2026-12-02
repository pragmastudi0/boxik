"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { BoxikIsotipo } from "@/components/brand/BoxikIcons";
import { useBoxik } from "@/lib/store";

export default function HomeRedirectPage() {
  const router = useRouter();
  const { ready, user } = useBoxik();

  useEffect(() => {
    if (!ready) return;
    router.replace(user ? "/hoy" : "/login");
  }, [ready, user, router]);

  return (
    <div
      className="min-h-screen flex items-center justify-center"
      style={{ backgroundColor: "#101418" }}
    >
      <BoxikIsotipo size={72} variant="negativo" />
    </div>
  );
}
