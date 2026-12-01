import Link from "next/link";
type Purpose = "verification" | "driver" | "listing" | "account" | "business";
const descriptions: Record<Purpose,string> = {
 verification: "identity verification and fraud prevention",
 driver: "managing your driver profile and reviewing your application",
 listing: "managing your listing and connecting you with interested users",
 account: "managing and securing your account",
 business: "managing your business information and requested services"
};
export default function SensitiveInformationNotice({ biometric = false, purpose = "verification" }: { biometric?: boolean; purpose?: Purpose }) {
 return <p className="mt-4 text-xs font-normal leading-5 text-inherit" data-loadlink-privacy-notice="true">
  {biometric ? "Your facial evidence is handled privately under the Protection of Personal Information Act, 2013 (POPIA), for identity checks. " : `Your personal information is handled under the Protection of Personal Information Act, 2013 (POPIA), for ${descriptions[purpose]}. `}
  <Link href="/legal#privacy-policy" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">Privacy Policy</Link>.
 </p>;
}
