import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { ActivationForm } from "@/components/auth/ActivationForm";

export const metadata: Metadata = {
  title: "Activá tu cuenta · OpenDayCare",
};

type ActivateAccountPageProps = {
  searchParams: Promise<{ code?: string | string[] }>;
};

function normalizeCode(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw ?? "").trim().toUpperCase().slice(0, 5);
}

async function ActivationContent({
  searchParams,
}: {
  searchParams: ActivateAccountPageProps["searchParams"];
}) {
  // `searchParams` es dinámico: se lee dentro de <Suspense> para no bloquear
  // el shell de la página.
  await connection();

  const { code } = await searchParams;

  return <ActivationForm initialCode={normalizeCode(code)} />;
}

export default function ActivateAccountPage({
  searchParams,
}: ActivateAccountPageProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas-soft p-6 sm:p-10">
      <Suspense
        fallback={
          <div className="w-full max-w-[440px] text-[15px] text-muted">
            Cargando…
          </div>
        }
      >
        <ActivationContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
