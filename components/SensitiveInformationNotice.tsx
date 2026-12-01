import Link from "next/link";

export default function SensitiveInformationNotice({ biometric = false }: { biometric?: boolean }) {
  return <p className="mt-4 text-xs font-normal leading-5 text-inherit">
    {biometric
      ? "Your facial evidence is handled privately under the Protection of Personal Information Act (POPIA) for identity checks. "
      : "Your personal information is handled under the Protection of Personal Information Act, 2013 (POPIA), for verification and fraud prevention. "}
    <Link href="/legal#privacy-policy" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">Privacy Policy</Link>.
  </p>;
}
