/**
 * LLLdo KU Roommate — Google Apps Script backend (standalone project)
 * Script Properties required: SPREADSHEET_ID, API_SECRET, ADMIN_EMAILS
 * Optional: PHOTO_FOLDER_ID
 */
const SHEETS = { STAFF: "Staff", REQUESTS: "Requests", PAIRS: "Pairs", AUDIT: "AuditLog" };
const HEADERS = {
  Staff: ["email","name","gender","department","position","photoUrl","active","createdAt","updatedAt","rosterId","sourceId"],
  Requests: ["id","requesterEmail","targetEmail","status","createdAt","updatedAt","targetRosterId","pairId"],
  Pairs: ["id","memberEmails","memberNames","status","createdAt","requestId","endedAt","endedBy","memberRosterIds"],
  AuditLog: ["id","actorEmail","action","details","createdAt"]
};

function doGet() {
  try {
    const ss = getSpreadsheet_();
    return json_({ ok: true, service: "LLLdo KU Roommate API", version: "1.4.0", spreadsheet: ss.getName() });
  } catch (err) {
    return json_({ ok: false, error: err.message || String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const expected = PropertiesService.getScriptProperties().getProperty("API_SECRET");
    if (!expected || !safeEqual_(String(body.apiKey || ""), expected)) throw new Error("API key ไม่ถูกต้องหรือยังไม่ได้ตั้งค่า");
    const actor = String(body.actorEmail || "").trim().toLowerCase();
    if (!actor) throw new Error("ไม่พบอีเมลผู้ใช้งาน");
    ensureSheets_();

    const action = String(body.action || "");
    let result;
    if (action === "snapshot") {
      result = snapshot_(actor);
    } else if (action === "selectSelf") {
      lock.waitLock(20000);
      try {
        result = selectSelf_(actor, String(body.rosterId || ""));
      } finally {
        lock.releaseLock();
      }
    } else if (action === "adminDashboard") {
      requireAdmin_(actor);
      result = adminDashboard_();
    } else if (action === "setStaffStatus") {
      requireAdmin_(actor);
      lock.waitLock(20000);
      try {
        result = setStaffStatus_(actor, String(body.email || ""), body.active === true);
      } finally {
        lock.releaseLock();
      }
    } else if (action === "deleteStaff") {
      requireAdmin_(actor);
      lock.waitLock(20000);
      try {
        result = deleteStaff_(actor, String(body.rosterId || ""));
      } finally {
        lock.releaseLock();
      }
    } else if (action === "releasePairAdmin") {
      requireAdmin_(actor);
      lock.waitLock(20000);
      try {
        result = releasePair_(actor, String(body.pairId || ""), true);
      } finally {
        lock.releaseLock();
      }
    } else if (action === "adminPairStaff") {
      requireAdmin_(actor);
      lock.waitLock(20000);
      try {
        result = adminPairStaff_(actor, String(body.member1RosterId || ""), String(body.member2RosterId || ""));
      } finally {
        lock.releaseLock();
      }
    } else if (action === "releasePair") {
      lock.waitLock(20000);
      try {
        result = releasePair_(actor, String(body.pairId || ""), false);
      } finally {
        lock.releaseLock();
      }
    } else if (action === "importSeminarRoster") {
      requireAdmin_(actor);
      lock.waitLock(20000);
      try {
        result = importSeminarRoster_(body.roster, actor);
      } finally {
        lock.releaseLock();
      }
    } else if (["requestPair","respondRequest","cancelRequest"].includes(action)) {
      lock.waitLock(20000);
      try {
        if (action === "requestPair") result = requestPair_(actor, String(body.targetRosterId || ""));
        if (action === "respondRequest") result = respondRequest_(actor, String(body.requestId || ""), String(body.decision || ""));
        if (action === "cancelRequest") result = cancelRequest_(actor, String(body.requestId || ""));
      } finally {
        lock.releaseLock();
      }
    } else if (action === "addStaff") {
      requireAdmin_(actor);
      result = addStaff_(body.staff || {}, String(body.photoBase64 || ""), String(body.mimeType || ""), actor);
    } else {
      throw new Error("ไม่รู้จักคำสั่งที่ร้องขอ");
    }
    return json_({ ok: true, ...result });
  } catch (err) {
    return json_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function setupRoommateSheets() {
  ensureSheets_();
  return "สร้างชีต Staff, Requests, Pairs และ AuditLog เรียบร้อย";
}

function getSpreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (!id) throw new Error("กรุณากำหนด SPREADSHEET_ID ใน Script Properties");
  return SpreadsheetApp.openById(id);
}

function ensureSheets_() {
  const ss = getSpreadsheet_();
  Object.keys(HEADERS).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.appendRow(HEADERS[name]);
      sh.setFrozenRows(1);
      sh.getRange(1,1,1,HEADERS[name].length).setFontWeight("bold").setBackground("#eeeafd");
    } else {
      const currentHeaders = sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(String);
      HEADERS[name].forEach(header => {
        if (!currentHeaders.includes(header)) {
          currentHeaders.push(header);
          sh.getRange(1,currentHeaders.length).setValue(header);
        }
      });
      if (name === SHEETS.STAFF && sh.getLastRow() > 1) {
        const rosterIdColumn = currentHeaders.indexOf("rosterId") + 1;
        const rosterIds = sh.getRange(2,rosterIdColumn,sh.getLastRow()-1,1).getValues();
        rosterIds.forEach((row,index) => {
          if (!row[0]) sh.getRange(index+2,rosterIdColumn).setValue(Utilities.getUuid());
        });
      }
    }
  });
}

