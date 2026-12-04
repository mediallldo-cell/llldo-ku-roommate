import { NextResponse } from "next/server";
import { auth } from "@/auth";

export const runtime = "nodejs";

type Body = Record<string, unknown>;

type AppsScriptStaff = {
  email: string;
  name: string;
  department?: string;
  position?: string;
  photoUrl?: string;
  rosterId?: string;
  sourceId?: string;
  active?: boolean;
  complete?: boolean;
};

type AppsScriptRequest = {
  id: string;
  requesterEmail: string;
  requesterName?: string;
  targetEmail: string;
  targetName?: string;
  status: string;
  createdAt?: string;
};

type AppsScriptRosterEntry = {
  rosterId: string;
  name: string;
  department: string;
  position?: string;
  claimed: boolean;
  isMe: boolean;
  available: boolean;
};

type AppsScriptResponse = {
  ok?: boolean;
  error?: string;
  message?: string;
  staff?: Array<AppsScriptStaff & { active?: boolean }>;
  received?: AppsScriptRequest[];
  sent?: AppsScriptRequest[];
  pair?: { id: string; memberEmails?: string[]; memberNames?: string[] } | null;
  me?: AppsScriptStaff | null;
  roster?: AppsScriptRosterEntry[];
  profileLinked?: boolean;
  registered?: boolean;
  stats?: { totalStaff: number; inactiveStaff: number; pendingRequests: number; activePairs: number };
  requests?: Array<Record<string, unknown>>;
  confirmedPairs?: Array<Record<string, unknown>>;
  imported?: number;
  skipped?: number;
  isAdmin?: boolean;
};

type SeminarRosterRecord = { sourceId: string; name: string; department: string; position: string };
const SEMINAR_SITE = "https://seminar-llldo2026.ai.studio/";

function readRosterStringField(objectSource: string, key: string) {
  const match = objectSource.match(new RegExp(`(?:^|,)${key}:("(?:\\\\.|[^"\\\\])*")`));
  return match ? String(JSON.parse(match[1])) : "";
}

async function fetchSeminarRoster(): Promise<SeminarRosterRecord[]> {
  const siteResponse = await fetch(SEMINAR_SITE, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!siteResponse.ok || new URL(siteResponse.url).origin !== new URL(SEMINAR_SITE).origin) {
    throw new Error("เปิดเว็บรายชื่อสัมมนาไม่ได้");
  }
  const html = await siteResponse.text();
  const scriptPath = html.match(/<script\b[^>]*\bsrc=["']([^"']+\.js(?:\?[^"']*)?)["'][^>]*>/i)?.[1];
  if (!scriptPath) throw new Error("หาไฟล์รายชื่อจากเว็บสัมมนาไม่พบ");
  const scriptUrl = new URL(scriptPath, SEMINAR_SITE);
  if (scriptUrl.origin !== new URL(SEMINAR_SITE).origin) {
    throw new Error("แหล่งรายชื่อไม่ตรงกับเว็บสัมมนาที่กำหนด");
  }
  const scriptResponse = await fetch(scriptUrl, { cache: "no-store", signal: AbortSignal.timeout(20000) });
  if (!scriptResponse.ok || new URL(scriptResponse.url).origin !== scriptUrl.origin) {
    throw new Error("ดาวน์โหลดรายการบุคลากรจากเว็บสัมมนาไม่สำเร็จ");
  }
  const bundle = await scriptResponse.text();
  if (bundle.length > 5_000_000) throw new Error("ไฟล์รายชื่อจากเว็บสัมมนามีขนาดใหญ่เกินกำหนด");

  const marker = bundle.indexOf("BC=[");
  if (marker < 0) throw new Error("รูปแบบรายชื่อบนเว็บสัมมนาเปลี่ยนไป กรุณาลองใหม่ภายหลัง");
  const start = marker + 3;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;
  for (let index = start; index < bundle.length; index++) {
    const character = bundle[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === "\"") inString = false;
      continue;
    }
    if (character === "\"") inString = true;
    else if (character === "[") depth++;
    else if (character === "]" && --depth === 0) {
      end = index + 1;
      break;
    }
  }
  if (end < 0) throw new Error("อ่านรายการรายชื่อจากเว็บสัมมนาไม่สำเร็จ");

  const roster = [...bundle.slice(start, end).matchAll(/\{([^{}]*)\}/g)]
    .map(([, objectSource]) => ({
      sourceId: readRosterStringField(objectSource, "id"),
      name: readRosterStringField(objectSource, "name"),
      department: readRosterStringField(objectSource, "department"),
      position: readRosterStringField(objectSource, "position")
    }))
    .filter((record) => record.sourceId && record.name && record.department);
  if (!roster.length || roster.length > 500) {
    throw new Error("ไม่พบรายชื่อที่นำเข้าได้ หรือจำนวนรายชื่อเกินกำหนด");
  }
  return roster;
}

