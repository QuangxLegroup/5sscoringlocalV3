"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const { AuthService } = require("../src/server/services/auth-service");
const { DataService } = require("../src/server/services/data-service");
const safetyLive = require("../modules/pages/safety-live-page");

const ROOT_DIR = path.join(__dirname, "..");

function extractFunction(source, name, indent = "  ") {
  const pattern = new RegExp(`${indent}(?:async )?function ${name}\\([^]*?\\n${indent}}`);
  const match = source.match(pattern);
  assert.ok(match, `Could not extract function ${name}`);
  return match[0];
}

function createServerFixture() {
  const safetyPeriodId = "period-safety-2026-11";
  const fiveSPeriodId = "period-5s-2026-11";
  const areas = [
    {
      id: "zone1",
      code: "1",
      name: "Zone 1",
      scorerId: "mgr1",
      departmentHead: "Mr Head",
      departmentHeadEmployeeCode: "200",
      assessorId: "assessorSafety1",
      assessorIds: ["assessorSafety1"],
    },
    {
      id: "zone2",
      code: "2",
      name: "Zone 2",
      scorerId: "mgr2",
      departmentHead: "Mrs Other",
      departmentHeadEmployeeCode: "300",
      assessorId: "assessorSafety1",
      assessorIds: ["assessorSafety1"],
    },
  ];

  const admin = { id: "acc-admin", username: "admin", role: "admin", name: "Admin" };
  const viewer = { id: "acc-viewer", username: "viewer", role: "viewer", name: "Viewer" };
  const zoneOwnerSafety = {
    id: "acc-mgr1",
    username: "mgr1",
    role: "zoneOwner",
    accessTypes: ["safety"],
    rolesByType: { safety: "zoneOwner" },
    safetyScorerId: "mgr1",
    safetyAreaIds: ["zone1"],
    employeeCode: "101",
    name: "Zone Manager 1",
  };
  const zoneOwner5SOnly = {
    id: "acc-mgr2",
    username: "mgr2",
    role: "zoneOwner",
    accessTypes: ["5s"],
    rolesByType: { "5s": "zoneOwner" },
    fiveSScorerId: "mgr2",
    fiveSAreaIds: ["zone2"],
    employeeCode: "102",
    name: "Zone Manager 2 (5S)",
  };
  const assessorSafety = {
    id: "acc-assessor-safety",
    username: "assessorSafety1",
    role: "assessorSafety",
    accessTypes: ["safety"],
    rolesByType: { safety: "assessorSafety" },
    safetyAssessorId: "assessorSafety1",
    name: "Safety Assessor",
  };
  const assessor5s = {
    id: "acc-assessor-5s",
    username: "assessor5s1",
    role: "assessor5s",
    accessTypes: ["5s"],
    rolesByType: { "5s": "assessor5s" },
    fiveSAssessorId: "assessor5s1",
    name: "5S Assessor",
  };
  const at5s = {
    id: "acc-at5s",
    username: "at5s1",
    role: "at5s",
    accessTypes: ["safety", "5s"],
    rolesByType: { safety: "at5s", "5s": "at5s" },
    name: "Ban AT-5S",
  };
  const departmentHead = {
    id: "acc-head",
    username: "head1",
    role: "departmentHead",
    accessTypes: ["safety"],
    rolesByType: { safety: "departmentHead" },
    employeeCode: "200",
    name: "Mr Head",
  };

  let root = {
    activeSafetyPeriodId: safetyPeriodId,
    activeFiveSPeriodId: fiveSPeriodId,
    periods: {
      [safetyPeriodId]: {
        id: safetyPeriodId,
        type: "safety",
        year: 2026,
        month: 11,
        archived: false,
        settingsSnapshot: {
          areas,
          managers: [
            { id: "mgr1", name: "Zone Manager 1", employeeCode: "101" },
            { id: "mgr2", name: "Zone Manager 2 (5S)", employeeCode: "102" },
          ],
          assessors: [{ id: "assessorSafety1", name: "Safety Assessor" }],
        },
      },
      [fiveSPeriodId]: {
        id: fiveSPeriodId,
        type: "5s",
        year: 2026,
        month: 11,
        archived: false,
        settingsSnapshot: {
          areas,
          managers: [
            { id: "mgr1", name: "Zone Manager 1", employeeCode: "101" },
            { id: "mgr2", name: "Zone Manager 2 (5S)", employeeCode: "102" },
          ],
          assessors: [{ id: "assessor5s1", name: "5S Assessor" }],
        },
      },
    },
    safetyRecords: {
      "existing-regular": {
        id: "existing-regular",
        periodId: safetyPeriodId,
        areaId: "zone1",
        issueDate: "2026-11-05",
        note: "Regular safety issue",
        issueStatus: "open",
        issueCount: 1,
        evaluationMode: "assessment",
        accountUsername: assessorSafety.username,
        createdByAccountId: assessorSafety.id,
        createdAt: "2026-11-05T08:00:00.000Z",
      },
      "existing-self": {
        id: "existing-self",
        periodId: safetyPeriodId,
        areaId: "zone1",
        issueDate: "2026-11-06",
        note: "Existing self safety issue",
        issueStatus: "open",
        issueCount: 1,
        evaluationMode: "self",
        accountUsername: zoneOwnerSafety.username,
        createdByAccountId: zoneOwnerSafety.id,
        createdAt: "2026-11-06T08:00:00.000Z",
      },
    },
    accounts: [admin, viewer, zoneOwnerSafety, zoneOwner5SOnly, assessorSafety, assessor5s, at5s, departmentHead],
  };

  const repository = {
    dataDir: __dirname,
    async readRoot() {
      return structuredClone(root);
    },
    async updateRoot(update) {
      root = await update(structuredClone(root));
      return structuredClone(root);
    },
  };
  const authService = new AuthService({ repository, secret: "self-safety-test-secret" });
  const service = new DataService({ repository, authService });
  return {
    service,
    safetyPeriodId,
    accounts: { admin, viewer, zoneOwnerSafety, zoneOwner5SOnly, assessorSafety, assessor5s, at5s, departmentHead },
    getRoot: () => root,
  };
}

function buildSelfRecord(id, periodId, areaId, account) {
  return {
    id,
    periodId,
    areaId,
    issueDate: "2026-11-10",
    issueDay: "10",
    issueMonth: "11",
    note: "Tự phát hiện nguy cơ trượt ngã",
    issueType: "4-Rơi,ngã",
    issueLevel: "B",
    issueStatus: "open",
    issueCount: 1,
    evaluationMode: "self",
    accountUsername: account.username,
    createdByAccountId: account.id,
    createdAt: "2026-11-10T09:00:00.000Z",
    improvementContent: "",
    afterPhotoDataUrl: "",
    actionOwner: "",
    actionPlan: "",
    completionDate: "",
  };
}

