"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { signIn, signOut, useSession } from "next-auth/react";

type AdminStaff = {
  email: string;
  name: string;
  gender?: string;
  department?: string;
  position?: string;
  active: boolean;
};

type ApiResult = { error?: string; message?: string };
type DashboardData = ApiResult & {
  isAdmin: boolean;
  staff: AdminStaff[];
  stats: {
    totalStaff: number;
    inactiveStaff: number;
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
  const [gender, setGender] = useState("หญิง");
  const [department, setDepartment] = useState("");
  const [position, setPosition] = useState("");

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
    setEditingEmail("");
    setName("");
    setStaffEmail("");
    setGender("หญิง");
    setDepartment("");
    setPosition("");
  }

  async function saveStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await requestApi<ApiResult>("adminAddStaff", {
        staff: { name, email: staffEmail, gender, department, position }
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

  if (status === "loading" || (status === "authenticated" && loading)) {
    return <main className="shell"><div className="panel">กำลังโหลดแดชบอร์ด...</div></main>;
  }
  if (!session) {
    return <main className="shell"><section className="panel" style={{ maxWidth: 520, margin: "12vh auto", textAlign: "center", padding: 40 }}>
      <h1>แดชบอร์ดผู้ดูแล</h1>
      <p className="sub">กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแล</p>
      <button className="btn" onClick={() => signIn("google")}>เข้าสู่ระบบด้วย Google</button>
    </section></main>;
  }

  if (!dashboard) {
    return <main className="shell"><section className="panel">
      <div className="row"><h1>เข้าใช้งานแดชบอร์ดไม่ได้</h1><Link className="btn secondary" href="/">กลับหน้าหลัก</Link></div>
      <p className="notice">{message || "บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ"}</p>
    </section></main>;
  }

  const filteredStaff = dashboard.staff.filter((staff) =>
    [staff.name, staff.email, staff.department, staff.position].join(" ").toLowerCase().includes(search.toLowerCase())
  );

  return <main className="shell">
    <header className="top">
      <div className="brand"><div className="logo">KU</div><div><h1>แดชบอร์ดผู้ดูแล</h1><div className="sub">จัดการบุคลากรและภาพรวมระบบ</div></div></div>
      <div className="row">
        <Link className="btn secondary" href="/">กลับหน้าจับคู่</Link>
        <span className="sub">{session.user?.email}</span>
        <button className="btn secondary" onClick={() => signOut()}>ออกจากระบบ</button>
      </div>
    </header>

    {message && <div className="notice">{message}</div>}

    <section className="grid" aria-label="ภาพรวมระบบ">
      <article className="panel"><div className="sub">บุคลากรที่ใช้งาน</div><h2>{dashboard.stats.totalStaff}</h2></article>
      <article className="panel"><div className="sub">บุคลากรที่ปิดใช้งาน</div><h2>{dashboard.stats.inactiveStaff}</h2></article>
      <article className="panel"><div className="sub">คำขอที่รอการตอบรับ</div><h2>{dashboard.stats.pendingRequests}</h2></article>
      <article className="panel"><div className="sub">คู่พักที่ยืนยันแล้ว</div><h2>{dashboard.stats.activePairs}</h2></article>
    </section>

    <section className="panel">
      <div className="row">
        <div><h2>{editingEmail ? "แก้ไขข้อมูลบุคลากร" : "เพิ่มบุคลากร"}</h2><div className="sub">ใช้บัญชี Google ของบุคลากร</div></div>
        {editingEmail && <button className="btn secondary" type="button" onClick={resetForm}>ยกเลิกการแก้ไข</button>}
      </div>
      <form onSubmit={saveStaff}>
        <div className="grid" style={{ marginTop: 16 }}>
          <input className="field" placeholder="ชื่อ-นามสกุล" value={name} onChange={(event) => setName(event.target.value)} required />
          <input className="field" type="email" placeholder="อีเมล Google" value={staffEmail} onChange={(event) => setStaffEmail(event.target.value)} required disabled={Boolean(editingEmail)} />
          <input className="field" placeholder="หน่วยงาน" value={department} onChange={(event) => setDepartment(event.target.value)} />
          <input className="field" placeholder="ตำแหน่ง" value={position} onChange={(event) => setPosition(event.target.value)} />
          <select className="field" value={gender} onChange={(event) => setGender(event.target.value)}>
            <option>หญิง</option><option>ชาย</option><option>ไม่ระบุ</option>
          </select>
        </div>
        <button className="btn" style={{ marginTop: 12 }} disabled={busy}>
          {busy ? "กำลังบันทึก..." : editingEmail ? "บันทึกการแก้ไข" : "เพิ่มบุคลากร"}
        </button>
      </form>
    </section>

    <section className="panel">
      <div className="row">
        <div><h2>รายชื่อบุคลากร</h2><div className="sub">ทั้งหมด {dashboard.staff.length} ราย</div></div>
        <input className="field" style={{ maxWidth: 320 }} placeholder="ค้นหาชื่อ อีเมล หรือหน่วยงาน" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      <div style={{ overflowX: "auto", marginTop: 16 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
          <thead><tr>{["ชื่อ", "อีเมล", "หน่วยงาน", "ตำแหน่ง", "สถานะ", "จัดการ"].map((heading) =>
            <th key={heading} style={{ padding: 10, borderBottom: "1px solid var(--line)", whiteSpace: "nowrap" }}>{heading}</th>
          )}</tr></thead>
          <tbody>{filteredStaff.map((staff) => <tr key={staff.email}>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{staff.name}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{staff.email}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{staff.department || "—"}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>{staff.position || "—"}</td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}><span className="status" style={staff.active ? undefined : { background: "#fff0ed", color: "#b63b2d" }}>{staff.active ? "ใช้งาน" : "ปิดใช้งาน"}</span></td>
            <td style={{ padding: 10, borderBottom: "1px solid var(--line)" }}>
              <div className="row" style={{ justifyContent: "flex-start" }}>
                <button className="btn secondary" disabled={busy} onClick={() => {
                  setEditingEmail(staff.email);
                  setStaffEmail(staff.email);
                  setName(staff.name);
                  setGender(staff.gender || "ไม่ระบุ");
                  setDepartment(staff.department || "");
                  setPosition(staff.position || "");
                }}>แก้ไข</button>
                <button className={`btn ${staff.active ? "danger" : "secondary"}`} disabled={busy} onClick={() => void changeStaffStatus(staff)}>
                  {staff.active ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                </button>
              </div>
            </td>
          </tr>)}</tbody>
        </table>
        {!filteredStaff.length && <div className="empty">ไม่พบข้อมูลบุคลากร</div>}
      </div>
    </section>
  </main>;
}
