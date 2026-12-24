import { Suspense } from "react";
import Directory from "./Directory";

export const metadata = {
  title: "Service providers | LoadLink",
  description: "Find transport services in South Africa or list your business on LoadLink.",
};

export default function ServicesPage() {
  return (
    <Suspense fallback={<main className="min-h-screen" />}>
      <Directory />
    </Suspense>
  );
}