test("Backend: Zone Managers and Admin can create/edit/delete self-safety evaluations; all other roles are blocked with 403", async () => {
  const { service, safetyPeriodId, accounts, getRoot } = createServerFixture();

  // 1. Zone Manager (Safety) CAN create, edit, and delete their own self-safety record
  await service.writeData({
    operation: "set",
    path: "safetyRecords/self-by-mgr1",
    value: buildSelfRecord("self-by-mgr1", safetyPeriodId, "zone1", accounts.zoneOwnerSafety),
  }, { account: accounts.zoneOwnerSafety, rawAccount: accounts.zoneOwnerSafety });
  assert.equal(getRoot().safetyRecords["self-by-mgr1"].evaluationMode, "self");

  await service.writeData({
    operation: "update",
    path: "safetyRecords/self-by-mgr1",
    value: { note: "Cập nhật nội dung tự đánh giá", evaluationMode: "self" },
  }, { account: accounts.zoneOwnerSafety, rawAccount: accounts.zoneOwnerSafety });
  assert.equal(getRoot().safetyRecords["self-by-mgr1"].note, "Cập nhật nội dung tự đánh giá");

  // 2. Zone Manager (5S-only) CAN ALSO create a self-safety record
  await service.writeData({
    operation: "set",
    path: "safetyRecords/self-by-mgr2",
    value: buildSelfRecord("self-by-mgr2", safetyPeriodId, "zone2", accounts.zoneOwner5SOnly),
  }, { account: accounts.zoneOwner5SOnly, rawAccount: accounts.zoneOwner5SOnly });
  assert.equal(getRoot().safetyRecords["self-by-mgr2"].evaluationMode, "self");

  // 3. Admin CAN create, edit, and delete self-safety records across all Zones
  await service.writeData({
    operation: "set",
    path: "safetyRecords/self-by-admin",
    value: {
      ...buildSelfRecord("self-by-admin", safetyPeriodId, "zone1", accounts.admin),
      improvementContent: "Admin ghi nhận kèm biện pháp khắc phục",
    },
  }, { account: accounts.admin, rawAccount: accounts.admin });
  assert.equal(getRoot().safetyRecords["self-by-admin"].evaluationMode, "self");

  await service.writeData({
    operation: "update",
    path: "safetyRecords/self-by-admin",
    value: { note: "Admin cập nhật tự đánh giá", evaluationMode: "self" },
  }, { account: accounts.admin, rawAccount: accounts.admin });
  assert.equal(getRoot().safetyRecords["self-by-admin"].note, "Admin cập nhật tự đánh giá");

  await service.writeData({
    operation: "remove",
    path: "safetyRecords/self-by-admin",
  }, { account: accounts.admin, rawAccount: accounts.admin });
  assert.equal(getRoot().safetyRecords["self-by-admin"], undefined);

  // 4. Viewer, Safety Assessor, 5S Assessor, Ban AT-5S, Department Head CANNOT create self-safety records
  const forbiddenCreators = [
    accounts.viewer,
    accounts.assessorSafety,
    accounts.assessor5s,
    accounts.at5s,
    accounts.departmentHead,
  ];
  for (const actor of forbiddenCreators) {
    await assert.rejects(
      service.writeData({
        operation: "set",
        path: `safetyRecords/self-forbidden-${actor.username}`,
        value: buildSelfRecord(`self-forbidden-${actor.username}`, safetyPeriodId, "zone1", actor),
      }, { account: actor, rawAccount: actor }),
      { statusCode: 403 },
      `${actor.role} must NOT be allowed to create self-safety evaluation`
    );
  }

  // 5. Zone Manager CANNOT create or move self-safety records in another Zone they do NOT manage (403)
  await assert.rejects(
    service.writeData({
      operation: "set",
      path: "safetyRecords/self-mgr1-foreign-zone2",
      value: buildSelfRecord("self-mgr1-foreign-zone2", safetyPeriodId, "zone2", accounts.zoneOwnerSafety),
    }, { account: accounts.zoneOwnerSafety, rawAccount: accounts.zoneOwnerSafety }),
    { statusCode: 403 },
    "Zone 1 Manager must NOT be allowed to create self-safety evaluation in Zone 2"
  );

  await assert.rejects(
    service.writeData({
      operation: "update",
      path: "safetyRecords/self-by-mgr1",
      value: { areaId: "zone2", evaluationMode: "self" },
    }, { account: accounts.zoneOwnerSafety, rawAccount: accounts.zoneOwnerSafety }),
    { statusCode: 403 },
    "Zone 1 Manager must NOT be allowed to move their self-safety record to Zone 2"
  );

  await assert.rejects(
    service.writeData({
      operation: "set",
      path: "safetyRecords/self-mgr2-foreign-zone1",
      value: buildSelfRecord("self-mgr2-foreign-zone1", safetyPeriodId, "zone1", accounts.zoneOwner5SOnly),
    }, { account: accounts.zoneOwner5SOnly, rawAccount: accounts.zoneOwner5SOnly }),
    { statusCode: 403 },
    "Zone 2 Manager (5S) must NOT be allowed to create self-safety evaluation in Zone 1"
  );

  // 6. Zone Manager CAN delete their own self-safety record
  await service.writeData({
    operation: "remove",
    path: "safetyRecords/self-by-mgr1",
  }, { account: accounts.zoneOwnerSafety, rawAccount: accounts.zoneOwnerSafety });
  assert.equal(getRoot().safetyRecords["self-by-mgr1"], undefined);
});

test("Backend: evaluationMode cannot be flipped on existing records, while Admin can still edit/delete existing self-safety records", async () => {
  const { service, accounts, getRoot } = createServerFixture();

  // Admin cannot flip regular -> self
  await assert.rejects(
    service.writeData({
      operation: "update",
      path: "safetyRecords/existing-regular",
      value: { evaluationMode: "self" },
    }, { account: accounts.admin, rawAccount: accounts.admin }),
    { statusCode: 403 }
  );

  // Admin cannot flip self -> assessment
  await assert.rejects(
    service.writeData({
      operation: "update",
      path: "safetyRecords/existing-self",
      value: { evaluationMode: "assessment" },
    }, { account: accounts.admin, rawAccount: accounts.admin }),
    { statusCode: 403 }
  );

  // Zone Manager cannot flip self -> assessment
  await assert.rejects(
    service.writeData({
      operation: "update",
      path: "safetyRecords/existing-self",
      value: { evaluationMode: "" },
    }, { account: accounts.zoneOwnerSafety, rawAccount: accounts.zoneOwnerSafety }),
    { statusCode: 403 }
  );

  // Admin CAN still edit an existing self-safety record while keeping evaluationMode = "self"
  await service.writeData({
    operation: "update",
    path: "safetyRecords/existing-self",
    value: { note: "Admin chỉnh sửa chính tả", evaluationMode: "self" },
  }, { account: accounts.admin, rawAccount: accounts.admin });
  assert.equal(getRoot().safetyRecords["existing-self"].note, "Admin chỉnh sửa chính tả");

  // Department head of zone1 CAN submit countermeasure reply on self-safety record
  await service.writeData({
    operation: "update",
    path: "safetyRecords/existing-self",
    value: {
      improvementContent: "Đã lắp thanh chắn bổ sung",
      improvementResponseBy: accounts.departmentHead.id,
      improvementResponseAt: "2026-11-12T08:00:00.000Z",
      improvementResponsePreviousStatus: "open",
      issueStatus: "closed",
      updatedAt: "2026-11-12T08:00:00.000Z",
    },
  }, { account: accounts.departmentHead, rawAccount: accounts.departmentHead });
  assert.equal(getRoot().safetyRecords["existing-self"].issueStatus, "closed");

  // Admin CAN delete an existing self-safety record
  await service.writeData({
    operation: "remove",
    path: "safetyRecords/existing-self",
  }, { account: accounts.admin, rawAccount: accounts.admin });
  assert.equal(getRoot().safetyRecords["existing-self"], undefined);
});

