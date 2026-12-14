"use client";
import {usePathname} from "next/navigation";
import type {ReactNode} from "react";
export default function RecoveryChrome({children}:{children:ReactNode}){const path=usePathname();return path==="/reset-password"||path==="/auth/code-recovery"?null:<>{children}</>}
