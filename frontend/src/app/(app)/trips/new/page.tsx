"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { RequireMe } from "@/components/auth/require-me";
import { OnboardingNeeded, TripWizard } from "@/components/trip/wizard/trip-wizard";
import { SkeletonList } from "@/components/ui/misc";
import type { Me } from "@/hooks/use-me";
import { api, type Schemas } from "@/lib/api-client";

function Loader({ me }: { me: Me }) {
  const copy = useSearchParams().get("copy");
  const vehicles = useQuery({
    queryKey: ["vehicles"],
    queryFn: () => api<Schemas["Vehicle"][]>("me/vehicles"),
  });
  const template = useQuery({
    queryKey: ["trip", copy, me.id],
    queryFn: () => api<Schemas["TripDetail"]>(`trips/${encodeURIComponent(copy!)}`),
    enabled: Boolean(copy),
  });
  if (vehicles.isPending || (copy && template.isPending)) return <SkeletonList />;
  return <TripWizard me={me} vehicles={vehicles.data ?? []} template={template.data} />;
}

export default function NewTripPage() {
  return (
    <RequireMe>
      {(me) =>
        me.onboarded ? (
          <Suspense fallback={<SkeletonList />}>
            <Loader me={me} />
          </Suspense>
        ) : (
          <OnboardingNeeded />
        )
      }
    </RequireMe>
  );
}