test("Desktop & Local API: strict isolation between regular Đánh giá AT and Tự đánh giá an toàn + Zone-Manager-only Add permission", () => {
  const appSource = fs.readFileSync(path.join(ROOT_DIR, "app.js"), "utf8");
  const context = vm.createContext({
    ROLE_ZONE_OWNER: "zoneOwner",
    SAFETY_PERIOD_TYPE: "safety",
    FIVE_S_PERIOD_TYPE: "5s",
    SAFETY_EVALUATION_MODE_ASSESSMENT: "assessment",
    SAFETY_EVALUATION_MODE_SELF: "self",
    normalizeAccountRole: (role) => String(role || "").trim(),
    isAdminAccount: (u) => u?.role === "admin",
    isViewerAccount: (u) => u?.role === "viewer",
    getAccountRolesByType: (u) => u?.rolesByType || {},
    getAccountAccessTypes: (u) => u?.accessTypes || [],
    getAccountRoleForType: (u, type) => u?.rolesByType?.[type] || u?.role || "",
    getAccountRolesForType: (u, type) => {
      const r = u?.rolesByType?.[type];
      return r ? [r] : [];
    },
    getActivePeriodId: (type) => (type === "safety" ? "p-safety-2026-11" : "p-5s-2026-11"),
    getAreasForPeriod: () => [{ id: "z1", code: "1", name: "Zone 1", scorerId: "mgr1" }],
    getManagersForPeriod: () => [{ id: "mgr1", name: "Manager 1" }],
    accountMatchesEntity: () => false,
    accountOwnsArea: () => false,
    getPeriodsByType: () => [
      { id: "p-safety-2026-11", type: "safety", year: 2026, month: 11 },
      { id: "p-safety-2026-10", type: "safety", year: 2026, month: 10 },
    ],
    getPeriod: (id) => (id === "p-safety-2026-10" ? { id, year: 2026, month: 10 } : { id, year: 2026, month: 11 }),
    getAreaForPeriod: () => ({ id: "z1", code: "1", name: "Zone 1" }),
    isReportableSafetyArea: (area) => Boolean(area && String(area.code) !== "27"),
    getItem: () => null,
    getCriterion: () => null,
    getSafetyRecordIssueDate: (rec) => rec.issueDate || "",
    getSafetyRecordIssueYear: (rec) => Number(String(rec.issueDate || "").slice(0, 4)) || 2026,
    getSafetyIssueMonth: (row) => Number(String(row?.score?.issueDate || "").slice(5, 7)) || 0,
    getIssueMonth: (row) => Number(String(row?.score?.issueDate || "").slice(5, 7)) || 0,
    getSafetyRecordMonthNumber: (rec) => Number(String(rec.issueDate || "").slice(5, 7)),
    getSafetyRecordYear: (rec) => String(rec.issueDate || "").slice(0, 4),
    getSafetyTimeline: () => ({ implemented: [], completed: [] }),
    compareSafetyRecords: (a, b) => String(a.id).localeCompare(String(b.id)),
    getCurrentSafetyYear: () => "2026",
    todayIsoDate: () => "2026-11-10",
    state: {
      safetyRecords: [
        { id: "reg-1", periodId: "p-safety-2026-11", areaId: "z1", issueDate: "2026-09-04", note: "Regular issue" },
        { id: "self-1", periodId: "p-safety-2026-10", areaId: "z1", issueDate: "2026-08-18", note: "Self issue", evaluationMode: "self" },
      ],
    },
  });

  vm.runInContext(extractFunction(appSource, "canAddSelfSafetyEvaluation"), context);
  vm.runInContext(extractFunction(appSource, "getSafetyRowsForYear"), context);
  vm.runInContext(extractFunction(appSource, "getSafetyFilterYears"), context);
  vm.runInContext(extractFunction(appSource, "getSafetyFilterMonths"), context);

  // Add permission: Zone Manager and Admin only
  assert.equal(context.canAddSelfSafetyEvaluation({ role: "zoneOwner", accessTypes: ["safety"], rolesByType: { safety: "zoneOwner" } }), true);
  assert.equal(context.canAddSelfSafetyEvaluation({ role: "zoneOwner", accessTypes: ["5s"], rolesByType: { "5s": "zoneOwner" } }), true);
  assert.equal(context.canAddSelfSafetyEvaluation({ role: "admin" }), true, "Admin MUST have full add/edit/delete rights on Tự đánh giá an toàn");
  assert.equal(context.canAddSelfSafetyEvaluation({ role: "viewer" }), false);
  assert.equal(context.canAddSelfSafetyEvaluation({ role: "assessorSafety", accessTypes: ["safety"], rolesByType: { safety: "assessorSafety" } }), false);
  assert.equal(context.canAddSelfSafetyEvaluation({ role: "at5s", accessTypes: ["safety"], rolesByType: { safety: "at5s" } }), false);
  assert.equal(context.canAddSelfSafetyEvaluation({ role: "departmentHead", accessTypes: ["safety"], rolesByType: { safety: "departmentHead" } }), false);

  // Data isolation: regular excludes self, self excludes regular
  const regularRows = context.getSafetyRowsForYear("2026", {});
  assert.deepEqual(regularRows.map((r) => r.score.id), ["reg-1"]);
  const regularMonths = context.getSafetyFilterMonths("2026", {});
  assert.equal(regularMonths.includes(9), true);
  assert.equal(regularMonths.includes(8), false);

  const selfRows = context.getSafetyRowsForYear("2026", { evaluationMode: "self" });
  assert.deepEqual(selfRows.map((r) => r.score.id), ["self-1"]);
  const selfMonths = context.getSafetyFilterMonths("2026", { evaluationMode: "self" });
  assert.equal(selfMonths.includes(8), true);
  assert.equal(selfMonths.includes(9), false);
});

