"use client";

import Link from "next/link";
import { Fragment, useEffect, useState, type ChangeEvent, type FormEvent, type MouseEvent } from "react";
import { signIn, signOut, useSession } from "next-auth/react";
import ExcelJS from "exceljs";
import { playUiSound } from "@/lib/ui-sound";
import LoadingOverlay from "@/components/LoadingOverlay";

type AdminStaff = {
  email: string;
  name: string;
  department?: string;
  position?: string;
  rosterId: string;
  active: boolean;
  complete: boolean;
};

type ApiResult = { error?: string; message?: string };
type PairRequest = {
  id: string;
  requesterEmail: string;
  requesterName: string;
  requesterDepartment: string;
  targetEmail: string;
  targetName: string;
  targetDepartment: string;
  status: string;
  createdAt?: string;
};
type ConfirmedPair = {
  id: string;
  member1Email: string;
  member1Name: string;
  member1Department: string;
  member2Email: string;
  member2Name: string;
  member2Department: string;
  createdAt?: string;
};
type DashboardData = ApiResult & {
  isAdmin: boolean;
  staff: AdminStaff[];
  requests: PairRequest[];
  confirmedPairs: ConfirmedPair[];
  stats: {
    totalStaff: number;
    inactiveStaff: number;
    incompleteStaff: number;
    pendingRequests: number;
    activePairs: number;
  };
};

async function requestApi<T extends ApiResult>(action: string, payload: Record<string, unknown> = {}) {
  const response = await fetch("/api/roommate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...payload })
  });
  const result = await response.json() as T;
  if (!response.ok || result.error) throw new Error(result.error || "เกิดข้อผิดพลาด");
  return result;
}

