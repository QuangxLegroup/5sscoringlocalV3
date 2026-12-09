"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function readFunction(name) {
  const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  const match = source.match(new RegExp(`  (?:async )?function ${name}\\([^]*?\\n  }`));
  assert.ok(match, `Function ${name} should exist`);
  return match[0];
}

function helperContext(extra = {}) {
  const isEmpty = value => value === null || value === undefined || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && value.length === 0);
  const context = vm.createContext({
    isAuditValueEmpty: isEmpty,
    formatAuditValue(value, field = "") {
      if (field === "photoDataUrl" || field === "afterPhotoDataUrl") return value ? "Có ảnh" : "Không có ảnh";
      if (field === "photoAnnotations" || field === "afterPhotoAnnotations") return `${Array.isArray(value) ? value.length : 0} nét khoanh`;
      if (isEmpty(value)) return "(trống)";
      return String(value);
    },
    ...extra,
  });
  return context;
}

test("AT report add and delete audit details retain the changed fields", () => {
  const context = helperContext({
    SAFETY_AUDIT_FIELDS: {
      issueDate: "Ngày phát hiện",
      issueLocation: "Zone",
      note: "Mối nguy hiểm",
      photoDataUrl: "Ảnh hiện trường",
      issueStatus: "Tình trạng",
    },
  });
  vm.runInContext(readFunction("buildSafetyAuditDetails"), context);

  const record = {
    issueDate: "2026-11-04",
    issueLocation: "z2",
    note: "Dây điện hở",
    photoDataUrl: "data:image/jpeg;base64,hidden",
    issueStatus: "open",
  };
  const added = context.buildSafetyAuditDetails(null, record, "2");
  const deleted = context.buildSafetyAuditDetails(record, null, "2");

  assert.deepEqual(Array.from(added, change => change.label), Object.values(context.SAFETY_AUDIT_FIELDS));
  assert.equal(added.find(change => change.label === "Ảnh hiện trường").after, "Có ảnh");
  assert.equal(added.find(change => change.label === "Ngày phát hiện").after, "2026-11-04");
  assert.ok(deleted.every(change => change.action === "Xóa" && change.after === "Đã xóa"));
  assert.equal(deleted.find(change => change.label === "Mối nguy hiểm").before, "Dây điện hở");
});

test("5S score edits retain score, note, and photo changes in one audit entry", () => {
  const context = helperContext({
    currentUser: { username: "admin", name: "Admin" },
    FIVE_S_PERIOD_TYPE: "5s",
    getPeriod: periodId => ({ id: periodId, month: 11, year: 2026 }),
    getAreaForPeriod: () => ({ code: "2" }),
    getItem: () => ({ code: "A1", name: "Đường đi bộ" }),
    getCriterion: () => ({ label: "Sắp xếp" }),
    periodLabel: () => "Tháng 11/2026",
    formatScoreRecord: score => score ? String(score.score) : "",
    normalizeScoreSource: source => source,
    getAccountDisplayName: () => "Admin",
    getHistoryEmployeeCode: () => "A01",
    makeId: () => "history-1",
  });
  vm.runInContext(readFunction("createScoreAuditHistoryEntry"), context);
  const entry = context.createScoreAuditHistoryEntry(
    { score: 4, note: "Đã sắp xếp", photoDataUrl: "data:image/jpeg;base64,hidden" },
    { score: 3, note: "", photoDataUrl: "" },
    { periodId: "p1", areaId: "z2", itemId: "item-a1", criterionId: "sort", scoreSource: "assessor", scoreDate: "" },
  );

  assert.equal(entry.action, "Sửa");
  assert.equal(entry.username, "admin");
  assert.ok(entry.auditChanges.some(change => change.label === "Điểm chấm" && change.before === "3" && change.after === "4"));
  assert.ok(entry.auditChanges.some(change => change.label === "Ghi chú" && change.after === "Đã sắp xếp"));
  assert.ok(entry.auditChanges.some(change => change.label === "Ảnh minh họa" && change.after === "Có ảnh"));
});

