"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { signIn, signOut, useSession } from "next-auth/react";

type Staff = { email: string; name: string; department?: string; position?: string; gender?: string; photo?: string; status?: string };
type RequestItem = { id: string; fromEmail: string; fromName: string; toEmail: string; toName: string; status: string; createdAt?: string };
type Pair = { id: string; member1Name: string; member1Email: string; member2Name: string; member2Email: string; status: string };
type RosterEntry = { rosterId: string; name: string; department: string; position?: string; claimed: boolean; isMe: boolean };
type Data = {
  staff: Staff[];
  incoming: RequestItem[];
  outgoing: RequestItem[];
  pairs: Pair[];
  roster: RosterEntry[];
  profile?: Staff | null;
  profileLinked?: boolean;
  registered?: boolean;
  isAdmin?: boolean;
};

export default function Home() {
  const { data: session, status } = useSession();
  const [data, setData] = useState<Data>({ staff: [], incoming: [], outgoing: [], pairs: [], roster: [] });
  const [busy, setBusy] = useState(false);
  const [loadedEmail, setLoadedEmail] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [rosterSearch, setRosterSearch] = useState("");
  const [selectedRosterId, setSelectedRosterId] = useState("");
  const [gender, setGender] = useState("");
  const email = session?.user?.email ?? "";
  const loading = busy || Boolean(email && loadedEmail !== email);

  const api = useCallback(async (action: string, payload: Record<string, unknown> = {}) => {
    const response = await fetch("/api/roommate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...payload }) });
    const result = await response.json();
    if (!response.ok || result.error) throw new Error(result.error || "เกิดข้อผิดพลาด");
    return result;
  }, []);
  const refresh = useCallback(async () => {
    if (!email) return;
    setBusy(true);
    try { const result = await api("bootstrap"); setData(result); }
    catch (e) { setMessage(e instanceof Error ? e.message : "โหลดข้อมูลไม่สำเร็จ"); }
    finally { setBusy(false); }
  }, [api, email]);
  async function act(action: string, payload: Record<string, unknown> = {}) {
    setBusy(true); setMessage("");
    try { const result = await api(action, payload); setMessage(result.message || "ดำเนินการเรียบร้อย"); await refresh(); }
    catch (e) { setMessage(e instanceof Error ? e.message : "ดำเนินการไม่สำเร็จ"); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    if (!email) return;
    let active = true;
    async function load() {
      try {
        const result = await api("bootstrap");
        if (active) setData(result);
      } catch (e) {
        if (active) setMessage(e instanceof Error ? e.message : "โหลดข้อมูลไม่สำเร็จ");
      } finally {
        if (active) setLoadedEmail(email);
      }
    }
    void load();
    return () => { active = false; };
  }, [api, email]);

  if (status === "loading") return <main className="shell"><div className="panel">กำลังตรวจสอบบัญชี...</div></main>;
  if (!session) return <main className="shell"><section className="panel" style={{maxWidth:520,margin:"12vh auto",textAlign:"center",padding:40}}>
    <div className="logo" style={{margin:"0 auto 18px"}}>KU</div><h1>LLLdo KU Roommate</h1>
    <p className="sub">ระบบจับคู่เพื่อนร่วมห้องพัก</p>
    <p style={{margin:"28px 0"}}>เข้าสู่ระบบด้วยบัญชี Google ที่ได้รับอนุญาต</p>
    <div className="row" style={{justifyContent:"center"}}>
      <button className="btn" onClick={() => signIn("google")}>เข้าสู่ระบบด้วย Google</button>
      <Link className="btn secondary" href="/admin">Admin</Link>
    </div>
  </section></main>;

  const filtered = data.staff.filter(p => p.email.toLowerCase() !== email.toLowerCase() && [p.name,p.department,p.position].join(" ").toLowerCase().includes(search.toLowerCase()));
  const filteredRoster = data.roster.filter(person =>
    [person.name, person.department, person.position].join(" ").toLowerCase().includes(rosterSearch.toLowerCase())
  );
  const departments = [...new Set(filteredRoster.map(person => person.department))].sort((a, b) => a.localeCompare(b, "th"));
  const selectedRoster = data.roster.find(person => person.rosterId === selectedRosterId);
  return <main className="shell">
    <header className="top"><div className="brand"><div className="logo">KU</div><div><h1>LLLdo KU Roommate</h1><div className="sub">ระบบจับคู่เพื่อนร่วมห้องพัก</div></div></div>
      <div className="row"><span className="sub">{session.user?.name || email}</span>{data.isAdmin && <Link className="btn secondary" href="/admin">Admin</Link>}<button className="btn secondary" onClick={() => signOut()}>ออกจากระบบ</button></div>
    </header>
    {message && <div className="notice">{message}</div>}
    {!data.registered && <section className="panel">
      <h2>ยืนยันชื่อในทะเบียน</h2>
      {data.profileLinked
        ? <p className="notice">บัญชีนี้เชื่อมกับรายชื่อแล้วแต่ยังไม่พร้อมใช้งาน กรุณาติดต่อผู้ดูแลระบบ</p>
        : <>
          <p className="sub">เลือกชื่อตัวเองจากรายชื่อ แล้วระบบจะบันทึกอีเมล Google ที่เข้าสู่ระบบให้อัตโนมัติ</p>
          <p>บัญชีที่ใช้: <b>{email}</b></p>
          {selectedRoster && <p className="status">ชื่อที่เลือก: {selectedRoster.name} · {selectedRoster.department}</p>}
          <div className="row" style={{justifyContent:"flex-start",marginTop:12}}>
            <label className="sub" htmlFor="gender">กลุ่มเพศ</label>
            <select id="gender" className="field" style={{maxWidth:180}} value={gender} onChange={event=>setGender(event.target.value)}>
              <option value="">เลือกกลุ่มเพศ</option><option>หญิง</option><option>ชาย</option><option>ไม่ระบุ</option>
            </select>
            <button className="btn" disabled={busy || !selectedRoster || selectedRoster.claimed || !gender}
              onClick={()=>act("claimRosterEntry",{rosterId:selectedRoster?.rosterId,gender})}>
              ยืนยันชื่อนี้
            </button>
          </div>
          <p className="sub" style={{marginTop:10}}>ระบบจะเชื่อมบัญชีได้เมื่อชื่อบัญชี Google ตรงกับชื่อที่เลือก หากไม่ตรง โปรดติดต่อผู้ดูแล</p>
        </>}
    </section>}

    {data.registered && <>
      <section className="panel"><div className="row"><div><h2>ค้นหาเพื่อนร่วมห้อง</h2><div className="sub">เลือกคนที่ยังพร้อมจับคู่ แล้วส่งคำขอเพื่อรอการยืนยัน</div></div><button className="btn secondary" disabled={loading} onClick={refresh}>รีเฟรช</button></div>
        <input className="field" style={{marginTop:16,maxWidth:420}} placeholder="ค้นหาชื่อหรือฝ่าย..." value={search} onChange={e=>setSearch(e.target.value)}/>
        {loading && <p className="sub">กำลังดำเนินการ...</p>}
        <div className="grid" style={{marginTop:18}}>{filtered.map(p=><article className="person" key={p.email}>
          <Image className="avatar" src={p.photo || "/avatar.svg"} alt="" width={54} height={54} unoptimized />
          <div style={{flex:1,minWidth:0}}><h3>{p.name}</h3><p>{p.position || "บุคลากร"} · {p.department || "ไม่ระบุฝ่าย"}</p><p>{p.gender || ""}</p></div>
          <button className="btn" disabled={busy || p.status !== "available"} onClick={()=>act("request",{toEmail:p.email})}>{p.status === "available" ? "ขอจับคู่" : "ไม่ว่าง"}</button>
        </article>)}</div>
        {!filtered.length && <div className="empty">ไม่พบรายชื่อที่ตรงกับการค้นหา</div>}
      </section>
      <section className="grid">
        <div className="panel"><h2>คำขอที่ได้รับ</h2>{data.incoming.length ? data.incoming.map(r=><div key={r.id} className="person" style={{marginTop:10}}><div style={{flex:1}}><b>{r.fromName}</b><p>{r.fromEmail}</p><span className="status">รอการตอบรับ</span></div><div className="row"><button className="btn" disabled={busy} onClick={()=>act("accept",{requestId:r.id})}>ยืนยัน</button><button className="btn danger" disabled={busy} onClick={()=>act("reject",{requestId:r.id})}>ปฏิเสธ</button></div></div>) : <div className="empty">ยังไม่มีคำขอ</div>}</div>
        <div className="panel"><h2>คำขอที่ส่งไป</h2>{data.outgoing.length ? data.outgoing.map(r=><div key={r.id} className="person" style={{marginTop:10}}><div><b>{r.toName}</b><p>{r.toEmail}</p><span className="status">รอการตอบรับ</span></div><button className="btn danger" disabled={busy} onClick={()=>act("cancel",{requestId:r.id})}>ยกเลิก</button></div>) : <div className="empty">ยังไม่มีคำขอที่รออยู่</div>}</div>
      </section>
      <section className="panel"><h2>คู่พักที่ยืนยันแล้ว</h2>{data.pairs.length ? <div className="grid">{data.pairs.map(p=><div className="person" key={p.id}><div><b>{p.member1Name} + {p.member2Name}</b><p>{p.member1Email} / {p.member2Email}</p><span className="status">จับคู่สำเร็จ</span></div></div>)}</div> : <div className="empty">ยังไม่มีคู่พักที่ยืนยันแล้ว</div>}</section>
    </>}

    <section className="panel">
      <div className="row"><div><h2>รายชื่อทั้งหมด แยกตามฝ่าย</h2><div className="sub">{data.roster.length} รายชื่อ</div></div>
        <input className="field" style={{maxWidth:360}} placeholder="ค้นหาชื่อหรือตามฝ่าย..." value={rosterSearch} onChange={event=>setRosterSearch(event.target.value)}/>
      </div>
      {departments.length ? departments.map(department=><section className="roster-group" key={department}>
        <h3>{department} · {filteredRoster.filter(person=>person.department===department).length} คน</h3>
        <div className="roster-list">{filteredRoster.filter(person=>person.department===department).map(person=><article className="roster-person" key={person.rosterId}>
          <div><b>{person.name}</b><p>{person.position || ""}</p></div>
          {!data.registered && !data.profileLinked && !person.claimed
            ? <button className="btn secondary" disabled={busy} onClick={()=>setSelectedRosterId(person.rosterId)}>{selectedRosterId===person.rosterId?"เลือกแล้ว":"นี่คือฉัน"}</button>
            : <span className="status">{person.isMe?"คุณ":person.claimed?"ลงทะเบียนแล้ว":"ยังไม่ลงทะเบียน"}</span>}
        </article>)}</div>
      </section>) : <div className="empty">{data.roster.length ? "ไม่พบรายชื่อที่ตรงกับการค้นหา" : "ยังไม่มีรายชื่อ กรุณาให้ผู้ดูแลนำเข้ารายชื่อจากหน้า Admin"}</div>}
    </section>
    <footer className="sub" style={{textAlign:"center",padding:20}}>LLLdo KU Roommate</footer>
  </main>;
}