export default function AdminPage() {
  const { data: session, status } = useSession();
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [editingEmail, setEditingEmail] = useState("");
  const [name, setName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [department, setDepartment] = useState("");
  const [position, setPosition] = useState("");
  const [editingRosterId, setEditingRosterId] = useState("");
  const [importing, setImporting] = useState(false);
  const [previewRequesterId, setPreviewRequesterId] = useState("");
  const [previewPartnerId, setPreviewPartnerId] = useState("");
  const [showPairPreview, setShowPairPreview] = useState(false);

  function handleButtonSound(event: MouseEvent<HTMLElement>) {
    if (event.target instanceof Element && event.target.closest("button, a.btn, a.admin-nav-link")) playUiSound();
  }

  function handleSelectSound(event: ChangeEvent<HTMLElement>) {
    if (event.target instanceof HTMLSelectElement) playUiSound();
  }

  async function loadDashboard() {
    const result = await requestApi<DashboardData>("adminDashboard");
    if (!result.isAdmin) throw new Error("บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ");
    setDashboard(result);
  }

  useEffect(() => {
    if (status !== "authenticated") return;
    let active = true;
    async function load() {
      try {
        const result = await requestApi<DashboardData>("adminDashboard");
        if (!result.isAdmin) throw new Error("บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ");
        if (active) setDashboard(result);
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "โหลดข้อมูลผู้ดูแลไม่สำเร็จ");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [status]);

  function resetForm() {
    setEditingRosterId("");
    setEditingEmail("");
    setName("");
    setStaffEmail("");
    setDepartment("");
    setPosition("");
  }

  async function saveStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await requestApi<ApiResult>("adminAddStaff", {
        staff: { name, email: staffEmail, department, position, rosterId: editingRosterId }
      });
      setMessage(result.message || "บันทึกข้อมูลบุคลากรแล้ว");
      resetForm();
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "บันทึกข้อมูลไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function importSeminarRoster() {
    if (!window.confirm("นำเข้ารายชื่อและฝ่ายจากเว็บสัมมนา? ผู้ใช้งานจะเลือกชื่อตัวเองและเชื่อมบัญชีจากหน้าแรก")) return;
    setImporting(true);
    setMessage("");
    try {
      const result = await requestApi<ApiResult>("adminImportSeminarRoster");
      setMessage(result.message || "นำเข้ารายชื่อจากเว็บสัมมนาแล้ว");
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "นำเข้ารายชื่อไม่สำเร็จ");
    } finally {
      setImporting(false);
    }
  }

  async function downloadExcel() {
    setBusy(true);
    try {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = session?.user?.email || "LLLdo KU Roommate";
    workbook.created = new Date();

    const requestSheet = workbook.addWorksheet("คำขอจับคู่");
    requestSheet.columns = [
      { header: "ฝ่ายผู้ส่ง", key: "requesterDepartment", width: 30 },
      { header: "ผู้ส่งคำขอ", key: "requesterName", width: 28 },
      { header: "อีเมลผู้ส่ง", key: "requesterEmail", width: 32 },
      { header: "ฝ่ายผู้รับ", key: "targetDepartment", width: 30 },
      { header: "ผู้รับคำขอ", key: "targetName", width: 28 },
      { header: "อีเมลผู้รับ", key: "targetEmail", width: 32 },
      { header: "สถานะ", key: "status", width: 18 },
      { header: "วันที่", key: "createdAt", width: 24 }
    ];
    requestSheet.addRows([...dashboard!.requests]
      .sort((a, b) => a.requesterDepartment.localeCompare(b.requesterDepartment, "th"))
      .map((request) => ({
        ...request,
        status: requestStatusLabel(request.status),
        createdAt: request.createdAt || ""
      })));
    requestSheet.views = [{ state: "frozen", ySplit: 1 }];
    requestSheet.autoFilter = "A1:H1";

    const pairSheet = workbook.addWorksheet("คู่พักยืนยัน");
    pairSheet.columns = [
      { header: "ฝ่าย 1", key: "member1Department", width: 30 },
      { header: "สมาชิก 1", key: "member1Name", width: 28 },
      { header: "อีเมล 1", key: "member1Email", width: 32 },
      { header: "ฝ่าย 2", key: "member2Department", width: 30 },
      { header: "สมาชิก 2", key: "member2Name", width: 28 },
      { header: "อีเมล 2", key: "member2Email", width: 32 },
      { header: "วันที่ยืนยัน", key: "createdAt", width: 24 }
    ];
    pairSheet.addRows([...dashboard!.confirmedPairs]
      .sort((a, b) => a.member1Department.localeCompare(b.member1Department, "th"))
      .map((pair) => ({ ...pair, createdAt: pair.createdAt || "" })));
    pairSheet.views = [{ state: "frozen", ySplit: 1 }];
    pairSheet.autoFilter = "A1:G1";

    const staffSheet = workbook.addWorksheet("รายชื่อบุคลากร");
    staffSheet.columns = [
      { header: "ชื่อ", key: "name", width: 28 },
      { header: "อีเมล", key: "email", width: 32 },
      { header: "ฝ่าย", key: "department", width: 34 },
      { header: "ตำแหน่ง", key: "position", width: 32 },
      { header: "สถานะ", key: "active", width: 18 }
    ];
    staffSheet.addRows(dashboard!.staff.map((staff) => ({
      ...staff,
      active: staff.active ? "ใช้งาน" : "ปิดใช้งาน"
    })));
    staffSheet.views = [{ state: "frozen", ySplit: 1 }];
    staffSheet.autoFilter = "A1:E1";

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([new Uint8Array(buffer)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    downloadFile(blob, "llldo-ku-roommate-report.xlsx");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "สร้างไฟล์ Excel ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  function printPdf() {
    setBusy(true);
    window.setTimeout(() => {
      try {
        window.print();
      } finally {
        setBusy(false);
      }
    }, 80);
  }

  async function releasePair(pair: ConfirmedPair) {
    if (!window.confirm(`ยืนยันยกเลิกคู่ ${pair.member1Name} และ ${pair.member2Name} หรือไม่? ทั้งสองคนจะสามารถเลือกคู่ใหม่ได้`)) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await requestApi<ApiResult>("adminReleasePair", { pairId: pair.id });
      setMessage(result.message || "ยกเลิกคู่พักแล้ว");
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ยกเลิกคู่พักไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function changeStaffStatus(staff: AdminStaff) {
    const active = !staff.active;
    if (!active && !window.confirm(`ยืนยันปิดใช้งาน ${staff.name} หรือไม่?`)) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await requestApi<ApiResult>("adminSetStaffStatus", { email: staff.email, active });
      setMessage(result.message || "เปลี่ยนสถานะบุคลากรแล้ว");
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "เปลี่ยนสถานะไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function deleteStaff(staff: AdminStaff) {
    if (!window.confirm(`ยืนยันลบ ${staff.name} หรือไม่? ระบบจะลบคำขอและคู่พักที่เกี่ยวข้องด้วย และไม่สามารถกู้คืนได้`)) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await requestApi<ApiResult>("adminDeleteStaff", { rosterId: staff.rosterId });
      setMessage(result.message || "ลบรายชื่อและข้อมูลที่เกี่ยวข้องแล้ว");
      if (editingRosterId === staff.rosterId) resetForm();
      if (previewRequesterId === staff.rosterId || previewPartnerId === staff.rosterId) {
        setPreviewRequesterId("");
        setPreviewPartnerId("");
        setShowPairPreview(false);
      }
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ลบรายชื่อไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  function clearPairPreview() {
    setPreviewRequesterId("");
    setPreviewPartnerId("");
    setShowPairPreview(false);
  }

  if (status === "loading" || (status === "authenticated" && loading)) {
    return <main className="shell" onClickCapture={handleButtonSound} onChangeCapture={handleSelectSound}><LoadingOverlay label="กำลังโหลดแดชบอร์ด..." /></main>;
  }
  if (!session) {
    return <main className="shell" onClickCapture={handleButtonSound} onChangeCapture={handleSelectSound}><section className="panel" style={{ maxWidth: 520, margin: "12vh auto", textAlign: "center", padding: 40 }}>
      <h1>แดชบอร์ดผู้ดูแล</h1>
      <p className="notice">สำหรับบุคลากร มก. เท่านั้น กรุณาใช้ Mail KU-Google (@ku.th)</p>
      <button className="btn" onClick={() => { setBusy(true); void signIn("google"); }}>เข้าสู่ระบบด้วย Mail KU-Google</button>
    </section>{busy && <LoadingOverlay label="กำลังเข้าสู่ระบบ..." />}</main>;
  }

  if (!dashboard) {
    return <main className="shell" onClickCapture={handleButtonSound} onChangeCapture={handleSelectSound}><section className="panel">
      <div className="row"><h1>เข้าใช้งานแดชบอร์ดไม่ได้</h1><Link className="btn secondary" href="/">กลับหน้าหลัก</Link></div>
      <p className="notice">{message || "บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ"}</p>
    </section></main>;
  }

  const filteredStaff = dashboard.staff.filter((staff) =>
    [staff.name, staff.email, staff.department, staff.position].join(" ").toLowerCase().includes(search.toLowerCase())
  );
  const staffGroups = [...new Set(filteredStaff.map((staff) => staff.department || "ไม่ระบุฝ่าย"))]
    .sort((a, b) => a.localeCompare(b, "th"));
  const previewRequester = dashboard.staff.find((staff) => staff.rosterId === previewRequesterId);
  const previewPartner = dashboard.staff.find((staff) => staff.rosterId === previewPartnerId);

  return <main className="shell" onClickCapture={handleButtonSound} onChangeCapture={handleSelectSound}>
    <header className="top">
      <div className="brand"><div className="logo">KU</div><div><h1>แดชบอร์ดผู้ดูแล</h1><div className="sub">จัดการรายชื่อและข้อมูลการจับคู่</div></div></div>
      <div className="row">
        <Link className="btn secondary" href="/">กลับหน้าจับคู่</Link>
        <span className="sub">{session.user?.email}</span>
        <button className="btn secondary" onClick={() => { setBusy(true); void signOut(); }}>ออกจากระบบ</button>
      </div>
    </header>

    {message && <div className="notice">{message}</div>}

    <div className="admin-layout">
      <aside className="admin-sidebar">
        <nav aria-label="เมนูผู้ดูแล">
          <a className="admin-nav-link" href="#pair-preview">ทดลองเลือกคู่</a>
          <a className="admin-nav-link" href="#staff-form">เพิ่มบุคลากร</a>
          <a className="admin-nav-link" href="#staff-list">รายชื่อบุคลากร</a>
          <a className="admin-nav-link" href="#confirmed-pairs">คู่ที่จับคู่แล้ว</a>
          <a className="admin-nav-link" href="#print-report">รายงาน</a>
        </nav>
      </aside>
      <div className="admin-content">
    <section id="pair-preview" className="panel no-print">
      <div>
        <h2>ทดลองเลือกคู่</h2>
        <p className="sub">เลือกชื่อใดก็ได้เพื่อดูตัวอย่างหน้าจอ การทดลองนี้ไม่บันทึกข้อมูลและไม่ส่งอีเมล</p>
      </div>
      <div className="grid" style={{ marginTop: 16 }}>
        <label>ขั้นตอนที่ 1 · ผู้เริ่มรายการ
          <select className="field" value={previewRequesterId} onChange={(event) => {
            setPreviewRequesterId(event.target.value);
            if (event.target.value === previewPartnerId) setPreviewPartnerId("");
            setShowPairPreview(false);
          }}>
            <option value="">เลือกชื่อ</option>
            {dashboard.staff.map((staff) => <option key={staff.rosterId} value={staff.rosterId}>
              {staff.name} — {staff.department || "ไม่ระบุฝ่าย"}{staff.active ? "" : " (ยังไม่พร้อมใช้งาน)"}
            </option>)}
          </select>
        </label>
        <label>ขั้นตอนที่ 2 · ผู้ที่ต้องการจับคู่ด้วย
          <select className="field" value={previewPartnerId} disabled={!previewRequesterId} onChange={(event) => {
            setPreviewPartnerId(event.target.value);
            setShowPairPreview(false);
          }}>
            <option value="">เลือกชื่อ</option>
            {dashboard.staff.filter((staff) => staff.rosterId !== previewRequesterId).map((staff) => <option key={staff.rosterId} value={staff.rosterId}>
              {staff.name} — {staff.department || "ไม่ระบุฝ่าย"}{staff.active ? "" : " (ยังไม่พร้อมใช้งาน)"}
            </option>)}
          </select>
        </label>
      </div>
      <div className="row" style={{ justifyContent: "flex-start", marginTop: 14 }}>
        <button className="btn" disabled={!previewRequester || !previewPartner} onClick={() => setShowPairPreview(true)}>ยืนยันดูตัวอย่าง</button>
        <button className="btn danger" onClick={clearPairPreview}>ยกเลิก</button>
      </div>
      {showPairPreview && previewRequester && previewPartner && <div className="person" style={{ marginTop: 14 }}>
        <div>
          <b>{previewRequester.name} → {previewPartner.name}</b>
          <p>{previewRequester.department || "ไม่ระบุฝ่าย"} · {previewPartner.department || "ไม่ระบุฝ่าย"}</p>
          <span className="status">ตัวอย่างเท่านั้น · ไม่มีการบันทึกหรือส่งคำขอจริง</span>
        </div>
      </div>}
    </section>

    <section id="staff-form" className="panel">
      <div className="row">
        <div><h2>{editingRosterId ? "แก้ไขข้อมูลบุคลากร" : "เพิ่มบุคลากร"}</h2><div className="sub">กรอกอีเมลและชื่อเพื่อเปิดใช้บัญชีสำหรับจับคู่</div></div>
        {editingRosterId && <button className="btn secondary" type="button" onClick={resetForm}>ยกเลิกการแก้ไข</button>}
      </div>
      <form onSubmit={saveStaff}>
        <div className="grid" style={{ marginTop: 16 }}>
          <input className="field" placeholder="ชื่อ-นามสกุล" value={name} onChange={(event) => setName(event.target.value)} required />
          <input className="field" type="email" placeholder="อีเมล Google" value={staffEmail} onChange={(event) => setStaffEmail(event.target.value)} required disabled={Boolean(editingEmail)} />
          <input className="field" placeholder="ฝ่าย" value={department} onChange={(event) => setDepartment(event.target.value)} />
          <input className="field" placeholder="ตำแหน่ง" value={position} onChange={(event) => setPosition(event.target.value)} />
        </div>
        <button className="btn" style={{ marginTop: 12 }} disabled={busy}>
          {busy ? "กำลังบันทึก..." : editingRosterId ? "บันทึกการแก้ไข" : "เพิ่มบุคลากร"}
        </button>
      </form>
    </section>

    <section id="staff-list" className="panel">
      <div className="row">
        <div><h2>รายชื่อบุคลากร</h2><div className="sub">ทั้งหมด {dashboard.staff.length} ราย</div></div>
        <div className="row no-print">
          <button className="btn secondary" disabled={importing} onClick={() => void importSeminarRoster()}>{importing ? "กำลังนำเข้า..." : "นำเข้ารายชื่อจากเว็บสัมมนา"}</button>
          <button className="btn secondary" onClick={() => void downloadExcel()}>ดาวน์โหลด Excel</button>
          <button className="btn secondary" onClick={printPdf}>พิมพ์ / บันทึก PDF</button>
          <input className="field" style={{ maxWidth: 320 }} placeholder="ค้นหาชื่อ อีเมล หรือฝ่าย" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
      </div>
      <div style={{ overflowX: "auto", marginTop: 16 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
          <thead><tr>{["ชื่อ", "อีเมล", "ฝ่าย", "ตำแหน่ง", "สถานะ", "จัดการ"].map((heading) =>
            <th key={heading} style={{ padding: 10, borderBottom: "1px solid var(--line)", whiteSpace: "nowrap" }}>{heading}</th>
          )}</tr></thead>
          <tbody>{staffGroups.map((departmentName) => {
            const group = filteredStaff.filter((staff) => (staff.department || "ไม่ระบุฝ่าย") === departmentName);
            return <Fragment key={departmentName}>
              <tr><th colSpan={6} style={{ padding: 10, textAlign: "left", background: "var(--mint)" }}>{departmentName} ({group.length})</th></tr>
              {group.map((staff) => <tr key={staff.rosterId}>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{staff.name}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{staff.email || "รอระบุอีเมล"}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{staff.department || "—"}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{staff.position || "—"}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}><span className="status" style={staff.active ? undefined : { background: "#fff0ed", color: "#b63b2d" }}>{staff.active ? "ใช้งาน" : staff.complete ? "ปิดใช้งาน" : "ยังไม่เชื่อมบัญชี"}</span></td>
            <td className="no-print" style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>
              <div className="row" style={{ justifyContent: "flex-start" }}>
                <button className="btn secondary" disabled={busy} onClick={() => {
                  setEditingRosterId(staff.rosterId);
                  setEditingEmail(staff.email);
                  setStaffEmail(staff.email);
                  setName(staff.name);
                  setDepartment(staff.department || "");
                  setPosition(staff.position || "");
                }}>แก้ไข</button>
                <button className={`btn ${staff.active ? "danger" : "secondary"}`} disabled={busy || (!staff.complete && !staff.active)} onClick={() => void changeStaffStatus(staff)}>
                  {staff.active ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                </button>
                <button className="btn danger" disabled={busy} onClick={() => void deleteStaff(staff)}>ลบ</button>
              </div>
            </td>
              </tr>)}
            </Fragment>;
          })}</tbody>
        </table>
        {!filteredStaff.length && <div className="empty">ไม่พบข้อมูลบุคลากร</div>}
      </div>
    </section>

    <section id="confirmed-pairs" className="panel">
      <div className="row">
        <div><h2>รายชื่อบุคลากรที่จับคู่แล้ว</h2><div className="sub">ยืนยันการจับคู่แล้ว {dashboard.confirmedPairs.length} คู่</div></div>
      </div>
      {dashboard.confirmedPairs.length ? <div style={{ overflowX: "auto", marginTop: 16 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
          <thead><tr>{["ฝ่ายคนที่ 1", "บุคลากรคนที่ 1", "อีเมล", "ฝ่ายคนที่ 2", "บุคลากรคนที่ 2", "อีเมล", "วันที่ยืนยัน", "จัดการ"].map((heading) =>
            <th key={heading} style={{ padding: 10, borderBottom: "1px solid var(--line)", whiteSpace: "nowrap" }}>{heading}</th>
          )}</tr></thead>
          <tbody>{dashboard.confirmedPairs.map((pair) => <tr key={pair.id}>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{pair.member1Department || "—"}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{pair.member1Name}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{pair.member1Email}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{pair.member2Department || "—"}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{pair.member2Name}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{pair.member2Email}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{pair.createdAt || "—"}</td>
            <td className="no-print" style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>
              <button className="btn danger" disabled={busy} onClick={() => void releasePair(pair)}>ยกเลิกคู่</button>
            </td>
          </tr>)}</tbody>
        </table>
      </div> : <div className="empty">ยังไม่มีบุคลากรที่ยืนยันการจับคู่</div>}
    </section>

    <section id="print-report">
      <h1>รายงานการจับคู่เพื่อนร่วมห้อง</h1>
      <p>จัดกลุ่มตามฝ่ายของผู้ส่งคำขอ · รวมคำขอทุกสถานะและคู่ที่ยืนยันแล้ว</p>
      <h2>คำขอจับคู่</h2>
      <table>
        <thead><tr><th>ฝ่ายผู้ส่ง</th><th>ผู้ส่งคำขอ</th><th>ฝ่ายผู้รับ</th><th>ผู้รับคำขอ</th><th>สถานะ</th><th>วันที่</th></tr></thead>
        <tbody>{[...dashboard.requests]
          .sort((a, b) => a.requesterDepartment.localeCompare(b.requesterDepartment, "th"))
          .map((request) => <tr key={request.id}>
            <td>{request.requesterDepartment || "—"}</td><td>{request.requesterName}</td>
            <td>{request.targetDepartment || "—"}</td><td>{request.targetName}</td>
            <td>{requestStatusLabel(request.status)}</td><td>{request.createdAt || "—"}</td>
          </tr>)}
        </tbody>
      </table>
      <h2>คู่พักที่ยืนยันแล้ว</h2>
      <table>
        <thead><tr><th>ฝ่าย</th><th>สมาชิก 1</th><th>ฝ่าย</th><th>สมาชิก 2</th><th>วันที่ยืนยัน</th></tr></thead>
        <tbody>{[...dashboard.confirmedPairs].sort((a, b) => a.member1Department.localeCompare(b.member1Department, "th")).map((pair) => <tr key={pair.id}>
          <td>{pair.member1Department || "—"}</td><td>{pair.member1Name}</td>
          <td>{pair.member2Department || "—"}</td><td>{pair.member2Name}</td><td>{pair.createdAt || "—"}</td>
        </tr>)}</tbody>
      </table>
    </section>
      </div>
    </div>
    {(busy || importing) && <LoadingOverlay label={importing ? "กำลังนำเข้ารายชื่อ..." : "กำลังบันทึกข้อมูล..."} />}
  </main>;
}

function requestStatusLabel(status: string) {
  const labels: Record<string, string> = {
    pending: "รอตอบรับ",
    accepted: "ยืนยันแล้ว",
    pair_cancelled: "ยกเลิกคู่แล้ว",
    rejected: "ปฏิเสธ",
    cancelled: "ยกเลิก"
  };
  return labels[status] || status;
}

function downloadFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