test("Mobile: 4-tab layout includes Tự đánh giá AT in 2 rows (5S row 1, AT row 2) and strictly isolates records & permissions", () => {
  const mobileSource = fs.readFileSync(path.join(ROOT_DIR, "modules", "pages", "mobile-prototype.js"), "utf8");
  assert.ok(mobileSource.includes('id="mobileTabBtnSelfSafety"'), "Mobile must define Tự đánh giá AT tab button");
  assert.ok(mobileSource.includes('id="mobileScreenSelfSafety"'), "Mobile must define Tự đánh giá AT screen pane");
  assert.ok(mobileSource.includes("<span>Đánh Giá AT</span>"), "Mobile safety tab label must be Đánh Giá AT");
  assert.ok(mobileSource.includes("<span>Tự đánh giá AT</span>"), "Mobile self-safety tab label must be Tự đánh giá AT");
  const idx5s = mobileSource.indexOf('id="mobileTabBtn5S"');
  const idxFindings = mobileSource.indexOf('id="mobileTabBtnFindings"');
  const idxSafety = mobileSource.indexOf('id="mobileTabBtnSafety"');
  const idxSelfSafety = mobileSource.indexOf('id="mobileTabBtnSelfSafety"');
  assert.ok(idx5s > 0 && idx5s < idxFindings && idxFindings < idxSafety && idxSafety < idxSelfSafety,
    "Mobile tabs must be ordered: Row 1 (Chấm Điểm 5S, Vấn đề 5S), Row 2 (Đánh Giá AT, Tự đánh giá AT)");

  const context = vm.createContext({});
  vm.runInContext(extractFunction(mobileSource, "isSelfSafetyRecord"), context);
  vm.runInContext(extractFunction(mobileSource, "filterSafetyRecordsByMode"), context);
  vm.runInContext(extractFunction(mobileSource, "checkSelfSafetyPermission"), context);

  const sample = [
    { id: "a", note: "Regular" },
    { id: "b", note: "Regular explicit", evaluationMode: "assessment" },
    { id: "c", note: "Self eval", evaluationMode: "self" },
  ];
  assert.deepEqual(context.filterSafetyRecordsByMode(sample, "assessment").map((r) => r.id), ["a", "b"]);
  assert.deepEqual(context.filterSafetyRecordsByMode(sample, "self").map((r) => r.id), ["c"]);

  assert.equal(context.checkSelfSafetyPermission({ currentUser: { role: "admin" }, isAdminAccount: () => true, canAddSelfSafetyEvaluation: () => true }), true);
  assert.equal(context.checkSelfSafetyPermission({ currentUser: { role: "zoneOwner" }, isAdminAccount: () => false, canAddSelfSafetyEvaluation: () => true }), true);
  assert.equal(context.checkSelfSafetyPermission({ currentUser: { role: "assessorSafety" }, isAdminAccount: () => false, canAddSelfSafetyEvaluation: () => false }), false);
});

test("SafetyLive: supports all 7 non-empty combinations of Đánh giá AT, Vấn đề 5S, and Tự đánh giá an toàn", () => {
  const areas = [
    { id: "area-1", code: "1", name: "Xưởng A", departmentName: "Cơ khí" },
    { id: "area-2", code: "2", name: "Xưởng B", departmentName: "Hàn" },
    { id: "area-3", code: "3", name: "Kho C", departmentName: "Kho" },
    { id: "area-hidden", code: "27", name: "Khu ẩn", departmentName: "Ẩn" },
  ];
  const periods = [
    { id: "p-safety-2026-11", type: "safety", year: 2026, month: 11 },
    { id: "p-5s-2026-11", type: "5s", year: 2026, month: 11 },
  ];

  const safetyRecords = [
    { id: "at-open", periodId: "p-safety-2026-11", areaId: "area-1", issueDate: "2026-11-01", issueStatus: "open", issueLevel: "A", note: "Lỗi Đánh giá AT" },
    { id: "self-open", periodId: "p-safety-2026-11", areaId: "area-2", issueDate: "2026-11-05", issueStatus: "open", issueLevel: "B", note: "Lỗi Tự đánh giá AT", evaluationMode: "self" },
    { id: "self-closed", periodId: "p-safety-2026-11", areaId: "area-2", issueDate: "2026-11-06", issueStatus: "closed", issueLevel: "C", note: "Tự đánh giá đã đóng", evaluationMode: "self" },
    { id: "self-zone27", periodId: "p-safety-2026-11", areaId: "area-hidden", issueDate: "2026-11-07", issueStatus: "open", issueLevel: "A", note: "Tự đánh giá Zone 27", evaluationMode: "self" },
  ];

  const fiveSFindings = [
    {
      id: "sheet-1",
      periodId: "p-5s-2026-11",
      areaId: "area-3",
      inspectionDate: "2026-11-09",
      rows: [
        { problem: "Thiếu vạch kẻ đường", fiveS: "S2", location: "Lối đi", countermeasure: "", progress: 0 },
        { problem: "Đã xong 5S", fiveS: "S3", location: "Bàn máy", countermeasure: "Đã lau sạch", progress: 100 },
      ],
    },
  ];

  const context = {
    FIVE_S_PERIOD_TYPE: "5s",
    state: { safetyRecords, fiveSFindings },
    getPeriod: (id) => periods.find((p) => p.id === id) || null,
    getPeriodsByType: (type) => periods.filter((p) => p.type === type),
    getAreaForPeriod: (pid, aid) => areas.find((a) => a.id === aid) || null,
    getAreasForPeriod: () => areas,
    getSafetyDepartmentForArea: (area) => area?.departmentName || "",
    getSafetyRecordIssueDate: (r) => r.issueDate,
    getIssueStatusLabel: (s) => s,
  };

  // All 7 combinations: 1 of 3, 2 of 3, and all 3
  const cases = [
    { sources: ["safety"], expectedIds: ["at-open"], expectedZoneCodes: ["1"] },
    { sources: ["fiveS"], expectedIds: ["5s:sheet-1:0"], expectedZoneCodes: ["3"] },
    { sources: ["selfSafety"], expectedIds: ["self-open"], expectedZoneCodes: ["2"] },
    { sources: ["safety", "fiveS"], expectedIds: ["at-open", "5s:sheet-1:0"], expectedZoneCodes: ["1", "3"] },
    { sources: ["safety", "selfSafety"], expectedIds: ["at-open", "self-open"], expectedZoneCodes: ["1", "2"] },
    { sources: ["fiveS", "selfSafety"], expectedIds: ["self-open", "5s:sheet-1:0"], expectedZoneCodes: ["2", "3"] },
    { sources: ["safety", "fiveS", "selfSafety"], expectedIds: ["at-open", "self-open", "5s:sheet-1:0"], expectedZoneCodes: ["1", "2", "3"] },
  ];

  for (const tc of cases) {
    const filtered = safetyLive.filterIssues(safetyRecords, { sources: tc.sources }, context);
    const actualIds = filtered.map((item) => item.id).sort();
    assert.deepEqual(actualIds, [...tc.expectedIds].sort(), `Mismatch for sources=${JSON.stringify(tc.sources)}`);

    // Closed self-safety and Zone 27 self-safety must NEVER appear
    assert.equal(actualIds.includes("self-closed"), false);
    assert.equal(actualIds.includes("self-zone27"), false);

    // Check sourceType tagging
    const selfItem = filtered.find((item) => item.id === "self-open");
    if (selfItem) assert.equal(selfItem.sourceType, "selfSafety");
    const regularItem = filtered.find((item) => item.id === "at-open");
    if (regularItem) assert.equal(regularItem.sourceType, "safety");

    // Dynamic filter options must match the selected subset of sources
    const options = safetyLive.getAvailableFilterOptions(safetyRecords, context, { sources: tc.sources });
    assert.deepEqual(options.zones.map((z) => z.code), tc.expectedZoneCodes, `Zone options mismatch for ${JSON.stringify(tc.sources)}`);
  }

  // Backward compatibility & fallback
  assert.deepEqual(safetyLive.normalizeLiveSources({}), ["safety"]);
  assert.deepEqual(safetyLive.normalizeLiveSources({ sources: [] }), ["safety"]);
  assert.deepEqual(safetyLive.normalizeLiveSources({ source: "all" }), ["safety", "fiveS", "selfSafety"]);
  assert.deepEqual(safetyLive.normalizeLiveSources({ ...safetyLive.DEFAULT_SETTINGS, source: "fiveS" }), ["fiveS"]);
  assert.deepEqual(safetyLive.normalizeLiveSources({ ...safetyLive.DEFAULT_SETTINGS, source: "selfSafety" }), ["selfSafety"]);
});

