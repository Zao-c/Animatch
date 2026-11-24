import crypto from "crypto";
import { NextResponse } from "next/server";
import COS from "cos-nodejs-sdk-v5";
import sharp from "sharp";
import { fromError, ok } from "@/lib/api-response";
import { requireCurrentUser } from "@/lib/auth-session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function badRequest(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: { code: "VALIDATION_ERROR", message } }, { status });
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireCurrentUser();
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return badRequest("请选择要上传的图片文件");
    }
    if (file.size === 0 || file.size > MAX_BYTES) {
      return badRequest("图片大小需在 5MB 以内");
    }
    if (file.type && !ALLOWED_TYPES.has(file.type)) {
      return badRequest("仅支持 PNG / JPG / WebP / GIF 图片");
    }

    const raw = Buffer.from(await file.arrayBuffer());
    const meta = await sharp(raw).metadata().catch(() => null);
    if (!meta || !meta.format) {
      return badRequest("无法解析图片内容，请更换图片");
    }

    let body: Buffer;
    let contentType: string;
    let ext: string;

    if (meta.format === "gif") {
      body = raw;
      contentType = "image/gif";
      ext = "gif";
    } else {
      body = await sharp(raw)
        .rotate()
        .resize({ width: 800, height: 1200, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 84 })
        .toBuffer();
      contentType = "image/webp";
      ext = "webp";
    }

    const secretId = process.env.COS_SECRET_ID?.trim();
    const secretKey = process.env.COS_SECRET_KEY?.trim();
    const bucket = process.env.COS_BUCKET?.trim();
    const region = process.env.COS_REGION?.trim();
    if (!secretId || !secretKey || !bucket || !region) {
      return badRequest("图片存储服务未配置", 500);
    }

    const prefix = (process.env.COS_COVER_PREFIX?.trim() || "animatch/covers").replace(/^\/+|\/+$/g, "");
    const hash = crypto.createHash("sha256").update(body).digest("hex").slice(0, 16);
    const safeCeremony = params.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
    const safeUser = user.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24);
    const key = `${prefix}/awards/${safeCeremony}/${safeUser}-${hash}.${ext}`;

    const cos = new COS({ SecretId: secretId, SecretKey: secretKey });
    const objectAcl = process.env.COS_OBJECT_ACL?.trim() || "public-read";

    await new Promise<void>((resolve, reject) => {
      const putParams: COS.PutObjectParams = {
        Bucket: bucket,
        Region: region,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: "public, max-age=31536000, immutable"
      };
      if (objectAcl && objectAcl.toLowerCase() !== "none") {
        putParams.ACL = objectAcl as COS.ObjectACL;
      }
      cos.putObject(putParams, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    const base =
      process.env.COS_PUBLIC_BASE_URL?.trim().replace(/\/+$/g, "") ||
      `https://${bucket}.cos.${region}.myqcloud.com`;
    const coverUrl = `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;

    return ok({ coverUrl });
  } catch (e) {
    return fromError(e);
  }
}