function snapshot_(actor) {
  const allStaff = readObjects_(SHEETS.STAFF);
  const me = allStaff.find(s => String(s.email || "").trim().toLowerCase() === actor);
  const requests = readObjects_(SHEETS.REQUESTS);
  const pairs = readObjects_(SHEETS.PAIRS).filter(p => p.status === "active");
  const busyEmails = new Set();
  const busyRosterIds = new Set();
  pairs.forEach(p => {
    parseEmails_(p.memberEmails).forEach(email => busyEmails.add(email));
    parseRosterIds_(p.memberRosterIds).forEach(rosterId => busyRosterIds.add(rosterId));
  });
  allStaff.forEach(s => {
    if (busyEmails.has(String(s.email || "").trim().toLowerCase()) && s.rosterId) {
      busyRosterIds.add(String(s.rosterId));
    }
  });
  requests.filter(r => r.status === "pending").forEach(r => {
    if (r.requesterEmail) busyEmails.add(String(r.requesterEmail).toLowerCase());
    if (r.targetEmail) busyEmails.add(String(r.targetEmail).toLowerCase());
    if (r.targetRosterId) busyRosterIds.add(String(r.targetRosterId));
  });
  const roster = allStaff.filter(s => s.sourceId && s.name && s.department).map(s => ({
    rosterId: s.rosterId || "",
    name: s.name,
    department: s.department,
    position: s.position || "",
    claimed: Boolean(String(s.email || "").trim()),
    isMe: String(s.email || "").trim().toLowerCase() === actor,
    available: !busyRosterIds.has(String(s.rosterId || "")) &&
      (!String(s.email || "").trim() || (isStaffActive_(s) && !busyEmails.has(String(s.email).toLowerCase())))
  }));
  if (!me || !isStaffActive_(me)) {
    return {
      me: me ? publicStaff_(me) : null,
      profileLinked: Boolean(me),
      registered: false,
      isAdmin: isAdmin_(actor),
      roster,
      staff: [],
      sent: [],
      received: [],
      pair: null
    };
  }
  const staff = allStaff.filter(isStaffActive_);
  const availableStaff = staff.filter(s =>
    String(s.email).toLowerCase() !== actor &&
    !busyEmails.has(String(s.email).toLowerCase()) &&
    !busyRosterIds.has(String(s.rosterId || "")));
  const decorate = r => {
    const rosterTarget = allStaff.find(s => String(s.rosterId || "") === String(r.targetRosterId || ""));
    return {
      ...r,
      requesterName: nameFor_(allStaff, r.requesterEmail),
      targetName: rosterTarget ? rosterTarget.name : nameFor_(allStaff, r.targetEmail)
    };
  };
  const pairRow = pairs.find(p =>
    parseEmails_(p.memberEmails).includes(actor) ||
    (me.rosterId && parseRosterIds_(p.memberRosterIds).includes(String(me.rosterId))));
  const pair = pairRow ? (() => {
    const emails = parseStringArray_(pairRow.memberEmails).map(email => String(email).trim().toLowerCase());
    const names = parseStringArray_(pairRow.memberNames);
    const rosterIds = parseRosterIds_(pairRow.memberRosterIds);
    const members = [0, 1].map(index => allStaff.find(staff =>
      (rosterIds[index] && String(staff.rosterId || "") === rosterIds[index]) ||
      (emails[index] && String(staff.email || "").trim().toLowerCase() === emails[index])
    ));
    return {
      id: pairRow.id,
      memberEmails: [0, 1].map(index => members[index] ? String(members[index].email || "").trim().toLowerCase() : emails[index] || ""),
      memberNames: [0, 1].map(index => members[index] ? members[index].name : names[index] || emails[index] || ""),
      memberRosterIds: rosterIds
    };
  })() : null;
  return {
    me: publicStaff_(me),
    profileLinked: true,
    registered: true,
    isAdmin: isAdmin_(actor),
    roster,
    staff: availableStaff.map(publicStaff_),
    sent: requests.filter(r => r.status === "pending" && String(r.requesterEmail).toLowerCase() === actor).map(decorate),
    received: requests.filter(r => r.status === "pending" &&
      (String(r.targetEmail || "").toLowerCase() === actor ||
        (me.rosterId && String(r.targetRosterId || "") === String(me.rosterId)))).map(decorate),
    pair
  };
}