test("UserGuideContent: includes Đánh giá AT and Tự đánh giá AT sections alongside 5S guides", () => {
  const guideCode = fs.readFileSync(path.join(ROOT_DIR, "modules", "pages", "user-guide-content.js"), "utf8");
  const mockWindow = { crypto: { randomUUID: () => "guide-uuid" } };
  const ctx = vm.createContext({ window: mockWindow, globalThis: mockWindow });
  vm.runInContext(guideCode, ctx);

  const guideApi = mockWindow.UserGuideContent;
  assert.deepEqual(
    Array.from(guideApi.sections, (s) => ({ id: s.id, label: s.label })),
    [
      { id: "safety", label: "Đánh giá AT" },
      { id: "self-safety", label: "Tự đánh giá AT" },
      { id: "5s", label: "Chấm điểm 5S" },
      { id: "findings", label: "Vấn đề 5S" },
    ]
  );

  const renderedSelf = guideApi.renderGuide("self-safety", guideApi.defaults());
  assert.ok(renderedSelf.includes("Tự đánh giá AT"), "Rendered guide must include Tự đánh giá AT eyebrow");
  const editorHtml = guideApi.renderEditor(guideApi.defaults());
  assert.ok(editorHtml.includes('data-guide-tab="self-safety"'), "Guide editor must include self-safety tab");
  assert.ok(editorHtml.includes("Đánh giá AT") && editorHtml.includes("Tự đánh giá AT"));
});

test("Desktop & Mobile: getSelfSafetyOwnedAreaIds restricts Zone Managers strictly to Zones they manage (excluding Dept Head & Assessor zones)", () => {
  const appSource = fs.readFileSync(path.join(ROOT_DIR, "app.js"), "utf8");
  const safetyAreas = [
    { id: "s-z1", code: "1", templateCode: "1", scorerId: "m1", departmentHead: "Mgr 1", departmentHeadEmployeeCode: "101", assessorIds: ["asr1"] },
    { id: "s-z2", code: "2", templateCode: "2", scorerId: "m2", departmentHead: "Mgr 1", departmentHeadEmployeeCode: "101", assessorIds: ["asr1"] },
    { id: "s-z27", code: "27", templateCode: "27", scorerId: "m1" },
  ];
  const fiveSAreas = [
    { id: "5s-z1", code: "1", scorerId: "m1" },
    { id: "5s-z2", code: "2", scorerId: "m2" },
  ];
  const managers = [
    { id: "m1", name: "Mgr 1", employeeCode: "101" },
    { id: "m2", name: "Mgr 2", employeeCode: "102" },
  ];
  const ctx = vm.createContext({
    ROLE_ZONE_OWNER: "zoneOwner",
    SAFETY_PERIOD_TYPE: "safety",
    FIVE_S_PERIOD_TYPE: "5s",
    currentUser: null,
    isAdminAccount: (u) => u?.role === "admin",
    isViewerAccount: (u) => u?.role === "viewer",
    normalizeAccountRole: (r) => String(r || "").trim(),
    normalizeCatalogType: (t) => (t === "safety" ? "safety" : "5s"),
    getCatalogTypeForPeriod: (pid) => (String(pid).includes("safety") ? "safety" : "5s"),
    getActivePeriodId: (t) => (t === "safety" ? "p-safety" : "p-5s"),
    getCounterpartPeriodIdForReference: (t) => (t === "safety" ? "p-safety" : "p-5s"),
    getAreasForPeriod: (pid) => (pid === "p-safety" ? safetyAreas : fiveSAreas),
    getAreas: (t) => (t === "safety" ? safetyAreas : fiveSAreas),
    getPeriodCatalogManagers: () => managers,
    getSafetyAreaCode: (a) => String(a?.templateCode || a?.code || "").trim(),
    isReportableSafetyArea: (a) => Boolean(a && String(a.templateCode || a.code) !== "27"),
    accountMatchesCatalogPerson: (acc, p) => Boolean(acc?.employeeCode && p?.employeeCode && acc.employeeCode === p.employeeCode),
    accountMatchesDepartmentHeadPerson: (acc, p) => Boolean(acc?.employeeCode && p?.employeeCode && acc.employeeCode === p.employeeCode),
    isAreaManagedByDepartmentHead: (area, acc) => Boolean(acc?.employeeCode && area?.departmentHeadEmployeeCode === acc.employeeCode),
    getAccountRoleForType: (u, t) => u?.rolesByType?.[t] || u?.role || "",
    getAccountPersonId: (u, t) => (t === "safety" ? u?.safetyScorerId : u?.fiveSScorerId) || "",
    getAccountAreaIds: (u, t) => (t === "safety" ? u?.safetyAreaIds : u?.fiveSAreaIds) || [],
  });
  vm.runInContext(extractFunction(appSource, "getManagedCatalogAreasForPeriod"), ctx);
  vm.runInContext(extractFunction(appSource, "getManagedZoneScope"), ctx);
  vm.runInContext(extractFunction(appSource, "getSelfSafetyOwnedAreaIds"), ctx);

  // Mgr 1 is Zone Owner of Zone 1 AND Department Head of Zone 1 & Zone 2 -> Self Safety allows ONLY Zone 1 (never Zone 2 or hidden Zone 27!)
  const mgr1 = { id: "u1", role: "zoneOwner", employeeCode: "101", rolesByType: { safety: "zoneOwner", "5s": "zoneOwner" }, safetyScorerId: "m1" };
  assert.deepEqual([...ctx.getSelfSafetyOwnedAreaIds(mgr1, "p-safety")], ["s-z1"]);

  // Mgr 2 is 5S-only Zone Owner of Zone 2 -> Self Safety cross-links and allows ONLY Safety Zone 2!
  const mgr2 = { id: "u2", role: "zoneOwner", employeeCode: "102", rolesByType: { "5s": "zoneOwner" }, fiveSScorerId: "m2" };
  assert.deepEqual([...ctx.getSelfSafetyOwnedAreaIds(mgr2, "p-safety")], ["s-z2"]);

  // Admin gets ALL reportable zones (Zone 1 & Zone 2, excluding hidden Zone 27)
  assert.deepEqual([...ctx.getSelfSafetyOwnedAreaIds({ id: "u-admin", role: "admin" }, "p-safety")].sort(), ["s-z1", "s-z2"]);

  // Pure Assessor / Viewer get empty set
  assert.deepEqual([...ctx.getSelfSafetyOwnedAreaIds({ id: "u-asr", role: "assessorSafety", employeeCode: "999" }, "p-safety")], []);
  assert.deepEqual([...ctx.getSelfSafetyOwnedAreaIds({ id: "u-view", role: "viewer" }, "p-safety")], []);
});

