import type { NextRequest } from "next/server";
import { apiError, dealerServerClient, requireDealerContext } from "@/lib/dealer/server";
import { checkedBuffer } from "@/lib/dealer/media";

const BRAND_IMAGES = ["image/jpeg","image/png","image/webp"] as const;
function ownedPath(path: string, dealershipId: string) { return Boolean(path) && path.startsWith(`${dealershipId}/`) && !path.includes("..") && path.length < 500; }

export async function POST(request: NextRequest) {
  try {
    const client = dealerServerClient(request);
    const context = await requireDealerContext(client);
    if (!context.permissions.includes("showroom.write")) return Response.json({error:"Your role cannot edit the showroom."},{status:403});
    const body = await request.json();
    if (body.action === "media") {
      if(body.kind!=="cover"&&body.kind!=="logo")throw new Error("Invalid image type.");
      const kind=body.kind;
      const uploadedPath = String(body.storage_path || "");
      if (!ownedPath(uploadedPath, context.dealership_id)||!uploadedPath.startsWith(`${context.dealership_id}/${kind}/`)) throw new Error("Invalid Dealer branding path.");
      const download = await client.storage.from("dealership-assets").download(uploadedPath);
      if (download.error || !download.data) throw download.error || new Error("Brand image could not be verified.");
      checkedBuffer(Buffer.from(await download.data.arrayBuffer()), String(body.mime || ""), BRAND_IMAGES, 8 * 1024 * 1024);
      const url = client.storage.from("dealership-assets").getPublicUrl(uploadedPath).data.publicUrl;
      const { data, error } = await client.rpc("loadlink_dealer_brand_asset", { p_kind: kind, p_url: url, p_storage_path: uploadedPath });
      if (error) throw error;
      return Response.json({ profile: data });
    }
    if (body.action === "save") {
      const { data, error } = await client.rpc("loadlink_dealer_update_showroom", { p_payload: body });
      if (error) throw error;
      return Response.json({ profile: data });
    }
    throw new Error("Unsupported showroom action.");
  } catch (error) {
    return apiError(error);
  }
}