function selectSelf_(actor, rosterId) {
  if (!rosterId) throw new Error("กรุณาเลือกชื่อตัวเองจากรายชื่อ");
  const staff = readObjects_(SHEETS.STAFF);
  const existingAccount = staff.find(s => String(s.email || "").trim().toLowerCase() === actor);
  const target = staff.find(s => String(s.rosterId || "") === rosterId);
  if (!target || !target.sourceId) throw new Error("ไม่พบรายชื่อที่เลือก กรุณารีเฟรชหน้า");
  if (existingAccount) {
    if (String(existingAccount.rosterId || "") === rosterId && isStaffActive_(existingAccount)) {
      return { message: "บัญชีนี้ลงทะเบียนไว้แล้ว" };
    }
    throw new Error("บัญชีนี้เชื่อมกับรายชื่อแล้ว หากข้อมูลไม่ถูกต้องกรุณาติดต่อผู้ดูแลระบบ");
  }
  if (String(target.email || "").trim()) throw new Error("รายชื่อนี้มีบัญชีลงทะเบียนแล้ว กรุณาเลือกชื่อตัวเองให้ถูกต้อง");
  updateById_(SHEETS.STAFF, "rosterId", rosterId, {
    email: actor,
    active: true,
    updatedAt: new Date()
  });
  audit_(actor, "SELECT_SELF", { rosterId });
  return { message: "บันทึกชื่อและอีเมลจากบัญชี Google แล้ว" };
}

function adminDashboard_() {
  const staff = readObjects_(SHEETS.STAFF);
  const requests = readObjects_(SHEETS.REQUESTS);
  const pairs = readObjects_(SHEETS.PAIRS).filter(p => p.status === "active");
  const activeStaff = staff.filter(isStaffActive_);
  const staffByEmail = new Map(staff.map(s => [String(s.email).trim().toLowerCase(), s]));
  return {
    isAdmin: true,
    staff: staff.map(s => ({
      ...publicStaff_(s),
      rosterId: s.rosterId || "",
      active: isStaffActive_(s),
      complete: isStaffComplete_(s)
    })),
    requests: requests.map(r => {
      const requester = staffByEmail.get(String(r.requesterEmail).trim().toLowerCase());
      const target = (r.targetEmail && staffByEmail.get(String(r.targetEmail).trim().toLowerCase())) ||
        staff.find(s => String(s.rosterId || "") === String(r.targetRosterId || ""));
      return {
        id: r.id,
        requesterEmail: r.requesterEmail,
        requesterName: requester ? requester.name : r.requesterEmail,
        requesterDepartment: requester ? requester.department : "",
        targetEmail: r.targetEmail || "",
        targetName: target ? target.name : r.targetEmail || "รอผู้รับลงทะเบียน",
        targetDepartment: target ? target.department : "",
        status: r.status,
        createdAt: r.createdAt
      };
    }),
    confirmedPairs: pairs.map(p => {
      const emails = parseStringArray_(p.memberEmails).map(email => String(email).trim().toLowerCase());
      const rosterIds = parseRosterIds_(p.memberRosterIds);
      const first = staff.find(s => rosterIds[0] && String(s.rosterId || "") === rosterIds[0]) ||
        staffByEmail.get(emails[0]) || {};
      const second = staff.find(s => rosterIds[1] && String(s.rosterId || "") === rosterIds[1]) ||
        staffByEmail.get(emails[1]) || {};
      const names = parseStringArray_(p.memberNames);
      return {
        id: p.id,
        member1Email: first.email || emails[0] || "",
        member1Name: first.name || names[0] || emails[0] || "",
        member1Department: first.department || "",
        member2Email: second.email || emails[1] || "",
        member2Name: second.name || names[1] || emails[1] || "",
        member2Department: second.department || "",
        createdAt: p.createdAt
      };
    }),
    stats: {
      totalStaff: activeStaff.length,
      inactiveStaff: staff.filter(s => isStaffComplete_(s) && !isStaffActive_(s)).length,
      incompleteStaff: staff.filter(s => !isStaffComplete_(s)).length,
      pendingRequests: requests.filter(r => r.status === "pending").length,
      activePairs: pairs.length
    }
  };
}

