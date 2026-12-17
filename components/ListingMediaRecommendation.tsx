export const LISTING_MEDIA_REQUIRED = "Upload at least one real photo or choose and apply a LoadLink illustration to continue.";
export function InformationIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="mt-0.5 shrink-0"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/></svg>;
}
export default function ListingMediaRecommendation() {
  return <div id="listing-media-recommendation" className="ll-media-recommendation flex items-start gap-2 px-1 py-2 text-xs leading-5">
    <InformationIcon/><div><strong>Real photos are highly recommended.</strong> Clear, relevant photos help operators understand your listing and respond with confidence. If you do not upload a photo, you must choose and apply a LoadLink illustration before continuing.</div>
  </div>;
}