test("5S finding sheet create and delete audit details retain row fields", () => {
  const context = helperContext({
    FIVE_S_FINDING_AUDIT_FIELDS: {
      location: "Vị trí",
      problem: "Vấn đề phát hiện",
      fiveS: "Hạng mục 5S",
      photoDataUrl: "Ảnh vấn đề",
      afterPhotoDataUrl: "Ảnh sau xử lý",
      countermeasure: "Đối sách",
      owner: "Người phụ trách",
      dueDate: "Hạn hoàn thành",
      progress: "Tiến độ",
    },
  });
  vm.runInContext(readFunction("findingRowHasAuditContent"), context);
  vm.runInContext(readFunction("getFiveSFindingAuditDetails"), context);

  const sheet = {
    area: "Zone 2",
    inspector: "Mr Lai",
    inspectionDate: "2026-11-04",
    rows: [{
      location: "Lối đi",
      problem: "Vật cản lối đi",
      fiveS: "A1",
      photoDataUrl: "data:image/jpeg;base64,hidden",
      countermeasure: "Di chuyển vật cản",
      owner: "Mr Lai",
      dueDate: "2026-11-08",
      progress: "25",
    }],
  };
  const added = context.getFiveSFindingAuditDetails(null, sheet, "2");
  const deleted = context.getFiveSFindingAuditDetails(sheet, null, "2");

  assert.ok(added.some(change => change.label === "Ngày kiểm tra" && change.after === "2026-11-04"));
  assert.ok(added.some(change => change.label === "Ảnh vấn đề" && change.after === "Có ảnh"));
  assert.ok(added.some(change => change.label === "Đối sách" && change.after === "Di chuyển vật cản"));
  assert.ok(added.some(change => change.label === "Tiến độ" && change.after === "25"));
  assert.ok(deleted.every(change => change.action === "Xóa" && change.after === "Đã xóa"));
  assert.ok(deleted.some(change => change.label === "Vấn đề phát hiện" && change.before === "Vật cản lối đi"));
  assert.equal(context.findingRowHasAuditContent({ progress: "0" }), false);
});

test("audit filters narrow by date, operation, Zone, and searchable change text without filtering by actor", () => {
  const context = helperContext({
    activeHistoryScope: "5s",
    auditLogFilters: { search: "xe hàng", from: "2026-10-01", to: "2026-10-31", action: "Sửa", actor: "alice", zone: "Zone 2" },
    getHistoryChangesForScope: entry => entry.changes,
  });
  for (const name of ["auditEntryChanges", "auditEntryZone", "filteredAuditChanges", "filterAuditEntries"]) {
    vm.runInContext(readFunction(name), context);
  }
  const entries = [
    {
      username: "alice", employeeCode: "E01", timestamp: "2026-10-20T09:00:00.000Z",
      changes: [{ scope: "5s", action: "Sửa", target: "Zone 2 · Xe hàng chắn lối đi", label: "Vấn đề", before: "Xe hàng", after: "Đã dọn" }],
    },
    {
      username: "bob", employeeCode: "E02", timestamp: "2026-10-20T09:00:00.000Z",
      changes: [{ scope: "5s", action: "Sửa", target: "Zone 2 · Xe hàng", label: "Vấn đề" }],
    },
    {
      username: "alice", employeeCode: "E01", timestamp: "2026-09-20T09:00:00.000Z",
      changes: [{ scope: "5s", action: "Sửa", target: "Zone 2 · Xe hàng", label: "Vấn đề" }],
    },
  ];
  assert.deepEqual(Array.from(context.filterAuditEntries(entries), entry => entry.username), ["alice", "bob"]);
});

test("audit entries are separated into the five requested categories", () => {
  const context = helperContext({
    SAFETY_PERIOD_TYPE: "safety",
    FIVE_S_PERIOD_TYPE: "5s",
    AUDIT_LOG_SCOPE_OPTIONS: [
      { value: "safety" }, { value: "fiveSFindings" }, { value: "fiveSScoring" },
      { value: "catalog" }, { value: "accounts" },
    ],
    normalizeCatalogType: value => value === "safety" ? "safety" : "5s",
    normalizeAuditLogScope: value => value === "5s" ? "fiveSFindings" : value,
    getHistoryEntryScope: entry => entry?.scope || "5s",
  });
  vm.runInContext(readFunction("getAuditChangeCategory"), context);

  const category = (change, entry = {}) => context.getAuditChangeCategory(change, entry);
  assert.equal(category({ category: "safety", section: "Phiên đăng nhập" }), "safety");
  assert.equal(category({ category: "fiveSFindings", section: "Phiên đăng nhập" }), "fiveSFindings");
  assert.equal(category({ category: "fiveSScoring", section: "Phiên đăng nhập" }), "fiveSScoring");
  assert.equal(category({ category: "catalog", section: "Chấm điểm 5S" }), "catalog");
  assert.equal(category({ category: "accounts", section: "Danh mục" }), "accounts");

  assert.equal(category({ section: "Phiên đăng nhập", label: "Điểm chấm", scope: "5s" }), "fiveSScoring");
  assert.equal(category({ section: "Vấn đề 5S", label: "Vấn đề phát hiện", scope: "5s" }), "fiveSFindings");
  assert.equal(category({ section: "Đánh giá an toàn", label: "Mối nguy hiểm phát hiện", scope: "safety" }), "safety");
  assert.equal(category({ section: "Tài khoản và quyền", label: "Vai trò 5S", scope: "5s" }), "accounts");
  assert.equal(category({ section: "Phiên đăng nhập", label: "Zone", target: "Zone 16 · Người phụ trách zone", scope: "5s" }), "catalog");
  assert.equal(category({ section: "Mục tiêu an toàn", label: "Mức tiêu chuẩn", scope: "safety" }), "catalog");
});

