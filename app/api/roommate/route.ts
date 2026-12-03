import { NextResponse } from "next/server";
import { auth } from "@/auth";

export const runtime = "nodejs";

type Body = Record<string, unknown>;

function mapSnapshot(data: Record<string, any>) {
  const staff = Array.isArray(data.staff) ? data.staff.map((person: any) => ({
    email: person.email,
    name: person.name,
    gender: person.gender,
    department: person.department,
    position: person.position,
    photo: person.photoUrl || "",
    status: "available"
  })) : [];

  const incoming = Array.isArray(data.received) ? data.received.map((item: any) => ({
    id: item.id,
    fromEmail: item.requesterEmail,
    fromName: item.requesterName || item.requesterEmail,
    toEmail: item.targetEmail,
    toName: item.targetName || item.targetEmail,
    status: item.status,
    createdAt: item.createdAt
  })) : [];

  const outgoing = Array.isArray(data.sent) ? data.sent.map((item: any) => ({
    id: item.id,
    fromEmail: item.requesterEmail,
    fromName: item.requesterName || item.requesterEmail,
    toEmail: item.targetEmail,
    toName: item.targetName || item.targetEmail,
    status: item.status,
    createdAt: item.createdAt
  })) : [];

  const pair = data.pair && Array.isArray(data.pair.memberEmails)
    ? [{
        id: data.pair.id,
        member1Email: data.pair.memberEmails[0] || "",
        member1Name: data.pair.memberNames?.[0] || data.pair.memberEmails[0] || "",
        member2Email: data.pair.memberEmails[1] || "",
        member2Name: data.pair.memberNames?.[1] || data.pair.memberEmails[1] || "",
        status: "active"
      }]
    : [];

  return { staff, incoming, outgoing, pairs: pair, isAdmin: Boolean(data.isAdmin) };
}

export async function POST(request: Request) {
  const session = await auth();
  const actorEmail = session?.user?.email?.trim().toLowerCase();
  if (!actorEmail) {
    return NextResponse.json({ error: "กรุณาเข้าสู่ระบบก่อนใช้งาน" }, { status: 401 });
  }

  const endpoint = process.env.APPS_SCRIPT_URL;
  const apiKey = process.env.APPS_SCRIPT_API_SECRET;
  if (!endpoint || !apiKey) {
    return NextResponse.json(
      { error: "ยังไม่ได้ตั้งค่า APPS_SCRIPT_URL หรือ APPS_SCRIPT_API_SECRET ในระบบ" },
      { status: 500 }
    );
  }

  try {
    const body = await request.json() as Body;
    const requestedAction = String(body.action || "");
    const actions: Record<string, { action: string; fields?: Record<string, unknown> }> = {
      bootstrap: { action: "snapshot" },
      request: { action: "requestPair", fields: { targetEmail: body.toEmail } },
      accept: { action: "respondRequest", fields: { requestId: body.requestId, decision: "accept" } },
      reject: { action: "respondRequest", fields: { requestId: body.requestId, decision: "reject" } },
      cancel: { action: "cancelRequest", fields: { requestId: body.requestId } },
      adminAddStaff: { action: "addStaff", fields: { staff: body.staff, photoBase64: body.photoBase64, mimeType: body.mimeType } }
    };
    const mapped = actions[requestedAction];
    if (!mapped) {
      return NextResponse.json({ error: "ไม่รู้จักคำสั่งที่ร้องขอ" }, { status: 400 });
    }

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        apiKey,
        actorEmail,
        action: mapped.action,
        ...(mapped.fields || {})
      }),
      cache: "no-store",
      redirect: "follow"
    });

    const raw = await response.text();
    let data: Record<string, any>;
    try {
      data = JSON.parse(raw) as Record<string, any>;
    } catch {
      const contentType = response.headers.get("content-type") || "ไม่ระบุ";
      const hint = raw.replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim().slice(0, 180);
      throw new Error(
        `Google Apps Script ตอบกลับไม่ใช่ JSON (HTTP ${response.status}, ${contentType}) — ตรวจสอบว่า Deploy เป็น Web app, ตั้งค่า Who has access เป็น Anyone และใช้ URL ที่ลงท้ายด้วย /exec แล้วหรือยัง${hint ? ` | ${hint}` : ""}`
      );
    }
    if (!response.ok || data.ok === false) {
      return NextResponse.json(
        { error: data.error || "Google Apps Script ไม่สามารถดำเนินการได้" },
        { status: response.ok ? 400 : 502 }
      );
    }

    if (requestedAction === "bootstrap") {
      return NextResponse.json(mapSnapshot(data));
    }
    return NextResponse.json({ message: data.message || "ดำเนินการเรียบร้อย" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json(
      { error: message || "เชื่อมต่อระบบข้อมูลไม่สำเร็จ กรุณาลองใหม่" },
      { status: 502 }
    );
  }
}
