// Bottom-of-portal promotional tips are retired. Keep the shared component as a safe no-op for legacy entry points.
type Portal = "jobs" | "contracts" | "vehicles" | "drivers" | "dealers";
export default function PortalFeatureCard(_props:{portal:Portal;darkMode?:boolean}) { return null; }