test("history scope filtering includes only changes for the selected audit category", () => {
  const context = helperContext({
    SAFETY_PERIOD_TYPE: "safety",
    FIVE_S_PERIOD_TYPE: "5s",
    AUDIT_LOG_SCOPE_OPTIONS: [
      { value: "safety" }, { value: "fiveSFindings" }, { value: "fiveSScoring" },
      { value: "catalog" }, { value: "accounts" },
    ],
    normalizeCatalogType: value => value === "safety" ? "safety" : "5s",
    normalizeAuditLogScope: value => value === "5s" ? "fiveSFindings" : value,
    getHistoryEntryScope: entry => entry?.scope || "5s",
    getAuditChanges: entry => entry.changes,
  });
  vm.runInContext(readFunction("getAuditChangeCategory"), context);
  vm.runInContext(readFunction("getHistoryChangesForScope"), context);

  const entry = { changes: [
    { category: "safety", section: "Đánh giá an toàn", label: "Mối nguy" },
    { category: "fiveSFindings", section: "Vấn đề 5S", label: "Vấn đề phát hiện" },
    { category: "fiveSScoring", section: "Chấm điểm 5S", label: "Điểm chấm" },
    { category: "catalog", section: "Danh mục", label: "Zone" },
    { category: "accounts", section: "Tài khoản và quyền", label: "Vai trò" },
  ] };
  for (const scope of ["safety", "fiveSFindings", "fiveSScoring", "catalog", "accounts"]) {
    assert.deepEqual(Array.from(context.getHistoryChangesForScope(entry, scope), change => change.category), [scope]);
  }
});

test("a legacy mixed session does not apply its account category to every change", () => {
  const context = helperContext({
    SAFETY_PERIOD_TYPE: "safety",
    FIVE_S_PERIOD_TYPE: "5s",
    AUDIT_LOG_SCOPE_OPTIONS: [
      { value: "safety" }, { value: "fiveSFindings" }, { value: "fiveSScoring" },
      { value: "catalog" }, { value: "accounts" },
    ],
    normalizeCatalogType: value => value === "safety" ? "safety" : "5s",
    normalizeAuditLogScope: value => value,
    getHistoryEntryScope: entry => entry?.scope || "5s",
    getAuditAction: () => "Sửa",
    getHistoryChangeText: () => "Phiên đăng nhập có thay đổi",
    isMeaningfulAuditItem: () => true,
  });
  vm.runInContext(readFunction("getAuditChangeCategory"), context);
  vm.runInContext(readFunction("getAuditChanges"), context);
  vm.runInContext(readFunction("getHistoryChangesForScope"), context);

  const entry = {
    category: "accounts",
    sectionLabel: "Phiên đăng nhập",
    changes: [
      { section: "Đánh giá an toàn", label: "Báo cáo đánh giá an toàn", action: "Thêm" },
      { section: "Chấm điểm 5S", label: "Điểm chấm", action: "Sửa" },
      { section: "Tài khoản và quyền", label: "Vai trò", action: "Sửa" },
    ],
  };
  assert.deepEqual(Array.from(context.getHistoryChangesForScope(entry, "accounts"), change => change.label), ["Vai trò"]);
  assert.deepEqual(Array.from(context.getHistoryChangesForScope(entry, "safety"), change => change.label), ["Báo cáo đánh giá an toàn"]);
  assert.deepEqual(Array.from(context.getHistoryChangesForScope(entry, "fiveSScoring"), change => change.label), ["Điểm chấm"]);
});

