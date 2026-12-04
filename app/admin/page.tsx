"use client";

import Link from "next/link";
import { useEffect, useState, type ChangeEvent, type FormEvent, type MouseEvent } from "react";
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
  confirmedPairs: ConfirmedPair[];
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
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [editingEmail, setEditingEmail] = useState("");
  const [name, setName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [department, setDepartment] = useState("");
  const [position, setPosition] = useState("");
  const [editingRosterId, setEditingRosterId] = useState("");
  const [importing, setImporting] = useState(false);
  const [adminPairMember1Id, setAdminPairMember1Id] = useState("");
  const [adminPairMember2Id, setAdminPairMember2Id] = useState("");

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
    setSelectedStaffId("");
    setEditingRosterId("");
    setEditingEmail("");
    setName("");
    setStaffEmail("");
    setDepartment("");
    setPosition("");
  }

  function selectStaff(staffId: string) {
    setSelectedStaffId(staffId);
    const staff = dashboard?.staff.find((person) => person.rosterId === staffId);
    if (!staff) {
      resetForm();
      return;
    }
    setEditingRosterId(staff.rosterId);
    setEditingEmail(staff.email);
    setStaffEmail(staff.email);
    setName(staff.name);
    setDepartment(staff.department || "");
    setPosition(staff.position || "");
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
      const pairSheet = workbook.addWorksheet("คู่พักที่ยืนยันแล้ว");
      pairSheet.columns = [
        { header: "ฝ่ายบุคลากร 1", key: "member1Department", width: 34 },
        { header: "ชื่อบุคลากร 1", key: "member1Name", width: 30 },
        { header: "อีเมลบุคลากร 1", key: "member1Email", width: 34 },
        { header: "ฝ่ายบุคลากร 2", key: "member2Department", width: 34 },
        { header: "ชื่อบุคลากร 2", key: "member2Name", width: 30 },
        { header: "อีเมลบุคลากร 2", key: "member2Email", width: 34 },
        { header: "วันที่ยืนยัน", key: "createdAt", width: 24 }
      ];
      pairSheet.addRows([...dashboard!.confirmedPairs]
        .sort((a, b) => a.member1Department.localeCompare(b.member1Department, "th"))
        .map((pair) => ({ ...pair, createdAt: pair.createdAt || "" })));
      pairSheet.views = [{ state: "frozen", ySplit: 1 }];
      pairSheet.autoFilter = "A1:G1";

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([new Uint8Array(buffer)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      });
      downloadFile(blob, "llldo-ku-confirmed-roommate-pairs.xlsx");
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

  async function assignPair() {
    const first = dashboard?.staff.find((staff) => staff.rosterId === adminPairMember1Id);
    const second = dashboard?.staff.find((staff) => staff.rosterId === adminPairMember2Id);
    if (!first || !second) return;
    if (!window.confirm(`ยืนยันจับคู่ ${first.name} กับ ${second.name} หรือไม่?`)) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await requestApi<ApiResult>("adminPairStaff", {
        member1RosterId: first.rosterId,
        member2RosterId: second.rosterId
      });
      setMessage(result.message || "จับคู่บุคลากรแล้ว");
      setAdminPairMember1Id("");
      setAdminPairMember2Id("");
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "จับคู่บุคลากรไม่สำเร็จ");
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
      if (editingRosterId === staff.rosterId || selectedStaffId === staff.rosterId) resetForm();
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ลบรายชื่อไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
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

  const staffGroups = [...new Set(dashboard.staff.map((staff) => staff.department || "ไม่ระบุฝ่าย"))]
    .sort((a, b) => a.localeCompare(b, "th"));
  const selectedStaff = dashboard.staff.find((staff) => staff.rosterId === selectedStaffId);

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
          <a className="admin-nav-link" href="#pair-assignment">จับคู่ให้บุคลากร</a>
          <a className="admin-nav-link" href="#staff-form">เพิ่มบุคลากร</a>
          <a className="admin-nav-link" href="#staff-list">รายชื่อบุคลากร</a>
          <a className="admin-nav-link" href="#confirmed-pairs">คู่ที่จับคู่แล้ว</a>
        </nav>
      </aside>
      <div className="admin-content">
    <section id="pair-assignment" className="panel no-print">
      <h2>จับคู่ให้บุคลากร</h2>
      <p className="sub">ผู้ดูแลสามารถจับคู่รายชื่อได้โดยตรง แม้บุคลากรยังไม่ได้เข้าสู่ระบบ</p>
      <div className="grid" style={{ marginTop: 16 }}>
        <label>บุคลากรคนที่ 1
          <select className="field" value={adminPairMember1Id} onChange={(event) => {
            const value = event.target.value;
            setAdminPairMember1Id(value);
            if (value && value === adminPairMember2Id) setAdminPairMember2Id("");
          }}>
            <option value="">เลือกบุคลากร</option>
            {staffGroups.map((group) => <optgroup key={group} label={group}>
              {dashboard.staff.filter((staff) => (staff.department || "ไม่ระบุฝ่าย") === group).map((staff) =>
                <option key={staff.rosterId} value={staff.rosterId}>{staff.name}{staff.active ? "" : " (ไม่เปิดใช้งาน)"}</option>
              )}
            </optgroup>)}
          </select>
        </label>
        <label>บุคลากรคนที่ 2
          <select className="field" value={adminPairMember2Id} onChange={(event) => setAdminPairMember2Id(event.target.value)}>
            <option value="">เลือกบุคลากร</option>
            {staffGroups.map((group) => <optgroup key={group} label={group}>
              {dashboard.staff.filter((staff) => (staff.department || "ไม่ระบุฝ่าย") === group && staff.rosterId !== adminPairMember1Id).map((staff) =>
                <option key={staff.rosterId} value={staff.rosterId}>{staff.name}{staff.active ? "" : " (ไม่เปิดใช้งาน)"}</option>
              )}
            </optgroup>)}
          </select>
        </label>
      </div>
      <button className="btn" style={{ marginTop: 14 }} disabled={busy || !adminPairMember1Id || !adminPairMember2Id} onClick={() => void assignPair()}>
        ยืนยันจับคู่
      </button>
    </section>

    <section id="staff-form" className="panel">
      <div className="row">
        <div><h2>{editingRosterId ? "แก้ไขข้อมูลบุคลากร" : "เพิ่มบุคลากร"}</h2><div className="sub">เพิ่มข้อมูลบุคลากร หรือแก้ไขชื่อ ฝ่าย และข้อมูลบัญชี</div></div>
        {editingRosterId && <button className="btn secondary" type="button" onClick={resetForm}>ยกเลิกการแก้ไข</button>}
      </div>
      <form onSubmit={saveStaff}>
        <div className="grid" style={{ marginTop: 16 }}>
          <input className="field" placeholder="ชื่อ-นามสกุล" value={name} onChange={(event) => setName(event.target.value)} required />
          <input className="field" type="email" placeholder="อีเมล Google (ถ้ามี)" value={staffEmail} onChange={(event) => setStaffEmail(event.target.value)} required={!editingRosterId} disabled={Boolean(editingEmail)} />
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
        </div>
      </div>
      <label className="staff-picker-label">เลือกบุคลากร
        <select className="field" style={{ marginTop: 8 }} value={selectedStaffId} onChange={(event) => selectStaff(event.target.value)}>
          <option value="">เลือกชื่อจากรายการ</option>
          {staffGroups.map((group) => <optgroup key={group} label={group}>
            {dashboard.staff.filter((staff) => (staff.department || "ไม่ระบุฝ่าย") === group).map((staff) =>
              <option key={staff.rosterId} value={staff.rosterId}>{staff.name}</option>
            )}
          </optgroup>)}
        </select>
      </label>
      {!dashboard.staff.length && <div className="empty">ยังไม่มีข้อมูลบุคลากร</div>}
      {selectedStaff && <article className="person staff-detail" style={{ marginTop: 16 }}>
        <div style={{ flex: 1 }}>
          <h3>{selectedStaff.name}</h3>
          <p>{selectedStaff.department || "ไม่ระบุฝ่าย"}{selectedStaff.position ? ` · ${selectedStaff.position}` : ""}</p>
          <p>{selectedStaff.email || "ยังไม่เชื่อมบัญชีอีเมล"}</p>
          <span className="status" style={selectedStaff.active ? undefined : { background: "#fff0ed", color: "#b63b2d" }}>
            {selectedStaff.active ? "ใช้งาน" : selectedStaff.complete ? "ปิดใช้งาน" : "ยังไม่เชื่อมบัญชี"}
          </span>
        </div>
        <div className="row no-print" style={{ justifyContent: "flex-start" }}>
          <button className="btn secondary" disabled={busy} onClick={() => {
            setEditingRosterId(selectedStaff.rosterId);
            setEditingEmail(selectedStaff.email);
            setStaffEmail(selectedStaff.email);
            setName(selectedStaff.name);
            setDepartment(selectedStaff.department || "");
            setPosition(selectedStaff.position || "");
            document.getElementById("staff-form")?.scrollIntoView({ behavior: "smooth" });
          }}>แก้ไข</button>
          <button className={`btn ${selectedStaff.active ? "danger" : "secondary"}`} disabled={busy || (!selectedStaff.complete && !selectedStaff.active)} onClick={() => void changeStaffStatus(selectedStaff)}>
            {selectedStaff.active ? "ปิดใช้งาน" : "เปิดใช้งาน"}
          </button>
          <button className="btn danger" disabled={busy} onClick={() => void deleteStaff(selectedStaff)}>ลบรายชื่อ</button>
        </div>
      </article>}
    </section>

    <section id="confirmed-pairs" className="panel">
      <div className="row no-print">
        <div><h2>รายชื่อบุคลากรที่จับคู่แล้ว</h2><div className="sub">ยืนยันการจับคู่แล้ว {dashboard.confirmedPairs.length} คู่</div></div>
        <div className="row">
          <button className="btn secondary" disabled={busy || !dashboard.confirmedPairs.length} onClick={() => void downloadExcel()}>ดาวน์โหลด Excel</button>
          <button className="btn secondary" disabled={busy || !dashboard.confirmedPairs.length} onClick={printPdf}>พิมพ์ / บันทึก PDF</button>
        </div>
      </div>
      <div id="print-report" className="pair-report">
        <header className="pair-report-header">
          <h1>รายงานการจับคู่เพื่อนร่วมห้อง</h1>
          <p>แสดงเฉพาะคู่ที่ยืนยันแล้ว · จำนวน {dashboard.confirmedPairs.length} คู่</p>
        </header>
        {dashboard.confirmedPairs.length ? <ol className="confirmed-pair-list">
          {[...dashboard.confirmedPairs]
            .sort((a, b) => a.member1Department.localeCompare(b.member1Department, "th") || a.member1Name.localeCompare(b.member1Name, "th"))
            .map((pair) => <li className="confirmed-pair-card" key={pair.id}>
              <div className="pair-card-title">
                <span>คู่พัก</span>
                <span>{pair.createdAt || "วันที่ยืนยันไม่ระบุ"}</span>
              </div>
              <div className="pair-members">
                <div className="pair-member">
                  <span className="pair-member-label">บุคลากรคนที่ 1</span>
                  <strong>{pair.member1Name}</strong>
                  <span>{pair.member1Department || "ไม่ระบุฝ่าย"}</span>
                  <span>{pair.member1Email || "ยังไม่เชื่อมบัญชีอีเมล"}</span>
                </div>
                <div className="pair-connector" aria-hidden="true">จับคู่กับ</div>
                <div className="pair-member">
                  <span className="pair-member-label">บุคลากรคนที่ 2</span>
                  <strong>{pair.member2Name}</strong>
                  <span>{pair.member2Department || "ไม่ระบุฝ่าย"}</span>
                  <span>{pair.member2Email || "ยังไม่เชื่อมบัญชีอีเมล"}</span>
                </div>
              </div>
              <div className="pair-card-actions no-print">
                <button className="btn danger" disabled={busy} onClick={() => void releasePair(pair)}>ยกเลิกคู่</button>
              </div>
            </li>)}
        </ol> : <div className="empty">ยังไม่มีบุคลากรที่ยืนยันการจับคู่</div>}
      </div>
    </section>
      </div>
    </div>
    {(busy || importing) && <LoadingOverlay label={importing ? "กำลังนำเข้ารายชื่อ..." : "กำลังบันทึกข้อมูล..."} />}
  </main>;
}

function downloadFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