test("Backend + Desktop + Mobile: Zone Managers can enter both issue (required) and optional countermeasure on self-safety create or add countermeasure on later edit", async () => {
  const { service, safetyPeriodId, accounts, getRoot } = createServerFixture();
  const mgr1 = accounts.zoneOwnerSafety;
  const mgr2 = accounts.zoneOwner5SOnly;

  // 1. Zone 1 Manager creates self-safety record WITH both issue AND full countermeasure (auto-closed without actual dates) -> ALLOWED
  await service.writeData({
    operation: "set",
    path: "safetyRecords/self-with-cm-now",
    value: {
      ...buildSelfRecord("self-with-cm-now", safetyPeriodId, "zone1", mgr1),
      note: "Dây điện máy cắt bị tróc vỏ cách điện",
      improvementContent: "Đã bọc ống gen cách điện và kiểm tra tiếp địa",
      improvementResponseBy: mgr1.id,
      improvementResponseAt: "2026-11-10T09:05:00.000Z",
      improvementResponsePreviousStatus: "open",
      issueStatus: "closed",
      afterPhotoDataUrl: "data:image/png;base64,afterself",
      afterPhotoName: "after-self.png",
      actionOwner: "Nguyễn Văn A",
      actionPlan: "Kiểm tra định kỳ hàng tuần",
      completionDate: "2026-11-12",
      countermeasureDate: "",
      completedDate: "",
    },
  }, { account: mgr1, rawAccount: mgr1 });
  const savedImmediate = getRoot().safetyRecords["self-with-cm-now"];
  assert.equal(savedImmediate.evaluationMode, "self");
  assert.equal(savedImmediate.improvementContent, "Đã bọc ống gen cách điện và kiểm tra tiếp địa");
  assert.equal(savedImmediate.issueStatus, "closed");
  assert.equal(savedImmediate.actionOwner, "Nguyễn Văn A");

  // 2. Zone 2 Manager (5S-only) creates self-safety record WITH issue ONLY (countermeasure left empty), then adds countermeasure later via edit -> ALLOWED
  await service.writeData({
    operation: "set",
    path: "safetyRecords/self-cm-later",
    value: buildSelfRecord("self-cm-later", safetyPeriodId, "zone2", mgr2),
  }, { account: mgr2, rawAccount: mgr2 });
  assert.equal(getRoot().safetyRecords["self-cm-later"].improvementContent, "");
  assert.equal(getRoot().safetyRecords["self-cm-later"].issueStatus, "open");

  await service.writeData({
    operation: "update",
    path: "safetyRecords/self-cm-later",
    value: {
      improvementContent: "Đã vệ sinh dầu mỡ và lắp biển cảnh báo",
      improvementResponseBy: mgr2.id,
      improvementResponseAt: "2026-11-11T10:00:00.000Z",
      improvementResponsePreviousStatus: "open",
      issueStatus: "closed",
      afterPhotoDataUrl: "data:image/png;base64,afterlater",
      afterPhotoName: "after-later.png",
      actionOwner: "Trần Văn B",
      actionPlan: "Kiểm tra cuối ca",
      completionDate: "2026-11-15",
      updatedAt: "2026-11-11T10:00:00.000Z",
    },
  }, { account: mgr2, rawAccount: mgr2 });
  const savedLater = getRoot().safetyRecords["self-cm-later"];
  assert.equal(savedLater.improvementContent, "Đã vệ sinh dầu mỡ và lắp biển cảnh báo");
  assert.equal(savedLater.issueStatus, "closed");

  // 3. Zone Manager CANNOT create self-safety record with blank issue note -> REJECTED (400)
  await assert.rejects(
    service.writeData({
      operation: "set",
      path: "safetyRecords/self-empty-note",
      value: {
        ...buildSelfRecord("self-empty-note", safetyPeriodId, "zone1", mgr1),
        note: "   ",
      },
    }, { account: mgr1, rawAccount: mgr1 }),
    { statusCode: 400 },
    "Self-safety create must require non-empty issue note"
  );

  // 4. Zone Manager STILL CANNOT create regular Đánh giá AT with initial countermeasure -> REJECTED (403)
  await assert.rejects(
    service.writeData({
      operation: "set",
      path: "safetyRecords/regular-with-cm-blocked",
      value: {
        ...buildSelfRecord("regular-with-cm-blocked", safetyPeriodId, "zone1", mgr1),
        evaluationMode: "",
        improvementContent: "Không được nhập đối sách khi tạo mới Đánh giá AT thường",
        improvementResponseBy: mgr1.id,
        improvementResponseAt: "2026-11-10T09:10:00.000Z",
      },
    }, { account: mgr1, rawAccount: mgr1 }),
    { statusCode: 403 },
    "Regular safety evaluation create must keep initial countermeasure restricted to admin"
  );

  // 5. Desktop & Mobile UI source guards enable initial countermeasure ONLY for admin or self-safety create
  const appSource = fs.readFileSync(path.join(ROOT_DIR, "app.js"), "utf8");
  const mobileSource = fs.readFileSync(path.join(ROOT_DIR, "modules/pages/mobile-prototype.js"), "utf8");
  assert.ok(
    appSource.includes("(isAdminAccount(currentUser) || (isSelfMode && canAddForMode))"),
    "Desktop openSafetyRecordForm must enable countermeasure fields on create for Tự đánh giá AT"
  );
  assert.ok(
    mobileSource.includes("(isAdmin || (isSelfMode && canCreateOrEditSafety))")
      && mobileSource.includes("(isSelfMode && !isEditing && checkSelfSafetyPermission(context))"),
    "Mobile self-safety form and submit handler must allow initial countermeasure entry for Zone Managers"
  );
});