function importSeminarRoster_(roster, actor) {
  if (!Array.isArray(roster) || roster.length === 0 || roster.length > 500) {
    throw new Error("ไม่พบรายชื่อที่นำเข้าได้ หรือจำนวนรายชื่อเกิน 500 ราย");
  }
  const existing = readObjects_(SHEETS.STAFF);
  const sourceIds = new Set(existing.map(s => String(s.sourceId || "")));
  const existingNames = new Map(existing.map(s => [
    String(s.name || "").trim().toLowerCase() + "|" + String(s.department || "").trim().toLowerCase(),
    s
  ]));
  let imported = 0;
  let linked = 0;
  let skipped = 0;
  roster.forEach(item => {
    const sourceId = String(item.sourceId || "").trim();
    const name = safeSheetText_(String(item.name || "").trim());
    const department = safeSheetText_(String(item.department || "").trim());
    const position = safeSheetText_(String(item.position || "").trim());
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(sourceId) || !name || !department) {
      skipped++;
      return;
    }
    const nameKey = name.toLowerCase() + "|" + department.toLowerCase();
    if (sourceIds.has(sourceId)) {
      skipped++;
      return;
    }
    const matchingStaff = existingNames.get(nameKey);
    if (matchingStaff) {
      if (!matchingStaff.sourceId) {
        updateById_(SHEETS.STAFF, "rosterId", String(matchingStaff.rosterId), { sourceId });
        matchingStaff.sourceId = sourceId;
        sourceIds.add(sourceId);
        linked++;
      } else {
        skipped++;
      }
      return;
    }
    const values = {
      email: "",
      name,
      gender: "",
      department,
      position,
      photoUrl: "",
      active: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      rosterId: Utilities.getUuid(),
      sourceId
    };
    append_(SHEETS.STAFF, HEADERS.Staff.map(h => values[h] ?? ""));
    sourceIds.add(sourceId);
    existingNames.set(nameKey, values);
    imported++;
  });
  if (imported || linked) audit_(actor, "IMPORT_SEMINAR_ROSTER", { imported, linked, skipped });
  return {
    message: `นำเข้าใหม่ ${imported} รายชื่อ; เชื่อมกับข้อมูลเดิม ${linked} รายชื่อ; ข้ามรายการ ${skipped} รายการ`,
    imported,
    linked,
    skipped
  };
}

function setStaffStatus_(actor, email, active) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) throw new Error("กรุณาระบุอีเมลบุคลากร");
  const staff = readObjects_(SHEETS.STAFF).find(s => String(s.email).trim().toLowerCase() === normalizedEmail);
  if (!staff) throw new Error("ไม่พบข้อมูลบุคลากร");
  if (active && !String(staff.name || "").trim()) throw new Error("กรุณากรอกชื่อบุคลากรก่อนเปิดใช้งาน");
  updateById_(SHEETS.STAFF, "email", normalizedEmail, { active, updatedAt: new Date() });
  audit_(actor, active ? "ACTIVATE_STAFF" : "DEACTIVATE_STAFF", { email: normalizedEmail });
  return { message: active ? "เปิดใช้งานบุคลากรแล้ว" : "ปิดใช้งานบุคลากรแล้ว" };
}

function deleteStaff_(actor, rosterId) {
  if (!rosterId) throw new Error("ไม่พบรหัสรายชื่อที่ต้องการลบ");
  const target = readObjects_(SHEETS.STAFF).find(s => String(s.rosterId || "") === rosterId);
  if (!target) throw new Error("ไม่พบรายชื่อที่ต้องการลบ");

  const email = String(target.email || "").trim().toLowerCase();
  const deletedRequests = deleteRowsWhere_(SHEETS.REQUESTS, request =>
    String(request.targetRosterId || "") === rosterId ||
    (email && [request.requesterEmail, request.targetEmail]
      .some(value => String(value || "").trim().toLowerCase() === email))
  );
  const deletedPairs = email
    ? deleteRowsWhere_(SHEETS.PAIRS, pair =>
      parseEmails_(pair.memberEmails).includes(email) ||
      parseRosterIds_(pair.memberRosterIds).includes(rosterId))
    : deleteRowsWhere_(SHEETS.PAIRS, pair => parseRosterIds_(pair.memberRosterIds).includes(rosterId));
  const deletedStaff = deleteRowsWhere_(SHEETS.STAFF, staff =>
    String(staff.rosterId || "") === rosterId);
  if (!deletedStaff) throw new Error("ลบรายชื่อไม่สำเร็จ");

  audit_(actor, "DELETE_STAFF", { rosterId, deletedRequests, deletedPairs });
  return {
    message: `ลบ ${target.name} แล้ว พร้อมลบคำขอ ${deletedRequests} รายการและคู่พักที่เกี่ยวข้อง ${deletedPairs} คู่`
  };
}

