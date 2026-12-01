import Link from "next/link";

export default function SensitiveInformationNotice({ biometric = false }: { biometric?: boolean }) {
  return <p className="mt-4 text-xs font-normal leading-5 text-inherit">
    {biometric
      ? "Your facial evidence is sensitive personal information. It is collected for identity and fraud checks and restricted to authorised review. "
      : "LoadLink processes your personal information for verification and fraud prevention under the Protection of Personal Information Act (POPIA). "}
    <Link href="/legal#privacy-policy" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">Privacy Policy (opens in a new tab)</Link>.
  </p>;
}