test("Runtime Mobile submit: Tự đánh giá AT form submits cleanly without ReferenceError (isAdmin defined) for both Zone Manager and Admin", async () => {
  const mobileSource = fs.readFileSync(path.join(ROOT_DIR, "modules/pages/mobile-prototype.js"), "utf8");
  const { service, safetyPeriodId, accounts, getRoot } = createServerFixture();
  const Timeline = require("../modules/core/safety-timeline");
  const appSource = fs.readFileSync(path.join(ROOT_DIR, "app.js"), "utf8");

  const makeMockEl = (id = "", initialValue = "") => {
    const listeners = {};
    return {
      id,
      value: initialValue,
      innerHTML: "",
      textContent: "",
      disabled: false,
      hidden: false,
      isConnected: true,
      dataset: {},
      style: {},
      files: [],
      classList: {
        _set: new Set(),
        add(...cls) { cls.forEach((c) => this._set.add(c)); },
        remove(...cls) { cls.forEach((c) => this._set.delete(c)); },
        toggle(c, force) { if (force === undefined) { if (this._set.has(c)) this._set.delete(c); else this._set.add(c); } else if (force) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); },
      },
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
      async trigger(type, event = { preventDefault() {}, stopPropagation() {} }) {
        for (const fn of (listeners[type] || [])) {
          await fn(event);
        }
      },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      insertAdjacentHTML() {},
      insertBefore() {},
      remove() {},
      scrollIntoView() {},
      focus() {},
      closest() { return null; },
    };
  };

  for (const actor of [accounts.zoneOwnerSafety, accounts.admin]) {
    const inputs = {
      "#mobileSafetyForm": makeMockEl("mobileSafetyForm"),
      "#mobileSafetyZoneSelect": makeMockEl("mobileSafetyZoneSelect", "zone1"),
      "#mobileSafetyDescription": makeMockEl("mobileSafetyDescription", `Mối nguy tự đánh giá bởi ${actor.username}`),
      "#mobileSafetyIssueDate": makeMockEl("mobileSafetyIssueDate", "2026-11-15"),
      "#mobileSafetyStop6": makeMockEl("mobileSafetyStop6", "4-Rơi,ngã"),
      "#mobileSafetyLevel": makeMockEl("mobileSafetyLevel", "B"),
      "#mobileSafetyFoundChannel": makeMockEl("mobileSafetyFoundChannel", "worker"),
      "#mobileSafetyIssueStatus": makeMockEl("mobileSafetyIssueStatus", "closed"),
      "#mobileSafetyIssueCount": makeMockEl("mobileSafetyIssueCount", "1"),
      "#mobileSafetyIssueFoundBy": makeMockEl("mobileSafetyIssueFoundBy", actor.name),
      "#mobileSafetyEmployeeCode": makeMockEl("mobileSafetyEmployeeCode", actor.employeeCode || ""),
      "#mobileSafetyIssueItemLabel": makeMockEl("mobileSafetyIssueItemLabel", "Nhận diện nguy cơ mất an toàn"),
      "#mobileSafetyImprovementContent": makeMockEl("mobileSafetyImprovementContent", "Đã khắc phục ngay tại hiện trường"),
      "#mobileSafetyActionOwner": makeMockEl("mobileSafetyActionOwner", actor.name),
      "#mobileSafetyActionPlan": makeMockEl("mobileSafetyActionPlan", "Kiểm tra hàng ngày"),
      "#mobileSafetyCompletionDate": makeMockEl("mobileSafetyCompletionDate", "2026-11-16"),
      "#mobileSubmitSafetyBtn": makeMockEl("mobileSubmitSafetyBtn"),
    };
    const screen = makeMockEl("mobileScreenSelfSafety");
    screen.querySelector = (sel) => inputs[sel] || null;
    screen.querySelectorAll = () => [];
    const overlay = makeMockEl("mobileOverlay");
    overlay.querySelector = (sel) => (sel === "#mobileScreenSelfSafety" ? screen : null);
    overlay.querySelectorAll = () => [];

    const toasts = [];
    const savedPayloads = [];
    const statusVm = vm.createContext({
      currentUser: actor,
      canManageSafetyCountermeasure: () => true,
      normalizeIssueStatus: (v) => String(v || "open").trim().toLowerCase() || "open",
    });
    vm.runInContext(extractFunction(appSource, "applySafetyCountermeasureResponseStatus"), statusVm);

    const ctx = {
      currentUser: actor,
      SAFETY_PERIOD_TYPE: "safety",
      FIVE_S_PERIOD_TYPE: "5s",
      state: { safetyRecords: [], deletedSafetyRecords: [] },
      isAdminAccount: (u) => u?.role === "admin",
      isViewerAccount: (u) => u?.role === "viewer",
      canAddSelfSafetyEvaluation: () => true,
      canManageSafetyCountermeasure: () => true,
      canManageSafetyRecord: () => true,
      getSelfSafetyOwnedAreaIds: () => new Set(["zone1"]),
      getAllowedAreaIds: () => new Set(["zone1"]),
      getPeriod: () => ({ id: safetyPeriodId, type: "safety", year: 2026, month: 11, archived: false }),
      isPeriodArchived: () => false,
      isPeriodOpen: () => true,
      getAreasForPeriod: () => [{ id: "zone1", code: "1", templateCode: "1", departmentHead: "Dept Head 1" }],
      getAccountDisplayName: () => actor.name,
      getSafetyLevelConfirm: () => "",
      getSafetyStop6Confirm: () => "",
      todayIsoDate: () => "2026-11-15",
      makeId: () => `self-mobile-${actor.username}`,
      async saveSafetyRecord(record) {
        const rec = { ...record };
        rec.improvementResponseBy = String(actor.id || "");
        rec.improvementResponseAt = "2026-11-15T08:00:00.000Z";
        const autoClosed = statusVm.applySafetyCountermeasureResponseStatus(rec, null, actor);
        const err = Timeline.validate(rec, null, 2026, { allowMissingDates: autoClosed });
        if (err) throw new Error(err);
        await service.writeData(
          { operation: "set", path: `safetyRecords/${rec.id}`, value: rec },
          { account: actor, rawAccount: actor },
        );
        savedPayloads.push(rec);
        return rec;
      },
    };

    const mobileVm = vm.createContext({
      window: {},
      document: {
        getElementById: () => null,
        querySelector: () => null,
        createElement: () => makeMockEl(),
      },
      Date,
      Set,
      Map,
      Array,
      Object,
      JSON,
      String,
      Number,
      Boolean,
      RegExp,
      Math,
      Error,
      Promise,
      console,
      setTimeout,
      clearTimeout,
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    });
    mobileVm.window = mobileVm;
    vm.runInContext(mobileSource, mobileVm);

    // Extract & run wireSafetyEvents directly inside mobileVm by exposing it via quick helper evaluation
    const wireScript = `${mobileSource.replace(
      "window.openMobilePrototype = openMobilePrototype;",
      "window.openMobilePrototype = openMobilePrototype; window.__testWireSafetyEvents = (s, c, p, o, a) => { activeSafetyMode = 'self'; showMobileToast = (m, e) => window.__toasts.push({ m, e }); renderSafetyScreen = () => {}; wireSafetyEvents(s, c, p, o, a); };"
    )}`;
    mobileVm.__toasts = toasts;
    vm.runInContext(wireScript, mobileVm);
    mobileVm.__testWireSafetyEvents(screen, ctx, safetyPeriodId, overlay, new Set(["zone1"]));

    await inputs["#mobileSafetyForm"].trigger("submit");
    assert.equal(savedPayloads.length, 1, `Mobile self-safety submit must succeed for ${actor.username}; toasts=${JSON.stringify(toasts)}`);
    assert.equal(getRoot().safetyRecords[`self-mobile-${actor.username}`]?.evaluationMode, "self");
    assert.equal(getRoot().safetyRecords[`self-mobile-${actor.username}`]?.improvementContent, "Đã khắc phục ngay tại hiện trường");
    assert.equal(getRoot().safetyRecords[`self-mobile-${actor.username}`]?.issueStatus, "closed");
  }
});