function adminPairStaff_(actor, member1RosterId, member2RosterId) {
  if (!member1RosterId || !member2RosterId || member1RosterId === member2RosterId) {
    throw new Error("กรุณาเลือกบุคลากร 2 คนที่แตกต่างกัน");
  }
  const staff = readObjects_(SHEETS.STAFF);
  const first = staff.find(person => String(person.rosterId || "") === member1RosterId);
  const second = staff.find(person => String(person.rosterId || "") === member2RosterId);
  if (!first || !second || !first.name || !second.name) {
    throw new Error("ไม่พบรายชื่อที่เลือก กรุณารีเฟรชหน้า");
  }
  const firstEmail = String(first.email || "").trim().toLowerCase();
  const secondEmail = String(second.email || "").trim().toLowerCase();
  if (isBusy_(firstEmail) || isBusy_(secondEmail) ||
    isRosterBusy_(member1RosterId) || isRosterBusy_(member2RosterId) ||
    isRosterInPair_(member1RosterId) || isRosterInPair_(member2RosterId)) {
    throw new Error("บุคลากรอย่างน้อยหนึ่งคนมีคำขอหรือคู่พักอยู่แล้ว");
  }

  const pairId = Utilities.getUuid();
  append_(SHEETS.PAIRS, [
    pairId,
    JSON.stringify([firstEmail, secondEmail]),
    JSON.stringify([first.name, second.name]),
    "active",
    new Date(),
    "",
    "",
    "",
    JSON.stringify([member1RosterId, member2RosterId])
  ]);
  audit_(actor, "ADMIN_CREATE_PAIR", { pairId, member1RosterId, member2RosterId });
  return { message: `จับคู่ ${first.name} และ ${second.name} เรียบร้อยแล้ว` };
}

function requestPair_(actor, targetRosterId) {
  if (!targetRosterId) throw new Error("กรุณาเลือกชื่อคนที่ต้องการจับคู่");
  const allStaff = readObjects_(SHEETS.STAFF);
  const me = allStaff.find(s => String(s.email || "").toLowerCase() === actor && isStaffActive_(s));
  const other = allStaff.find(s => String(s.rosterId || "") === targetRosterId && s.sourceId);
  if (!me || !other || String(me.rosterId || "") === targetRosterId ||
    String(other.email || "").trim().toLowerCase() === actor) {
    throw new Error("ไม่พบรายชื่อที่เลือก หรือไม่สามารถเลือกชื่อตัวเองได้");
  }
  const targetEmail = String(other.email || "").trim().toLowerCase();
  if (targetEmail && !isStaffActive_(other)) throw new Error("บัญชีที่เลือกยังไม่พร้อมใช้งาน");
  if (isBusy_(actor) || (targetEmail && isBusy_(targetEmail)) || isRosterBusy_(targetRosterId)) {
    throw new Error("คุณหรือบุคลากรที่เลือกมีคำขอค้างอยู่หรือจับคู่แล้ว");
  }
  const id = Utilities.getUuid();
  const now = new Date();
  append_(SHEETS.REQUESTS, [id, actor, targetEmail, "pending", now, now, targetRosterId]);
  audit_(actor, "REQUEST_PAIR", { requestId:id, targetEmail, targetRosterId });
  if (targetEmail) {
    sendMail_(targetEmail, "มีคำขอจับคู่เพื่อนร่วมห้อง", mailHtml_("มีคำขอจับคู่ใหม่",
      `<p>${escapeHtml_(me.name)} ส่งคำขอจับคู่เพื่อนร่วมห้องกับคุณ</p><p>กรุณาเข้าสู่ระบบ LLLdo KU Roommate เพื่อยืนยันหรือยกเลิกคำขอ</p>`, "#6658b8"));
  }
  return {
    message: targetEmail
      ? "ส่งคำขอแล้ว รออีกฝ่ายยืนยัน"
      : "ส่งคำขอแล้ว อีกฝ่ายจะเห็นคำขอเมื่อเข้าสู่ระบบ"
  };
}

