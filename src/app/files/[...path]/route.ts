import { readFile } from "node:fs/promises";
import path from "node:path";
import { currentUser } from "@/lib/server/session";
import { OFFICE_ROLES, type Role } from "@/lib/data/types";

const UPLOADS = path.resolve(process.env.UPLOAD_DIR ?? "./uploads");
const TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".pdf": "application/pdf" };

/** Certificates are personal documents: office staff only, never a public URL. */
export async function GET(_: Request, ctx: RouteContext<"/files/[...path]">) {
  const user = await currentUser();
  if (!user || !OFFICE_ROLES.includes(user.role as Role)) return new Response("Ruxsat yoʻq", { status: 403 });
  const parts = (await ctx.params).path;
  const file = path.resolve(UPLOADS, ...parts);
  if (!file.startsWith(UPLOADS + path.sep)) return new Response("Topilmadi", { status: 404 });
  try {
    const body = await readFile(file);
    return new Response(body, { headers: { "Content-Type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "private, max-age=3600" } });
  } catch {
    return new Response("Fayl hali koʻchirilmagan", { status: 404 });
  }
}
