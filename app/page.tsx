"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { signIn, signOut, useSession } from "next-auth/react";

type Staff = { email: string; name: string; department?: string; position?: string; gender?: string; photo?: string; status?: string };
type RequestItem = { id: string; fromEmail: string; fromName: string; toEmail: string; toName: string; status: string; createdAt?: string };
type Pair = { id: string; member1Name: string; member1Email: string; member2Name: string; member2Email: string; status: string };
type Data = { staff: Staff[]; incoming: RequestItem[]; outgoing: RequestItem[]; pairs: Pair[]; isAdmin?: boolean };

export default function Home() {
  const { data: session, status } = useSession();
  const [data, setData] = useState<Data>({ staff: [], incoming: [], outgoing: [], pairs: [] });
  const [busy, setBusy] = useState(false);
  const [loadedEmail, setLoadedEmail] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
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
    <p className="sub">ระบบจับคู่เพื่อนร่วมห้องพักสำหรับบุคลากร</p>
    <p style={{margin:"28px 0"}}>เข้าสู่ระบบด้วยบัญชี Google ของหน่วยงาน</p>
    <button className="btn" onClick={() => signIn("google")}>เข้าสู่ระบบด้วย Google</button>
  </section></main>;

  const filtered = data.staff.filter(p => p.email.toLowerCase() !== email.toLowerCase() && [p.name,p.department,p.position].join(" ").toLowerCase().includes(search.toLowerCase()));
  return <main className="shell">
    <header className="top"><div className="brand"><div className="logo">KU</div><div><h1>LLLdo KU Roommate</h1><div className="sub">ระบบจับคู่เพื่อนร่วมห้องพัก</div></div></div>
      <div className="row"><span className="sub">{session.user?.name || email}</span><button className="btn secondary" onClick={() => signOut()}>ออกจากระบบ</button></div>
    </header>
    {message && <div className="notice">{message}</div>}
    <section className="panel"><div className="row"><div><h2>ค้นหาเพื่อนร่วมห้อง</h2><div className="sub">เลือกบุคลากรที่ยังพร้อมจับคู่ แล้วส่งคำขอเพื่อรอการยืนยัน</div></div><button className="btn secondary" disabled={loading} onClick={refresh}>รีเฟรช</button></div>
      <input className="field" style={{marginTop:16,maxWidth:420}} placeholder="ค้นหาชื่อหรือหน่วยงาน..." value={search} onChange={e=>setSearch(e.target.value)}/>
      {loading && <p className="sub">กำลังดำเนินการ...</p>}
      <div className="grid" style={{marginTop:18}}>{filtered.map(p=><article className="person" key={p.email}>
        <Image className="avatar" src={p.photo || "/avatar.svg"} alt="" width={54} height={54} unoptimized />
        <div style={{flex:1,minWidth:0}}><h3>{p.name}</h3><p>{p.position || "บุคลากร"} · {p.department || "ไม่ระบุหน่วยงาน"}</p><p>{p.gender || ""}</p></div>
        <button className="btn" disabled={busy || p.status !== "available"} onClick={()=>act("request",{toEmail:p.email})}>{p.status === "available" ? "ขอจับคู่" : "ไม่ว่าง"}</button>
      </article>)}</div>
      {!filtered.length && <div className="empty">ไม่พบรายชื่อที่ตรงกับการค้นหา</div>}
    </section>
    <section className="grid">
      <div className="panel"><h2>คำขอที่ได้รับ</h2>{data.incoming.length ? data.incoming.map(r=><div key={r.id} className="person" style={{marginTop:10}}><div style={{flex:1}}><b>{r.fromName}</b><p>{r.fromEmail}</p><span className="status">รอการตอบรับ</span></div><div className="row"><button className="btn" disabled={busy} onClick={()=>act("accept",{requestId:r.id})}>ยืนยัน</button><button className="btn danger" disabled={busy} onClick={()=>act("reject",{requestId:r.id})}>ปฏิเสธ</button></div></div>) : <div className="empty">ยังไม่มีคำขอ</div>}</div>
      <div className="panel"><h2>คำขอที่ส่งไป</h2>{data.outgoing.length ? data.outgoing.map(r=><div key={r.id} className="person" style={{marginTop:10}}><div><b>{r.toName}</b><p>{r.toEmail}</p><span className="status">รอการตอบรับ</span></div><button className="btn danger" disabled={busy} onClick={()=>act("cancel",{requestId:r.id})}>ยกเลิก</button></div>) : <div className="empty">ยังไม่มีคำขอที่รออยู่</div>}</div>
    </section>
    <section className="panel"><h2>คู่พักที่ยืนยันแล้ว</h2>{data.pairs.length ? <div className="grid">{data.pairs.map(p=><div className="person" key={p.id}><div><b>{p.member1Name} + {p.member2Name}</b><p>{p.member1Email} / {p.member2Email}</p><span className="status">จับคู่สำเร็จ</span></div></div>)}</div> : <div className="empty">ยังไม่มีคู่พักที่ยืนยันแล้ว</div>}</section>
    {data.isAdmin && <AdminPanel act={act} busy={busy}/>}
    <footer className="sub" style={{textAlign:"center",padding:20}}>LLLdo KU Roommate · สำหรับบุคลากร</footer>
  </main>;
}

function AdminPanel({act,busy}:{act:(a:string,p?:Record<string,unknown>)=>Promise<void>;busy:boolean}) {
  const [name,setName]=useState(""); const [staffEmail,setStaffEmail]=useState(""); const [gender,setGender]=useState("หญิง"); const [department,setDepartment]=useState("");
  return <section className="panel"><h2>จัดการบุคลากร (ผู้ดูแลระบบ)</h2><div className="grid">
    <input className="field" placeholder="ชื่อ-นามสกุล" value={name} onChange={e=>setName(e.target.value)}/>
    <input className="field" placeholder="อีเมล Google" value={staffEmail} onChange={e=>setStaffEmail(e.target.value)}/>
    <input className="field" placeholder="หน่วยงาน" value={department} onChange={e=>setDepartment(e.target.value)}/>
    <select className="field" value={gender} onChange={e=>setGender(e.target.value)}><option>หญิง</option><option>ชาย</option><option>ไม่ระบุ</option></select>
  </div><button className="btn" style={{marginTop:12}} disabled={busy||!name||!staffEmail} onClick={async()=>{await act("adminAddStaff",{staff:{name,email:staffEmail,gender,department}});setName("");setStaffEmail("");setDepartment("");}}>เพิ่มบุคลากร</button></section>;
}
