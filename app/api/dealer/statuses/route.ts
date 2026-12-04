import type { NextRequest } from "next/server";
import { apiError, dealerServerClient, requireDealerContext } from "@/lib/dealer/server";
import { checkedBuffer, videoDurationSeconds } from "@/lib/dealer/media";

const STATUS_MEDIA = ["image/jpeg","image/png","image/webp","video/mp4","video/webm","video/quicktime"] as const;
const MAX_STATUS_BYTES = 60 * 1024 * 1024;

function ownedPath(path: string, dealershipId: string) {
  return Boolean(path) && path.startsWith(`${dealershipId}/`) && !path.includes("..") && path.length < 500;
}

async function verifyStoredVideo(client: ReturnType<typeof dealerServerClient>, path: string) {
  const download = await client.storage.from("dealership-status-media").download(path);
  if (download.error || !download.data) throw download.error || new Error("Saved video could not be verified.");
  const bytes = Buffer.from(await download.data.arrayBuffer());
  const checked = checkedBuffer(bytes, String(download.data.type || "video/mp4"), STATUS_MEDIA, MAX_STATUS_BYTES);
  if (!checked.mime.startsWith("video/")) throw new Error("Saved media is not a video.");
  const measured = videoDurationSeconds(checked);
  if (!measured || measured > 60.5) throw new Error("Dealer Status videos can be up to 60 seconds and must contain readable duration metadata.");
  return measured;
}

export async function GET(request: NextRequest) {
  try {
    const client = dealerServerClient(request);
    await requireDealerContext(client);
    const { data, error } = await client.rpc("loadlink_dealer_status_list");
    if (error) throw error;
    return Response.json({ items: data || [] });
  } catch (error) { return apiError(error); }
}

export async function POST(request: NextRequest) {
  let uploadedPath = "";
  let createdLibraryId = "";
  try {
    const client = dealerServerClient(request);
    const context = await requireDealerContext(client);
    const body = await request.json();
    const action = String(body.action || "");
    if (["remove", "repost", "publish"].includes(action)) {
      const { data, error } = await client.rpc("loadlink_dealer_status_action", { p_action: action, p_status_id: String(body.status_id || "") });
      if (error) throw error;
      return Response.json(data || { ok: true });
    }

    const contentType = String(body.content_type || "");
    let mediaUrl: string | null = null;
    let mediaType: "image" | "video" | null = null;
    let duration: number | null = null;

    if (contentType === "photo" || contentType === "video") {
      if (body.storage_path) {
        const candidatePath = String(body.storage_path);
        if (!ownedPath(candidatePath, context.dealership_id)) throw new Error("Invalid Dealer media path.");
        uploadedPath = candidatePath;
        const download = await client.storage.from("dealership-status-media").download(uploadedPath);
        if (download.error || !download.data) throw download.error || new Error("Status media could not be verified.");
        const bytes = Buffer.from(await download.data.arrayBuffer());
        const checked = checkedBuffer(bytes, String(body.mime || download.data.type || ""), STATUS_MEDIA, MAX_STATUS_BYTES);
        mediaType = checked.mime.startsWith("video/") ? "video" : "image";
        if ((contentType === "video") !== (mediaType === "video")) throw new Error("The uploaded media does not match this Status type.");
        if (mediaType === "video") {
          const measured = videoDurationSeconds(checked);
          if (!measured || measured > 60.5) throw new Error("Dealer Status videos can be up to 60 seconds and must contain readable duration metadata.");
          duration = measured;
        }
        mediaUrl = client.storage.from("dealership-status-media").getPublicUrl(uploadedPath).data.publicUrl;
      } else if (body.media_library_id) {
        const { data: item, error: mediaError } = await client.from("dealership_media_library")
          .select("id,media_type,url,duration_seconds,storage_path")
          .eq("id", String(body.media_library_id)).eq("dealership_id", context.dealership_id).maybeSingle();
        if (mediaError) throw mediaError;
        if (!item) throw new Error("Saved Dealer media was not found.");
        mediaType = item.media_type === "video" ? "video" : "image";
        if ((contentType === "video") !== (mediaType === "video")) throw new Error("Choose saved media that matches this Status type.");
        duration = item.duration_seconds ? Number(item.duration_seconds) : null;
        if (mediaType === "video" && (!duration || duration > 60.5)) {
          const path = String(item.storage_path || "");
          if (!ownedPath(path, context.dealership_id)) throw new Error("This saved video needs to be uploaded again before it can be used.");
          duration = await verifyStoredVideo(client, path);
          const update = await client.from("dealership_media_library")
            .update({ duration_seconds: duration })
            .eq("id", item.id)
            .eq("dealership_id", context.dealership_id);
          if (update.error) throw update.error;
        }
        mediaUrl = String(item.url || "");
        if (!mediaUrl) throw new Error("Saved Dealer media is unavailable.");
      } else throw new Error("Choose media for this Status.");
    }

    if (uploadedPath && mediaUrl && mediaType) {
      const library = await client.from("dealership_media_library").insert({
        dealership_id: context.dealership_id,
        uploaded_by: context.user_id,
        media_type: mediaType,
        url: mediaUrl,
        storage_path: uploadedPath,
        source: "status",
        label: body.title || body.filename || null,
        duration_seconds: duration,
      }).select("id").single();
      if (library.error) throw library.error;
      createdLibraryId = String(library.data?.id || "");
      if (!createdLibraryId) throw new Error("Dealer media could not be saved.");
    }

    const payload = { ...body, media_url: mediaUrl, video_duration_seconds: duration };
    delete payload.storage_path;
    delete payload.mime;
    delete payload.filename;
    delete payload.media_library_id;
    const { data, error } = await client.rpc("loadlink_create_dealer_status", { p_payload: payload });
    if (error) throw error;

    return Response.json(data || { ok: true });
  } catch (error) {
    try {
      const client = dealerServerClient(request);
      if (createdLibraryId) await client.from("dealership_media_library").delete().eq("id", createdLibraryId);
      if (uploadedPath) await client.storage.from("dealership-status-media").remove([uploadedPath]);
    } catch {}
    return apiError(error);
  }
}
