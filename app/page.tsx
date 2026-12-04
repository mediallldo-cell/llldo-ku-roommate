"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ChangeEvent, type MouseEvent } from "react";
import { signIn, signOut, useSession } from "next-auth/react";
import { playUiSound } from "@/lib/ui-sound";
import LoadingOverlay from "@/components/LoadingOverlay";

type Staff = { email: string; name: string; department?: string; position?: string; photo?: string; status?: string };
type RequestItem = { id: string; fromEmail: string; fromName: string; toEmail: string; toName: string; status: string; createdAt?: string };
type Pair = { id: string; member1Name: string; member1Email: string; member2Name: string; member2Email: string; status: string };
type RosterEntry = { rosterId: string; name: string; department: string; position?: string; claimed: boolean; isMe: boolean; available: boolean };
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
  const [selfDepartment, setSelfDepartment] = useState("");
  const [selectedRosterId, setSelectedRosterId] = useState("");
  const [partnerDepartment, setPartnerDepartment] = useState("");
  const [selectedPartnerRosterId, setSelectedPartnerRosterId] = useState("");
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
  async function act(action: string, payload: Record<string, unknown> = {}): Promise<boolean> {
    setBusy(true); setMessage("");
    try {
      const result = await api(action, payload);
      setMessage(result.message || "ดำเนินการเรียบร้อย");
      setData(await api("bootstrap"));
      return true;
    }
    catch (e) { setMessage(e instanceof Error ? e.message : "ดำเนินการไม่สำเร็จ"); return false; }
    finally { setBusy(false); }
  }
  function handleButtonSound(event: MouseEvent<HTMLElement>) {
    if (event.target instanceof Element && event.target.closest("button, a.btn")) playUiSound();
  }
  function handleSelectSound(event: ChangeEvent<HTMLElement>) {
    if (event.target instanceof HTMLSelectElement) playUiSound();
  }
  async function confirmSelf() {
    if (!selectedRosterId) return;
    if (await act("selectSelf", { rosterId: selectedRosterId })) {
      setSelectedRosterId("");
      setSelfDepartment("");
    }
  }
  async function confirmPairRequest() {
    if (!selectedPartnerRosterId) return;
    if (await act("request", { rosterId: selectedPartnerRosterId })) {
      setSelectedPartnerRosterId("");
      setPartnerDepartment("");
    }
  }
  async function releasePair(pairId: string) {
    if (!window.confirm("ยืนยันเปลี่ยนคู่หรือไม่? คู่ปัจจุบันจะสิ้นสุด และทั้งสองคนสามารถเลือกคู่ใหม่ได้")) return;
    await act("releasePair", { pairId });
  }
  async function beginSignIn() {
    setBusy(true);
    await signIn("google");
  }
  async function beginSignOut() {
    setBusy(true);
    await signOut();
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

  if (status === "loading") return <main className="shell" onClickCapture={handleButtonSound} onChangeCapture={handleSelectSound}><LoadingOverlay label="กำลังตรวจสอบบัญชี..." /></main>;
  if (!session) return <main className="shell" onClickCapture={handleButtonSound} onChangeCapture={handleSelectSound}><section className="panel" style={{maxWidth:520,margin:"12vh auto",textAlign:"center",padding:40}}>
    <div className="logo" style={{margin:"0 auto 18px"}}>KU</div><h1>LLLdo KU Roommate</h1>
    <p className="sub">ระบบจับคู่เพื่อนร่วมห้องพัก</p>
    <p className="notice" style={{margin:"22px 0"}}>สำหรับบุคลากร มก. เท่านั้น กรุณาใช้ Mail KU-Google (@ku.th)</p>
    <div className="row" style={{justifyContent:"center"}}>
      <button className="btn" onClick={() => void beginSignIn()}>เข้าสู่ระบบด้วย Mail KU-Google</button>
      <Link className="btn secondary" href="/admin">Admin</Link>
    </div>
  </section>{busy && <LoadingOverlay label="กำลังเข้าสู่ระบบ..." />}</main>;

  const availableRoster = data.roster.filter(person => !person.claimed);
  const selfDepartments = [...new Set(availableRoster.map(person => person.department))].sort((a, b) => a.localeCompare(b, "th"));
  const selfOptions = availableRoster.filter(person => person.department === selfDepartment);
  const selectedSelf = data.roster.find(person => person.rosterId === selectedRosterId);
  const availablePartners = data.roster.filter(person => person.available && !person.isMe);
  const partnerDepartments = [...new Set(availablePartners.map(person => person.department))].sort((a, b) => a.localeCompare(b, "th"));
  const partnerOptions = availablePartners.filter(person => person.department === partnerDepartment);
  const selectedPartner = availablePartners.find(person => person.rosterId === selectedPartnerRosterId);
  return <main className="shell" onClickCapture={handleButtonSound} onChangeCapture={handleSelectSound}>
    <header id="home" className="top"><div className="brand"><div className="logo">KU</div><div><h1>LLLdo KU Roommate</h1><div className="sub">ระบบจับคู่เพื่อนร่วมห้องพัก</div></div></div>
      <div className="row"><span className="sub">{session.user?.name || email}</span>{data.isAdmin && <Link className="btn secondary" href="/admin">Admin</Link>}<button className="btn secondary" onClick={() => void beginSignOut()}>ออกจากระบบ</button></div>
    </header>
    {message && <div className="notice">{message}</div>}
    <p className="notice">ระบบนี้สำหรับบุคลากร มก. เท่านั้น กรุณาใช้ Mail KU-Google (@ku.th)</p>
    {!data.registered && <section className="panel">
      <h2>ขั้นตอนที่ 1 — เลือกชื่อของคุณ</h2>
      {data.profileLinked
        ? <p className="notice">บัญชีนี้เชื่อมกับรายชื่อแล้วแต่ยังไม่พร้อมใช้งาน กรุณาติดต่อผู้ดูแลระบบ</p>
        : <>
          <p className="sub">เลือกฝ่ายและชื่อของคุณเพื่อเชื่อมกับอีเมล Google ที่เข้าสู่ระบบ</p>
          <p>บัญชีที่ใช้: <b>{email}</b></p>
          {!data.roster.length && <p className="notice">ยังไม่มีรายชื่อ กรุณาให้ผู้ดูแลนำเข้ารายชื่อจากหน้า Admin</p>}
          <div className="grid">
            <label>ฝ่าย
              <select className="field" value={selfDepartment} onChange={event => {
                setSelfDepartment(event.target.value);
                setSelectedRosterId("");
              }}>
                <option value="">เลือกฝ่าย</option>
                {selfDepartments.map(department => <option key={department}>{department}</option>)}
              </select>
            </label>
            <label>ชื่อของคุณ
              <select className="field" value={selectedRosterId} disabled={!selfDepartment} onChange={event => setSelectedRosterId(event.target.value)}>
                <option value="">เลือกชื่อ</option>
                {selfOptions.map(person => <option key={person.rosterId} value={person.rosterId}>{person.name}</option>)}
              </select>
            </label>
          </div>
          {selectedSelf && <p className="status" style={{display:"inline-block",marginTop:14}}>คุณเลือก: {selectedSelf.name} · {selectedSelf.department}</p>}
          <div className="row" style={{justifyContent:"flex-start",marginTop:14}}>
            <button className="btn" disabled={busy || !selectedSelf} onClick={() => void confirmSelf()}>ยืนยันเลือกชื่อนี้</button>
            <button className="btn danger" disabled={busy} onClick={() => {
              setSelectedRosterId("");
              setSelfDepartment("");
            }}>ยกเลิก</button>
          </div>
        </>}
    </section>}

    {data.registered && <section className="panel">
      <div className="row">
        <div>
          <h2>{data.incoming.length ? "มีคำขอจับคู่ถึงคุณ" : data.pairs.length ? "จับคู่สำเร็จ" : data.outgoing.length ? "ส่งคำขอแล้ว" : "ขั้นตอนที่ 2 — เลือกเพื่อนร่วมห้อง"}</h2>
          <div className="sub">
            {data.incoming.length
              ? "ตรวจสอบคำขอ แล้วเลือกยืนยันจับคู่หรือยกเลิกคำขอ"
              : data.pairs.length
                ? "คุณมีคู่พักที่ยืนยันแล้ว"
                : data.outgoing.length
                  ? "รออีกฝ่ายตอบรับ คุณสามารถยกเลิกคำขอได้"
                  : "เลือกฝ่ายและชื่อจากรายชื่อที่ยังว่าง ชื่อตนเองจะไม่แสดงในตัวเลือก"}
          </div>
        </div>
        <div className="row">
          {!data.incoming.length && !data.pairs.length && !data.outgoing.length &&
            <button className="btn secondary" disabled={loading} onClick={refresh}>รีเฟรช</button>}
          <Link className="btn secondary" href="/#home">กลับหน้าแรก</Link>
        </div>
      </div>
      {loading && <p className="sub">กำลังดำเนินการ...</p>}
      {!loading && data.incoming.length > 0 && data.incoming.map(request => <article key={request.id} className="person" style={{marginTop:14}}>
        <div style={{flex:1}}><b>{request.fromName}</b><p>{request.fromEmail}</p><span className="status">รอการตอบรับ</span></div>
        <div className="row">
          <button className="btn" disabled={busy} onClick={() => void act("accept",{requestId:request.id})}>ยืนยันจับคู่</button>
          <button className="btn danger" disabled={busy} onClick={() => void act("reject",{requestId:request.id})}>ยกเลิกคำขอ</button>
        </div>
      </article>)}
      {!loading && data.pairs.length > 0 && <div className="grid" style={{marginTop:14}}>
        {data.pairs.map(pair => <article className="matched-hero" key={pair.id}>
          <div className="matched-title"><span className="matched-mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="10" r="4"/><circle cx="22" cy="11" r="3"/><path d="M3 26v-2a8 8 0 0 1 16 0v2M19 19a6 6 0 0 1 10 5v2"/></svg></span><div><h2 style={{marginBottom:4}}>จับคู่สำเร็จ</h2><span className="sub">ขอแสดงความยินดี คุณมีเพื่อนร่วมห้องแล้ว</span></div></div>
          <div className="matched-members">
            <div className="matched-member"><span className="status">บุคลากรคนที่ 1</span><strong>{pair.member1Name}</strong><span className="sub">{pair.member1Email || "ยังไม่เชื่อมบัญชีอีเมล"}</span></div>
            <span className="matched-connector" aria-hidden="true">↔</span>
            <div className="matched-member"><span className="status">บุคลากรคนที่ 2</span><strong>{pair.member2Name}</strong><span className="sub">{pair.member2Email || "ยังไม่เชื่อมบัญชีอีเมล"}</span></div>
          </div>
          <div className="row" style={{justifyContent:"flex-end",marginTop:18}}>
            <button className="btn secondary" disabled={busy} onClick={() => void releasePair(pair.id)}>เปลี่ยนคู่</button>
          </div>
        </article>)}
      </div>}
      {!loading && !data.incoming.length && !data.pairs.length && data.outgoing.length > 0 && data.outgoing.map(request => <article key={request.id} className="person" style={{marginTop:14}}>
        <div style={{flex:1}}><b>{request.toName}</b><p>{request.toEmail || "อีกฝ่ายจะเห็นคำขอเมื่อเข้าสู่ระบบ"}</p><span className="status">รอการตอบรับ</span></div>
        <button className="btn danger" disabled={busy} onClick={() => void act("cancel",{requestId:request.id})}>ยกเลิกคำขอ</button>
      </article>)}
      {!loading && !data.incoming.length && !data.pairs.length && !data.outgoing.length && <>
        {!availablePartners.length && <div className="empty">ขณะนี้ไม่มีรายชื่ออื่นที่พร้อมให้เลือกจับคู่</div>}
        <div className="grid" style={{marginTop:16}}>
          <label>ฝ่าย
            <select className="field" value={partnerDepartment} onChange={event => {
              setPartnerDepartment(event.target.value);
              setSelectedPartnerRosterId("");
            }}>
              <option value="">เลือกฝ่าย</option>
              {partnerDepartments.map(department => <option key={department}>{department}</option>)}
            </select>
          </label>
          <label>ชื่อเพื่อนร่วมห้อง
            <select className="field" value={selectedPartnerRosterId} disabled={!partnerDepartment} onChange={event => setSelectedPartnerRosterId(event.target.value)}>
              <option value="">เลือกชื่อ</option>
              {partnerOptions.map(person => <option key={person.rosterId} value={person.rosterId}>{person.name}</option>)}
            </select>
          </label>
        </div>
        {selectedPartner && <article className="person" style={{marginTop:14}}>
          <div><b>{selectedPartner.name}</b><p>{selectedPartner.position || "บุคลากร"} · {selectedPartner.department}</p>
            <p>{selectedPartner.claimed ? "ลงทะเบียนแล้ว" : "อีกฝ่ายจะเห็นคำขอเมื่อเข้าสู่ระบบ"}</p></div>
        </article>}
        <div className="row" style={{justifyContent:"flex-start",marginTop:14}}>
          <button className="btn" disabled={busy || !selectedPartner} onClick={() => void confirmPairRequest()}>ยืนยันและส่งคำขอ</button>
          <button className="btn danger" disabled={busy} onClick={() => {
            setSelectedPartnerRosterId("");
            setPartnerDepartment("");
          }}>ยกเลิก</button>
        </div>
      </>}
    </section>}

    <footer className="sub" style={{textAlign:"center",padding:20}}>LLLdo KU Roommate</footer>
    {loading && <LoadingOverlay label="กำลังดำเนินการ..." />}
  </main>;
}
