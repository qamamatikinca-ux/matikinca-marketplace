export function defaultListingCover(kind: string, group = "") {
  if (/equipment|plant|mobile unit/i.test(group)) return "/images/listing-covers/equipment.svg";
  if (kind==="contract") return "/images/listing-covers/contract.svg";
  if (kind==="job") return "/images/listing-covers/job.svg";
  if (kind==="driver") return "/images/listing-covers/driver.svg";
  return "/images/listing-covers/vehicle.svg";
}
