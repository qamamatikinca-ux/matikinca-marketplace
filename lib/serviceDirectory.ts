import { supabase } from "@/lib/supabaseClient";
import { serviceFilters, type ServiceProvider } from "@/lib/serviceProviders";

export async function findProviders({
  query = "",
  location = "",
  category = "",
  id = "",
  offset = 0,
  limit = 25,
  signal,
}: {
  query?: string;
  location?: string;
  category?: string;
  id?: string;
  offset?: number;
  limit?: number;
  signal?: AbortSignal;
} = {}) {
  const request = supabase.rpc("loadlink_service_directory", {
    ...serviceFilters(query, location),
    p_category: category || null,
    p_id: id || null,
    p_limit: limit,
    p_offset: offset,
  });
  if (signal) request.abortSignal(signal);
  const { data, error } = await request;
  if (error || !Array.isArray(data)) throw Error("Could not load providers. Please try again.");
  return data as ServiceProvider[];
}