test("5S canonical truth (huongnv case): when 5S assigns Zone 13 and stale AT still has Zone 14, both Frontend and Backend allow ONLY Zone 13 + display scorerId manager over stale responsibleName", async () => {
  const appSource = fs.readFileSync(path.join(ROOT_DIR, "app.js"), "utf8");
  const safetyPeriodId = "period-safety-2026-11";
  const fiveSPeriodId = "period-5s-2026-11";
  const huongnv = {
    id: "acc-huongnv",
    username: "huongnv",
    role: "zoneOwner",
    accessTypes: ["5s", "safety"],
    rolesByType: { "5s": "zoneOwner", safety: "zoneOwner" },
    fiveSScorerId: "mgr-huong-5s",
    safetyScorerId: "mgr-huong-at-stale",
    scorerId: "mgr-huong-at-stale",
    employeeCode: "501",
    name: "Mr Hưởng",
  };
  const fiveSAreas = [
    { id: "5s-z13", code: "13", templateCode: "13", scorerId: "mgr-huong-5s", responsibleName: "Mr Cương" },
    { id: "5s-z14", code: "14", templateCode: "14", scorerId: "mgr-cuong-5s", responsibleName: "Mr Cương" },
  ];
  const safetyAreas = [
    { id: "at-z13", code: "13", templateCode: "13", scorerId: "mgr-cuong-at", responsibleName: "Mr Cương" },
    { id: "at-z14", code: "14", templateCode: "14", scorerId: "mgr-huong-at-stale", responsibleName: "Mr Hưởng" },
    { id: "at-nhasat", code: "Nhà sắt", templateCode: "Nhà sắt", scorerId: "" },
  ];
  const fiveSManagers = [
    { id: "mgr-huong-5s", name: "Mr Hưởng", employeeCode: "501" },
    { id: "mgr-cuong-5s", name: "Mr Cương", employeeCode: "502" },
  ];
  const safetyManagers = [
    { id: "mgr-huong-at-stale", name: "Mr Hưởng", employeeCode: "501" },
    { id: "mgr-cuong-at", name: "Mr Cương", employeeCode: "502" },
  ];

  // 1. Frontend check: getSelfSafetyOwnedAreaIds returns ONLY at-z13 (NEVER stale at-z14!)
  const feCtx = vm.createContext({
    ROLE_ZONE_OWNER: "zoneOwner",
    SAFETY_PERIOD_TYPE: "safety",
    FIVE_S_PERIOD_TYPE: "5s",
    currentUser: huongnv,
    isAdminAccount: (u) => u?.role === "admin",
    isViewerAccount: (u) => u?.role === "viewer",
    normalizeAccountRole: (r) => String(r || "").trim(),
    normalizeCatalogType: (t) => (t === "safety" ? "safety" : "5s"),
    getCatalogTypeForPeriod: (pid) => (String(pid).includes("safety") ? "safety" : "5s"),
    getActivePeriodId: (t) => (t === "safety" ? safetyPeriodId : fiveSPeriodId),
    getCounterpartPeriodIdForReference: (t) => (t === "safety" ? safetyPeriodId : fiveSPeriodId),
    getAreasForPeriod: (pid) => (pid === safetyPeriodId ? safetyAreas : fiveSAreas),
    getAreas: (t) => (t === "safety" ? safetyAreas : fiveSAreas),
    getPeriodCatalogManagers: (t) => (t === "safety" ? safetyManagers : fiveSManagers),
    getManagerForPeriod: (pid, id) => (pid === safetyPeriodId ? safetyManagers : fiveSManagers).find((m) => m.id === id) || null,
    getSafetyAreaCode: (a) => String(a?.templateCode || a?.code || "").trim(),
    isReportableSafetyArea: (a) => Boolean(a && String(a.templateCode || a.code) !== "27"),
    accountMatchesCatalogPerson: (acc, p) => Boolean(acc?.employeeCode && p?.employeeCode && acc.employeeCode === p.employeeCode),
    accountMatchesDepartmentHeadPerson: () => false,
    isAreaManagedByDepartmentHead: () => false,
    getAccountRoleForType: (u, t) => u?.rolesByType?.[t] || u?.role || "",
    getAccountPersonId: (u, t) => (t === "safety" ? u?.safetyScorerId : u?.fiveSScorerId) || "",
    getAccountAreaIds: () => [],
  });
  vm.runInContext(extractFunction(appSource, "getManagedCatalogAreasForPeriod"), feCtx);
  vm.runInContext(extractFunction(appSource, "getSelfSafetyOwnedAreaIds"), feCtx);
  vm.runInContext(extractFunction(appSource, "getAreaResponsibleNameForPeriod"), feCtx);

  assert.deepEqual([...feCtx.getSelfSafetyOwnedAreaIds(huongnv, safetyPeriodId)], ["at-z13"]);
  // getAreaResponsibleNameForPeriod must prioritize scorerId manager ("Mr Hưởng") over stale responsibleName ("Mr Cương")
  assert.equal(feCtx.getAreaResponsibleNameForPeriod(fiveSPeriodId, fiveSAreas[0]), "Mr Hưởng");
  // And an unassigned area (scorerId: "") must show "Chưa phân quyền", never a ghost responsibleName
  assert.equal(feCtx.getAreaResponsibleNameForPeriod(fiveSPeriodId, { id: "x", scorerId: "", responsibleName: "Ghost Name" }), "Chưa phân quyền");

  // 2. Backend check: AuthService + DataService allow ONLY at-z13 and reject stale at-z14 with 403
  let root = {
    activeSafetyPeriodId: safetyPeriodId,
    activeFiveSPeriodId: fiveSPeriodId,
    periods: {
      [safetyPeriodId]: {
        id: safetyPeriodId,
        type: "safety",
        year: 2026,
        month: 11,
        archived: false,
        settingsSnapshot: { areas: safetyAreas, managers: safetyManagers },
      },
      [fiveSPeriodId]: {
        id: fiveSPeriodId,
        type: "5s",
        year: 2026,
        month: 11,
        archived: false,
        settingsSnapshot: { areas: fiveSAreas, managers: fiveSManagers },
      },
    },
    safetyRecords: {},
    accounts: [huongnv],
  };
  const repository = {
    dataDir: __dirname,
    async readRoot() { return structuredClone(root); },
    async updateRoot(update) { root = await update(structuredClone(root)); return structuredClone(root); },
  };
  const authService = new AuthService({ repository, secret: "huongnv-test-secret" });
  const service = new DataService({ repository, authService });

  assert.deepEqual([...authService.getSelfSafetyOwnedAreaIds(root, huongnv, safetyPeriodId)], ["at-z13"]);
  await service.writeData({
    operation: "set",
    path: "safetyRecords/huongnv-z13",
    value: buildSelfRecord("huongnv-z13", safetyPeriodId, "at-z13", huongnv),
  }, { account: huongnv, rawAccount: huongnv });
  await assert.rejects(
    service.writeData({
      operation: "set",
      path: "safetyRecords/huongnv-z14",
      value: buildSelfRecord("huongnv-z14", safetyPeriodId, "at-z14", huongnv),
    }, { account: huongnv, rawAccount: huongnv }),
    { statusCode: 403 },
    "huongnv must NOT be allowed to submit self-safety for stale AT Zone 14 when 5S assigns Zone 13"
  );
});