function respondRequest_(actor, requestId, decision) {
  if (!["accept","reject"].includes(decision)) throw new Error("การตอบรับไม่ถูกต้อง");
  const rows = readObjects_(SHEETS.REQUESTS);
  const row = rows.find(r => String(r.id) === requestId);
  if (!row) throw new Error("ไม่พบคำขอนี้");
  const staff = readObjects_(SHEETS.STAFF);
  const target = staff.find(s => String(s.email || "").toLowerCase() === actor && isStaffActive_(s));
  if (!target || (String(row.targetEmail || "").toLowerCase() !== actor &&
    String(row.targetRosterId || "") !== String(target.rosterId || ""))) {
    throw new Error("คุณไม่มีสิทธิ์ตอบคำขอนี้");
  }
  if (row.status !== "pending") throw new Error("คำขอนี้ได้รับการดำเนินการไปแล้ว");

  const requesterEmail = String(row.requesterEmail).toLowerCase();
  const requester = staff.find(s => String(s.email).toLowerCase() === requesterEmail);
  if (decision === "accept" && (
    isInPair_(actor) || isInPair_(requesterEmail) ||
    isRosterInPair_(target.rosterId) ||
    (requester && isRosterInPair_(requester.rosterId))
  )) {
    throw new Error("ไม่สามารถยืนยันได้ เนื่องจากมีการจับคู่ไปแล้ว");
  }

  const now = new Date();
  const pairId = decision === "accept" ? Utilities.getUuid() : "";
  updateById_(SHEETS.REQUESTS, "id", requestId, {
    status: decision === "accept" ? "accepted" : "rejected",
    targetEmail: actor,
    pairId,
    updatedAt: now
  });

  if (decision === "accept") {
    append_(SHEETS.PAIRS, [
      pairId,
      JSON.stringify([requesterEmail, actor]),
      JSON.stringify([requester ? requester.name : requesterEmail, target ? target.name : actor]),
      "active",
      now,
      requestId,
      "",
      "",
      JSON.stringify([requester ? requester.rosterId : "", target.rosterId].filter(Boolean))
    ]);
    audit_(actor, "ACCEPT_PAIR", { requestId, pairId });
    const html = mailHtml_("ยืนยันการจับคู่สำเร็จ",
      `<p>คุณและ ${escapeHtml_(requester ? requester.name : requesterEmail)} ยืนยันการจับคู่เพื่อนร่วมห้องเรียบร้อยแล้ว</p><p>ระบบบันทึกสถานะการจับคู่สำเร็จแล้ว</p>`, "#23845f");
    sendMail_(actor, "ยืนยันการจับคู่สำเร็จ — LLLdo KU Roommate", html);
    sendMail_(requesterEmail, "ยืนยันการจับคู่สำเร็จ — LLLdo KU Roommate", html);
  } else {
    audit_(actor, "REJECT_PAIR", { requestId });
    sendMail_(requesterEmail, "คำขอจับคู่ไม่ได้รับการยืนยัน",
      mailHtml_("คำขอจับคู่ไม่ได้รับการยืนยัน", "<p>คำขอจับคู่ของคุณไม่ได้รับการยืนยัน คุณสามารถกลับไปเลือกบุคลากรท่านอื่นได้</p>", "#b65a55"));
  }
  return { message: decision === "accept" ? "ยืนยันการจับคู่สำเร็จ" : "ยกเลิกคำขอแล้ว" };
}

function releasePair_(actor, pairId, isAdminAction) {
  if (!pairId) throw new Error("ไม่พบรหัสคู่พัก");
  const pair = readObjects_(SHEETS.PAIRS).find(item =>
    String(item.id) === pairId && item.status === "active");
  if (!pair) throw new Error("ไม่พบคู่พักที่กำลังใช้งาน");
  const emails = parseEmails_(pair.memberEmails);
  const memberRosterIds = parseRosterIds_(pair.memberRosterIds);
  const actorStaff = readObjects_(SHEETS.STAFF).find(person =>
    String(person.email || "").trim().toLowerCase() === actor);
  if (!isAdminAction && !emails.includes(actor) &&
    !(actorStaff && memberRosterIds.includes(String(actorStaff.rosterId || "")))) {
    throw new Error("คุณไม่มีสิทธิ์เปลี่ยนแปลงคู่นี้");
  }

  updateById_(SHEETS.PAIRS, "id", pairId, {
    status: "cancelled",
    endedAt: new Date(),
    endedBy: actor
  });

  let requestId = String(pair.requestId || "");
  const requests = readObjects_(SHEETS.REQUESTS);
  let request = requestId ? requests.find(item => String(item.id) === requestId) : null;
  if (!request) {
    request = requests.filter(item =>
      item.status === "accepted" &&
      emails.includes(String(item.requesterEmail || "").toLowerCase()) &&
      emails.includes(String(item.targetEmail || "").toLowerCase())
    ).pop();
  }
  if (request) {
    requestId = String(request.id);
    updateById_(SHEETS.REQUESTS, "id", requestId, { status: "pair_cancelled" });
  }

  audit_(actor, isAdminAction ? "ADMIN_RELEASE_PAIR" : "RELEASE_PAIR", { pairId, requestId });
  return { message: "ยกเลิกคู่พักแล้ว ทั้งสองคนสามารถเลือกคู่ใหม่ได้" };
}

