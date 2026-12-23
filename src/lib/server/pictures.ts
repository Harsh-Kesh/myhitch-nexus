// Server-only. The pictures people may upload for a profile or a channel.
import "server-only";

export const PICTURE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const MAX_PICTURE_BYTES = 5 * 1024 * 1024;

export function pictureProblem(file: File): string | null {
  if (!PICTURE_TYPES[file.type]) return "Use a JPG, PNG or WebP picture.";
  if (file.size > MAX_PICTURE_BYTES) return "Use a picture under 5 MB.";
  return null;
}

/** Whether an address is a picture this channel uploaded here, rather than one from anywhere else. */
export function isChannelPicture(url: string, channelId: string): boolean {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return Boolean(base) && url.startsWith(`${base!.replace(/\/$/, "")}/storage/v1/object/public/thumbnails/${channelId}/`);
}
