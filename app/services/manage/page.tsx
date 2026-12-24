import { Suspense } from "react";
import ManageServices from "./ManageServices";
export const metadata = { title: "My service profile | LoadLink", robots: { index: false } };
export default function Page() {
  return (
    <Suspense fallback={<main className="min-h-screen" />}>
      <ManageServices />
    </Suspense>
  );
}