test("buildAuditOperations reconstructs legacy raw 5S score, finding, safety, and account logs into clear timestamped operations", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  const extractConst = (name) => {
    const match = source.match(new RegExp(`  const ${name} = [^]*?;\\n`));
    assert.ok(match, `Const ${name} should exist`);
    return match[0];
  };
  const context = helperContext({
    SAFETY_PERIOD_TYPE: "safety",
    FIVE_S_PERIOD_TYPE: "5s",
    activeHistoryScope: "fiveSScoring",
    AUDIT_LOG_SCOPE_OPTIONS: [
      { value: "safety", label: "Đánh giá an toàn" },
      { value: "fiveSFindings", label: "Vấn đề 5S" },
      { value: "fiveSScoring", label: "Bảng điểm 5S" },
      { value: "catalog", label: "Danh mục" },
      { value: "accounts", label: "Tài khoản" },
    ],
    SCORE_SOURCE_OPTIONS: [
      { value: "assessor", label: "Assessor chấm" },
      { value: "self", label: "Quản lý zone tự đánh giá" },
      { value: "at5s", label: "Ban AT - 5S chấm" },
      { value: "departmentHead", label: "Trưởng phòng chấm" },
    ],
    DEFAULT_ITEMS: [
      { id: "a1", code: "(A1)", name: "Đường đi bộ", criteria: [{ id: "phan-loai", label: "Phân loại" }, { id: "sap-xep", label: "Sắp xếp" }, { id: "lau-don", label: "Lau dọn" }] },
      { id: "c2", code: "(C2)", name: "Thiết bị máy móc sản xuất", criteria: [{ id: "lau-don", label: "Lau dọn" }] },
    ],
    state: {
      accounts: [
        { id: "acc-1", username: "tienvv", displayName: "Mr Tiến", employeeCode: "201" },
        { id: "account-admin-001", username: "duongbichngoc", displayName: "Đường Bích Ngọc", role: "admin" },
      ],
      areas: [{ id: "z121", code: "12.1", scorerName: "Mr Tiến", departmentHead: "Mr Hòa" }],
      safetyAreas: [{ id: "sz1", code: "1", scorerName: "Mr Công" }],
      managers: [],
      safetyManagers: [],
      assessors: [],
      safetyAssessors: [],
      at5sMembers: [],
      periods: [{ id: "period-5s-2026-11", month: 11, year: 2026 }],
      scores: [],
      history: [],
    },
    auditLogFilters: { scope: "fiveSScoring", search: "", from: "2026-12-01", to: "2026-12-03", action: "", zone: "" },
    escapeHtml: (v) => String(v ?? ""),
    formatDateDisplay: (iso) => (/^(\d{4})-(\d{2})-(\d{2})$/.test(String(iso || "")) ? String(iso).replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1") : ""),
    normalizeCatalogType: (v) => (v === "safety" ? "safety" : "5s"),
    normalizeAuditLogScope: (v) => v,
    normalizeScoreSource: (v) => v || "assessor",
    auditLogScopeLabel: (v) => v,
    getHistoryEntryScope: (e) => e?.scope || "5s",
    getAuditAction: (e) => e?.action || "Sửa",
    getHistoryChangeText: (e) => e?.changeLabel || "Thay đổi",
    resolveHistoryEntryEmployeeCode: (e) => e?.employeeCode || "",
    getPeriod: (id) => (id === "period-5s-2026-11" ? { id, month: 11, year: 2026 } : null),
    periodLabel: (p) => (p ? `Tháng ${p.month}/${p.year}` : ""),
    getAreasForPeriod: () => [{ id: "z121", code: "12.1", scorerName: "Mr Tiến", departmentHead: "Mr Hòa" }],
    getAreaForPeriod: () => ({ id: "z121", code: "12.1", scorerName: "Mr Tiến" }),
    getManagerForPeriod: () => null,
    formatScoreRecord: (s) => (s ? String(s.score) : ""),
  });

  for (const cname of ["AUDIT_IGNORED_DISPLAY_LABELS", "AUDIT_LEGACY_FIELD_TRANSLATIONS", "AUDIT_CRITERIA_MAP", "AUDIT_CALENDAR_ICON_SVG", "auditLookupCache", "auditScopeOperationsCache"]) {
    vm.runInContext(extractConst(cname), context);
  }
  for (const fname of [
    "isMeaningfulAuditItem", "getAuditChangeCategory", "getAuditChanges", "getHistoryChangesForScope",
    "createAuditLookupIndex", "getAuditLookupIndex",
    "formatAuditDateTimeParts", "translateAuditFieldLabel", "isTechnicalAuditSlug", "resolveAuditAccountDisplay",
    "resolveAuditScoreSourceText", "resolveAuditFiveSItemSummary", "resolveAuditZoneColumnMeta",
    "formatAuditScoreText", "normalizeAuditDisplayValue", "resolveAuditEntryActor", "auditActionBadgeText",
    "buildScoreAuditOperationsForEntry", "buildGeneralAuditOperationsForEntry", "buildAuditOperations",
    "renderAuditDateFilterInput", "renderAuditFilterToolbar",
  ]) {
    vm.runInContext(readFunction(fname), context);
  }

  // Legacy raw 5S score session (like Screenshot 2)
  const legacyScoreEntry = {
    id: "srv-1",
    username: "tienvv",
    userName: "Mr Tiến",
    employeeCode: "201",
    timestamp: "2026-12-02T08:49:40.000Z",
    changes: [
      { category: "fiveSScoring", section: "Chấm điểm 5S", action: "Thêm", label: "id", target: "Zone 12.1 · score-mx5vjyw3-hrub3y", before: "", after: "score-mx5vjyw3-hrub3y", periodId: "period-5s-2026-11", timestamp: "2026-12-02T08:49:40.000Z" },
      { category: "fiveSScoring", section: "Chấm điểm 5S", action: "Thêm", label: "period Id", target: "Zone 12.1 · score-mx5vjyw3-hrub3y", before: "", after: "period-5s-2026-11", periodId: "period-5s-2026-11", timestamp: "2026-12-02T08:49:40.000Z" },
      { category: "fiveSScoring", section: "Chấm điểm 5S", action: "Thêm", label: "Zone", target: "Zone 12.1 · score-mx5vjyw3-hrub3y", before: "", after: "Zone 12.1", periodId: "period-5s-2026-11", timestamp: "2026-12-02T08:49:40.000Z" },
      { category: "fiveSScoring", section: "Chấm điểm 5S", action: "Thêm", label: "item Id", target: "Zone 12.1 · score-mx5vjyw3-hrub3y", before: "", after: "a1", periodId: "period-5s-2026-11", timestamp: "2026-12-02T08:49:40.000Z" },
      { category: "fiveSScoring", section: "Chấm điểm 5S", action: "Thêm", label: "criterion Id", target: "Zone 12.1 · score-mx5vjyw3-hrub3y", before: "", after: "lau-don", periodId: "period-5s-2026-11", timestamp: "2026-12-02T08:49:40.000Z" },
      { category: "fiveSScoring", section: "Chấm điểm 5S", action: "Thêm", label: "Loại phiếu", target: "Zone 12.1 · score-mx5vjyw3-hrub3y", before: "", after: "self", periodId: "period-5s-2026-11", timestamp: "2026-12-02T08:49:40.000Z" },
      { category: "fiveSScoring", section: "Chấm điểm 5S", action: "Thêm", label: "score Date", target: "Zone 12.1 · score-mx5vjyw3-hrub3y", before: "", after: "(trống)", periodId: "period-5s-2026-11", timestamp: "2026-12-02T08:49:40.000Z" },
      { category: "fiveSScoring", section: "Chấm điểm 5S", action: "Thêm", label: "Điểm", target: "Zone 12.1 · score-mx5vjyw3-hrub3y", before: "", after: "4", periodId: "period-5s-2026-11", timestamp: "2026-12-02T08:49:40.000Z" },
    ],
  };

  const scoreOps = context.buildAuditOperations([legacyScoreEntry], "fiveSScoring");
  assert.equal(scoreOps.length, 1);
  assert.equal(scoreOps[0].actorName, "Mr Tiến");
  assert.equal(scoreOps[0].employeeCode, "201");
  assert.equal(scoreOps[0].actionAccountText, "Tài khoản: @tienvv");
  assert.equal(scoreOps[0].zone, "Zone 12.1");
  assert.equal(scoreOps[0].itemSummary, "A1 Đường đi bộ, Lau dọn");
  assert.equal(scoreOps[0].headline, "Chấm điểm 5S · A1 Đường đi bộ, Lau dọn");
  assert.equal(scoreOps[0].scoreSourceLabel, "Quản lý Zone tự đánh giá");
  assert.match(scoreOps[0].timeParts.time, /^\d{2}:\d{2}:40$/);
  assert.match(scoreOps[0].timeParts.date, /^\d{2}\/12\/2026$/);
  assert.equal(scoreOps[0].details.length, 1);
  assert.equal(scoreOps[0].details[0].before, "Chưa chấm");
  assert.equal(scoreOps[0].details[0].after, "4 điểm");

  // Legacy raw 5S finding session with countermeasureUpdatedBy / countermeasureUpdatedAt
  const legacyFindingEntry = {
    id: "srv-2",
    username: "duongbichngoc",
    userName: "Đường Bích Ngọc",
    timestamp: "2026-11-27T04:30:47.000Z",
    changes: [
      { category: "fiveSFindings", section: "Vấn đề 5S", action: "Sửa", label: "Biện pháp khắc phục", target: "Zone 6 · Vệ sinh máy đột dập", before: "đ", after: "", timestamp: "2026-11-27T04:30:47.000Z" },
      { category: "fiveSFindings", section: "Vấn đề 5S", action: "Sửa", label: "countermeasure Updated By", target: "Zone 6 · Vệ sinh máy đột dập", before: "account-admin-001", after: "", timestamp: "2026-11-27T04:30:47.000Z" },
      { category: "fiveSFindings", section: "Vấn đề 5S", action: "Sửa", label: "countermeasure Updated At", target: "Zone 6 · Vệ sinh máy đột dập", before: "2026-11-27T04:30:44.058Z", after: "", timestamp: "2026-11-27T04:30:47.000Z" },
    ],
  };
  const findingOps = context.buildAuditOperations([legacyFindingEntry], "fiveSFindings");
  assert.equal(findingOps.length, 1);
  assert.equal(findingOps[0].actionAccountText, "Tài khoản: @duongbichngoc");
  assert.ok(findingOps[0].details.some((d) => d.label === "Tài khoản cập nhật biện pháp khắc phục" && d.before === "Đường Bích Ngọc (@duongbichngoc)"));
  assert.ok(findingOps[0].details.some((d) => d.label === "Thời điểm cập nhật biện pháp khắc phục" && /\d{2}:\d{2}:44 · 27\/11\/2026/.test(d.before)));

  // Legacy safety entry with issue Day / issue Month / created By Account Id
  const legacySafetyEntry = {
    id: "srv-3",
    username: "duongbichngoc",
    userName: "Đường Bích Ngọc",
    timestamp: "2026-11-26T06:20:18.000Z",
    changes: [
      { category: "safety", section: "Đánh giá an toàn", action: "Thêm", label: "Ngày phát hiện", target: "Zone 1 · Dây điện hở", before: "", after: "2026-11-25", timestamp: "2026-11-26T06:20:18.000Z" },
      { category: "safety", section: "Đánh giá an toàn", action: "Thêm", label: "issue Day", target: "Zone 1 · Dây điện hở", before: "", after: "25", timestamp: "2026-11-26T06:20:18.000Z" },
      { category: "safety", section: "Đánh giá an toàn", action: "Thêm", label: "issue Month", target: "Zone 1 · Dây điện hở", before: "", after: "11", timestamp: "2026-11-26T06:20:18.000Z" },
      { category: "safety", section: "Đánh giá an toàn", action: "Thêm", label: "created By Account Id", target: "Zone 1 · Dây điện hở", before: "", after: "account-admin-001", timestamp: "2026-11-26T06:20:18.000Z" },
    ],
  };
  const safetyOps = context.buildAuditOperations([legacySafetyEntry], "safety");
  assert.equal(safetyOps.length, 1);
  assert.ok(!safetyOps[0].details.some((d) => /issue Day|issue Month/i.test(d.label)), "Redundant English issue Day / issue Month should not appear");
  assert.ok(safetyOps[0].details.some((d) => d.label === "Tài khoản tạo" && d.after === "Đường Bích Ngọc (@duongbichngoc)"));

  // Toolbar uses dd/mm/yyyy format and omits Excel export button
  const toolbarHtml = context.renderAuditFilterToolbar(["Zone 1", "Zone 12.1"]);
  assert.match(toolbarHtml, /data-audit-date-display="from" value="01\/12\/2026" placeholder="dd\/mm\/yyyy"/);
  assert.match(toolbarHtml, /data-audit-date-display="to" value="03\/12\/2026" placeholder="dd\/mm\/yyyy"/);
  assert.ok(!toolbarHtml.includes("export-audit-log"), "Excel export button should be removed");
  assert.ok(!toolbarHtml.includes("Xuất Excel"), "Xuất Excel text should be removed");
});