function cancelRequest_(actor, requestId) {
  const rows = readObjects_(SHEETS.REQUESTS);
  const row = rows.find(r => String(r.id) === requestId);
  if (!row) throw new Error("ไม่พบคำขอนี้");
  if (String(row.requesterEmail).toLowerCase() !== actor) throw new Error("คุณไม่มีสิทธิ์ยกเลิกคำขอนี้");
  if (row.status !== "pending") throw new Error("คำขอนี้ไม่อยู่ในสถานะรอการตอบรับแล้ว");
  updateById_(SHEETS.REQUESTS, "id", requestId, { status: "cancelled", updatedAt: new Date() });
  audit_(actor, "CANCEL_REQUEST", { requestId });
  return { message: "ยกเลิกคำขอแล้ว" };
}

function addStaff_(form, photoBase64, mimeType, actor) {
  const email = String(form.email || "").trim().toLowerCase();
  const rosterId = String(form.rosterId || "").trim();
  const name = String(form.name || "").trim();
  if (!name) throw new Error("กรุณากรอกชื่อบุคลากร");
  let photoUrl = "";
  if (photoBase64) {
    const folderId = PropertiesService.getScriptProperties().getProperty("PHOTO_FOLDER_ID");
    if (!folderId) throw new Error("ยังไม่ได้กำหนด PHOTO_FOLDER_ID ใน Script Properties");
    const bytes = Utilities.base64Decode(photoBase64);
    const blob = Utilities.newBlob(bytes, mimeType || "image/jpeg", "staff-" + email.replace(/[^a-z0-9]/gi,"_"));
    const file = DriveApp.getFolderById(folderId).createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    photoUrl = "https://drive.google.com/uc?export=view&id=" + file.getId();
  }
  const allStaff = readObjects_(SHEETS.STAFF);
  const existing = allStaff.find(s => rosterId
    ? String(s.rosterId || "") === rosterId
    : String(s.email).toLowerCase() === email
  );
  if (!email && !existing) throw new Error("กรุณาระบุอีเมลเมื่อเพิ่มรายชื่อใหม่");
  if (email && allStaff.some(s => String(s.email || "").trim().toLowerCase() === email &&
    String(s.rosterId || "") !== String(existing ? existing.rosterId : ""))) {
    throw new Error("อีเมลนี้ถูกใช้กับบุคลากรคนอื่นแล้ว");
  }
  const now = new Date();
  const values = {
    email, name,
    department: String(form.department || ""),
    position: String(form.position || ""),
    photoUrl: photoUrl || (existing ? existing.photoUrl : ""),
    active: email ? true : existing ? existing.active : false,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
    rosterId: existing ? existing.rosterId : Utilities.getUuid(),
    sourceId: existing ? existing.sourceId : ""
  };
  if (existing) updateById_(SHEETS.STAFF, rosterId ? "rosterId" : "email", rosterId || email, values);
  else append_(SHEETS.STAFF, HEADERS.Staff.map(h => values[h] ?? ""));
  audit_(actor, "ADD_OR_UPDATE_STAFF", { email });
  return { message: "บันทึกข้อมูลบุคลากรแล้ว" };
}