function mapSnapshot(data: AppsScriptResponse) {
  const staff = Array.isArray(data.staff) ? data.staff.map((person) => ({
    email: person.email,
    name: person.name,
    department: person.department,
    position: person.position,
    photo: person.photoUrl || "",
    status: "available"
  })) : [];

  const incoming = Array.isArray(data.received) ? data.received.map((item) => ({
    id: item.id,
    fromEmail: item.requesterEmail,
    fromName: item.requesterName || item.requesterEmail,
    toEmail: item.targetEmail,
    toName: item.targetName || item.targetEmail,
    status: item.status,
    createdAt: item.createdAt
  })) : [];

  const outgoing = Array.isArray(data.sent) ? data.sent.map((item) => ({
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

  const roster = Array.isArray(data.roster) ? data.roster : [];
  return {
    staff,
    incoming,
    outgoing,
    pairs: pair,
    roster,
    profile: data.me || null,
    profileLinked: Boolean(data.profileLinked),
    registered: Boolean(data.registered),
    isAdmin: Boolean(data.isAdmin)
  };
}

export async function POST(request: Request) {
  const session = await auth();
  const actorEmail = session?.user?.email?.trim().toLowerCase();
  if (!session || !actorEmail) {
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
      request: { action: "requestPair", fields: { targetRosterId: body.rosterId } },
      accept: { action: "respondRequest", fields: { requestId: body.requestId, decision: "accept" } },
      releasePair: { action: "releasePair", fields: { pairId: body.pairId } },
      selectSelf: { action: "selectSelf", fields: { rosterId: body.rosterId } },
      reject: { action: "respondRequest", fields: { requestId: body.requestId, decision: "reject" } },
      cancel: { action: "cancelRequest", fields: { requestId: body.requestId } },
      adminAddStaff: { action: "addStaff", fields: { staff: body.staff, photoBase64: body.photoBase64, mimeType: body.mimeType } },
      adminDashboard: { action: "adminDashboard" },
      adminSetStaffStatus: { action: "setStaffStatus", fields: { email: body.email, active: body.active } },
      adminDeleteStaff: { action: "deleteStaff", fields: { rosterId: body.rosterId } },
      adminPairStaff: {
        action: "adminPairStaff",
        fields: { member1RosterId: body.member1RosterId, member2RosterId: body.member2RosterId }
      },
      adminReleasePair: { action: "releasePairAdmin", fields: { pairId: body.pairId } },
      adminImportSeminarRoster: { action: "importSeminarRoster" }
    };
    const mapped = actions[requestedAction];
    if (!mapped) {
      return NextResponse.json({ error: "ไม่รู้จักคำสั่งที่ร้องขอ" }, { status: 400 });
    }

    if (requestedAction === "adminImportSeminarRoster") {
      const permissionResponse = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ apiKey, actorEmail, action: "adminDashboard" }),
        cache: "no-store",
        redirect: "follow"
      });
      const permission = await permissionResponse.json() as AppsScriptResponse;
      if (!permissionResponse.ok || permission.ok === false) {
        return NextResponse.json(
          { error: permission.error || "ตรวจสอบสิทธิ์ผู้ดูแลระบบไม่สำเร็จ" },
          { status: permissionResponse.ok ? 403 : 502 }
        );
      }
      if (permission.isAdmin !== true) {
        return NextResponse.json({ error: "เฉพาะผู้ดูแลระบบเท่านั้นที่นำเข้ารายชื่อได้" }, { status: 403 });
      }
    }

    const mappedFields = requestedAction === "adminImportSeminarRoster"
      ? { roster: await fetchSeminarRoster() }
      : mapped.fields || {};
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        apiKey,
        actorEmail,
        action: mapped.action,
        ...mappedFields
      }),
      cache: "no-store",
      redirect: "follow"
    });

    const data = await response.json() as AppsScriptResponse;
    if (!response.ok || data.ok === false) {
      return NextResponse.json(
        { error: data.error || "Google Apps Script ไม่สามารถดำเนินการได้" },
        { status: response.ok ? 400 : 502 }
      );
    }

    if (requestedAction === "bootstrap") {
      return NextResponse.json(mapSnapshot(data));
    }
    if (requestedAction === "adminDashboard") {
      return NextResponse.json(data);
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
