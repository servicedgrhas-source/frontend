import { Suspense } from "react";
import { Chargement } from "@/components/ui";
import { ImpressionListeBottin } from "./vue";

export default function Page() {
  return (
    <Suspense fallback={<Chargement />}>
      <ImpressionListeBottin />
    </Suspense>
  );
}
