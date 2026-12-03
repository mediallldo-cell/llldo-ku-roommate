import { NextResponse } from "next/server";
import { auth } from "@/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "กรุณาเข้าสู่ระบบก่อนใช้งาน" }, { status: 401 });
  }
  const endpoint = process.env.APPS_SCRIPT_URL;
  if (!endpoint) {
    return NextResponse.json({ error: "ยังไม่ได้ตั้งค่า APPS_SCRIPT_URL" }, { status: 500 });
  }
  try {
    const body = await request.json();
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        ...body,
        actor: {
          email: session.user.email,
          name: session.user.name ?? "",
          image: session.user.image ?? ""
        }
      }),
      cache: "no-store"
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.ok ? 200 : 502 });
  } catch {
    return NextResponse.json({ error: "เชื่อมต่อระบบข้อมูลไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
  }
}