function isBusy_(email) {
  const normalized = String(email).toLowerCase();
  if (!normalized) return false;
  if (isInPair_(normalized)) return true;
  const person = readObjects_(SHEETS.STAFF).find(s => String(s.email || "").trim().toLowerCase() === normalized);
  if (person && isRosterInPair_(String(person.rosterId || ""))) return true;
  return readObjects_(SHEETS.REQUESTS).some(r => r.status === "pending" && (
    [r.requesterEmail,r.targetEmail].some(v => String(v || "").toLowerCase() === normalized) ||
    (person && person.rosterId && String(r.targetRosterId || "") === String(person.rosterId))
  ));
}
function isRosterBusy_(rosterId) {
  return readObjects_(SHEETS.REQUESTS).some(r =>
    r.status === "pending" && String(r.targetRosterId || "") === String(rosterId));
}
function isInPair_(email) {
  return readObjects_(SHEETS.PAIRS).some(p => p.status === "active" && parseEmails_(p.memberEmails).includes(String(email).toLowerCase()));
}
function isRosterInPair_(rosterId) {
  return Boolean(rosterId) && readObjects_(SHEETS.PAIRS).some(p =>
    p.status === "active" && parseRosterIds_(p.memberRosterIds).includes(String(rosterId)));
}
function isAdmin_(email) {
  return (PropertiesService.getScriptProperties().getProperty("ADMIN_EMAILS") || "")
    .split(",").map(s => s.trim().toLowerCase()).filter(Boolean).includes(email);
}
function requireAdmin_(email) {
  if (!isAdmin_(email)) throw new Error("เฉพาะผู้ดูแลระบบเท่านั้นที่ดำเนินการนี้ได้");
}
function isStaffActive_(staff) {
  const active = String(staff.active).trim().toLowerCase();
  return active !== "false" && active !== "0" && isStaffComplete_(staff);
}
function isStaffComplete_(staff) {
  return Boolean(String(staff.email || "").trim() && String(staff.name || "").trim());
}
function publicStaff_(s) {
  return { email:s.email, name:s.name, department:s.department, position:s.position, photoUrl:s.photoUrl || "" };
}
function nameFor_(staff,email) {
  const s = staff.find(x => String(x.email).toLowerCase() === String(email).toLowerCase());
  return s ? s.name : email;
}
function parseEmails_(v) {
  try { const x = JSON.parse(v || "[]"); return Array.isArray(x) ? x.map(e => String(e).trim().toLowerCase()).filter(Boolean) : []; }
  catch (_) { return []; }
}
function parseRosterIds_(v) {
  try { const x = JSON.parse(v || "[]"); return Array.isArray(x) ? x.map(String).filter(Boolean) : []; }
  catch (_) { return []; }
}
function parseStringArray_(v) {
  try { const x = JSON.parse(v || "[]"); return Array.isArray(x) ? x.map(String) : []; }
  catch (_) { return []; }
}
function readObjects_(sheetName) {
  const sh = getSpreadsheet_().getSheetByName(sheetName);
  if (!sh) throw new Error("ไม่พบชีต " + sheetName + " กรุณารัน setupRoommateSheets()");
  const values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(String);
  return values.slice(1).filter(r => r.some(v => v !== "" && v !== null)).map(r =>
    headers.reduce((o,h,i) => (o[h] = r[i] instanceof Date ? r[i].toISOString() : r[i], o), {})
  );
}
function append_(sheetName,row) {
  const sh = getSpreadsheet_().getSheetByName(sheetName);
  if (!sh) throw new Error("ไม่พบชีต " + sheetName);
  sh.appendRow(row);
}
function updateById_(sheetName,key,value,updates) {
  const sh = getSpreadsheet_().getSheetByName(sheetName);
  if (!sh) throw new Error("ไม่พบชีต " + sheetName);
  const data = sh.getDataRange().getValues();
  const headers = data[0].map(String);
  const keyCol = headers.indexOf(key);
  if (keyCol < 0) throw new Error("ไม่พบคอลัมน์ " + key);
  for (let i=1;i<data.length;i++) {
    if (String(data[i][keyCol]).toLowerCase() === String(value).toLowerCase()) {
      Object.keys(updates).forEach(k => {
        const c = headers.indexOf(k);
        if (c >= 0) sh.getRange(i+1,c+1).setValue(updates[k]);
      });
      return;
    }
  }
  throw new Error("ไม่พบข้อมูลที่ต้องการแก้ไข");
}
function deleteRowsWhere_(sheetName,predicate) {
  const sh = getSpreadsheet_().getSheetByName(sheetName);
  if (!sh) throw new Error("ไม่พบชีต " + sheetName);
  const data = sh.getDataRange().getValues();
  if (data.length < 2) return 0;
  const headers = data[0].map(String);
  const rowNumbers = [];
  for (let i=1;i<data.length;i++) {
    const row = headers.reduce((result,header,index) =>
      (result[header] = data[i][index], result), {});
    if (predicate(row)) rowNumbers.push(i + 1);
  }
  rowNumbers.reverse().forEach(rowNumber => sh.deleteRow(rowNumber));
  return rowNumbers.length;
}
function audit_(actor,action,details) {
  append_(SHEETS.AUDIT,[Utilities.getUuid(),actor,action,JSON.stringify(details),new Date()]);
}
function sendMail_(to,subject,htmlBody) {
  if (!to) return;
  MailApp.sendEmail({ to, subject, htmlBody, body:"กรุณาเข้าสู่ระบบ LLLdo KU Roommate เพื่อตรวจสอบรายละเอียด" });
}
function mailHtml_(title,body,color) {
  return `<div style="font-family:Arial,sans-serif;background:#f7f6fb;padding:28px"><div style="max-width:560px;margin:auto;background:#fff;border-radius:16px;overflow:hidden"><div style="background:${color};padding:22px 26px;color:#fff"><div style="font-size:12px;letter-spacing:2px;opacity:.85">LLLDO · KU ROOMMATE</div><h2 style="margin:8px 0 0;font-size:22px">${title}</h2></div><div style="padding:26px;color:#343148;line-height:1.8">${body}<p style="margin-top:25px;color:#777;font-size:12px">ระบบจับคู่เพื่อนร่วมห้องพักสำหรับบุคลากร<br>สำนักพัฒนาการเรียนรู้ตลอดชีวิต มหาวิทยาลัยเกษตรศาสตร์</p></div></div></div>`;
}
function escapeHtml_(s) {
  return String(s).replace(/[&<>"']/g,c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function safeSheetText_(value) {
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}
function safeEqual_(a,b) {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i=0;i<a.length;i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
