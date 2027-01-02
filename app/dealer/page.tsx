"use client";

import "./dealer-native.css";
import "./dealer-studio.css";
import { Suspense } from "react";
import DealerWorkspace from "@/components/dealer/DealerWorkspace";
import DealerLoading from "@/components/dealer/DealerLoading";

export default function DealerPage() {
  return <Suspense fallback={<DealerLoading/>}><DealerWorkspace /></Suspense>;
}
