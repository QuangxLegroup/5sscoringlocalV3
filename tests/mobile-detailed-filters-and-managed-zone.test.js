"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function extractFunction(filePath, fnName) {
  const source = fs.readFileSync(path.join(__dirname, "..", filePath), "utf8");
  const start = source.indexOf(`function ${fnName}(`);
  assert.ok(start >= 0, `Could not find function ${fnName} in ${filePath}`);
  let braceStart = source.indexOf("{", start);
  let depth = 0;
  for (let i = braceStart; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`Unterminated function ${fnName} in ${filePath}`);
}

function buildManagedZoneVm() {
  const fiveSAreas = [
    { id: "5s-z10", code: "10", scorerId: "5s-mgr-10", departmentHead: "Mr Cuong", departmentHeadEmployeeCode: "100", assessorId: "5s-asr-nga" },
    { id: "5s-z13", code: "13", scorerId: "5s-mgr-13", departmentHead: "Mr Nam", departmentHeadEmployeeCode: "200", assessorId: "5s-asr-other" },
    { id: "5s-z16", code: "16", scorerId: "5s-mgr-16", departmentHead: "Mrs Nga", departmentHeadEmployeeCode: "865", assessorId: "5s-asr-nga" },
    { id: "5s-z17", code: "17", scorerId: "5s-mgr-17", departmentHead: "Mrs Nga", departmentHeadEmployeeCode: "865", assessorId: "5s-asr-nga" },
  ];
  const safetyAreas = [
    { id: "at-z10", code: "10", templateCode: "10", scorerId: "at-mgr-10", departmentHead: "Mr Cuong", departmentHeadEmployeeCode: "100", assessorId: "at-asr-nga" },
    // Zone 13 has NO safety scorerId or departmentHead assigned in the safety catalog — only in 5S!
    { id: "at-z13", code: "13", templateCode: "13", scorerId: "", departmentHead: "", departmentHeadEmployeeCode: "", assessorId: "at-asr-other" },
    { id: "at-z16", code: "16", templateCode: "16", scorerId: "at-mgr-16", departmentHead: "Mrs Nga", departmentHeadEmployeeCode: "865", assessorId: "at-asr-nga" },
    { id: "at-z17", code: "17", templateCode: "17", scorerId: "at-mgr-17", departmentHead: "Mrs Nga", departmentHeadEmployeeCode: "865", assessorId: "at-asr-nga" },
    // Zone 20 is ONLY managed in safety catalog (not 5S) to test Safety -> 5S cross-link
    { id: "at-z20", code: "20", templateCode: "20", scorerId: "at-mgr-20", departmentHead: "", departmentHeadEmployeeCode: "" },
  ];
  const fiveSAreasWith20 = [
    ...fiveSAreas,
    { id: "5s-z20", code: "20", scorerId: "", departmentHead: "", departmentHeadEmployeeCode: "" },
  ];

  const periods = [
    {
      id: "5s-2026-11",
      type: "5s",
      year: 2026,
      month: 11,
      archived: false,
      settingsSnapshot: {
        areas: fiveSAreasWith20,
        managers: [
          { id: "5s-mgr-10", name: "Mr Cuong", employeeCode: "100" },
          { id: "5s-mgr-13", name: "Mr Hưởng", employeeCode: "1300" },
          { id: "5s-mgr-16", name: "Other 16", employeeCode: "160" },
          { id: "5s-mgr-17", name: "Mrs Nga", employeeCode: "865" },
        ],
      },
    },
    {
      id: "5s-2026-10",
      type: "5s",
      year: 2026,
      month: 10,
      archived: true,
      settingsSnapshot: {
        areas: fiveSAreasWith20,
        managers: [
          { id: "5s-mgr-13", name: "Mr Hưởng", employeeCode: "1300" },
        ],
      },
    },
    {
      id: "safety-2026-11",
      type: "safety",
      year: 2026,
      month: 11,
      archived: false,
      settingsSnapshot: {
        areas: safetyAreas,
        managers: [
          { id: "at-mgr-10", name: "Mr Cuong", employeeCode: "100" },
          { id: "at-mgr-16", name: "Other 16", employeeCode: "160" },
          { id: "at-mgr-17", name: "Mrs Nga", employeeCode: "865" },
          { id: "at-mgr-20", name: "Mr SafetyOnly", employeeCode: "2020" },
        ],
      },
    },
    {
      id: "safety-2026-10",
      type: "safety",
      year: 2026,
      month: 10,
      archived: true,
      settingsSnapshot: {
        areas: safetyAreas,
        managers: [],
      },
    },
  ];

  const state = {
    periods,
    activePeriodId: "5s-2026-11",
    activeSafetyPeriodId: "safety-2026-11",
    areas: fiveSAreasWith20,
    safetyAreas,
    managers: periods[0].settingsSnapshot.managers,
    safetyManagers: periods[2].settingsSnapshot.managers,
    assessors: [],
    safetyAssessors: [],
    at5sMembers: [{ id: "at5s-1", name: "Mr Lai", employeeCode: "777" }],
    departmentHeadContacts: [],
    safetyDepartmentHeadContacts: [],
  };

  const sandbox = vm.createContext({
    FIVE_S_PERIOD_TYPE: "5s",
    SAFETY_PERIOD_TYPE: "safety",
    ROLE_ADMIN: "admin",
    ROLE_VIEWER: "viewer",
    ROLE_ZONE_OWNER: "zoneOwner",
    ROLE_ASSESSOR_5S: "assessor5s",
    ROLE_ASSESSOR_SAFETY: "assessorSafety",
    ROLE_DEPARTMENT_HEAD: "departmentHead",
    ROLE_AT5S: "at5s",
    state,
    currentUser: null,
    normalizeCatalogType: (t) => (String(t || "").toLowerCase().includes("safety") ? "safety" : "5s"),
    normalizeAccountRole: (r) => String(r || ""),
    normalizeDepartmentHeadName: (v) => String(v || "").trim(),
    departmentHeadKey: (v) => String(v || "").trim().toLowerCase(),
    sameNormalizedText: (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase(),
    normalizePersonNameKey: (n) => String(n || "").replace(/^(mrs\b\.?|ms\b\.?|mr\b\.?)\s*/i, "").trim(),
    employeeCodeKey: (v) => String(v || "").trim().replace(/\s+/g, "").toLocaleUpperCase("vi"),
    getPeriod: (id) => periods.find((p) => p.id === id) || null,
    getPeriodsByType: (type) => periods.filter((p) => p.type === type),
    getActivePeriodId: (type) => (type === "safety" ? state.activeSafetyPeriodId : state.activePeriodId),
    getCatalogTypeForPeriod: (id) => periods.find((p) => p.id === id)?.type || (String(id || "").includes("safety") ? "safety" : "5s"),
    getAreasForPeriod: (id) => periods.find((p) => p.id === id)?.settingsSnapshot?.areas || [],
    getAreas: (type) => (type === "safety" ? state.safetyAreas : state.areas),
    getPeriodCatalogManagers: (type, id) => periods.find((p) => p.id === id)?.settingsSnapshot?.managers || [],
    getSafetyAreaCode: (area) => String(area?.templateCode || area?.code || "").trim(),
    getAccountIdentityNames: (acc) => [acc?.name, acc?.displayName].filter(Boolean),
    hasAmbiguousCatalogEmployeeCode: () => false,
    getAccountRoleForType: (acc, type) => acc?.rolesByType?.[type] || (acc?.accessTypes?.includes(type) ? acc?.role : "") || "",
    getAccountPersonId: (acc, type) => (type === "safety" ? acc?.safetyScorerId || acc?.scorerId || "" : acc?.fiveSScorerId || acc?.scorerId || ""),
    getAccountAreaIds: (acc, type) => (type === "safety" ? acc?.safetyAreaIds || [] : acc?.fiveSAreaIds || acc?.areaIds || []),
  });

  [
    "personNameMatches",
    "accountMatchesCatalogPerson",
    "accountMatchesDepartmentHeadPerson",
    "getDepartmentHeadAccountName",
    "isAreaManagedByDepartmentHead",
    "getCounterpartPeriodIdForReference",
    "getManagedCatalogAreasForPeriod",
    "getManagedZoneScope",
    "getManagedAreaIds",
    "getManagedZoneCodes",
  ].forEach((fn) => {
    vm.runInContext(extractFunction("app.js", fn), sandbox);
  });

  return sandbox;
}

test("getManagedAreaIds & getManagedZoneCodes: filters strictly to managed zones (Zone Owner + Department Head) and cross-links 5S <-> Safety", () => {
  const vmBox = buildManagedZoneVm();

  // 1. Mr Hưởng: Quản lý Zone 13 ONLY in 5S (no safety access/manager entry)
  const mrHuong = {
    id: "acc-huong",
    username: "huong",
    name: "Mr Hưởng",
    employeeCode: "1300",
    role: "zoneOwner",
    accessTypes: ["5s"],
    rolesByType: { "5s": "zoneOwner" },
    fiveSScorerId: "5s-mgr-13",
  };
  assert.deepEqual([...vmBox.getManagedAreaIds(mrHuong, "safety-2026-11", "2026-11-04")], ["at-z13"]);
  assert.deepEqual([...vmBox.getManagedZoneCodes(mrHuong, "safety-2026-11", "2026-11-04")], ["13"]);
  assert.deepEqual([...vmBox.getManagedAreaIds(mrHuong, "5s-2026-11", "2026-11-04")], ["5s-z13"]);
  // Works on archived past periods too (read-only list filtering)
  assert.deepEqual([...vmBox.getManagedAreaIds(mrHuong, "safety-2026-10", "2026-10-15")], ["at-z13"]);

  // 2. Trưởng phòng Zone 13 (Mr Nam, in 5S only) sees Zone 13 in BOTH Safety and 5S
  const mrNam = {
    id: "acc-nam",
    username: "nam",
    name: "Mr Nam",
    departmentHeadName: "Mr Nam",
    employeeCode: "200",
    role: "departmentHead",
    accessTypes: ["5s"],
    rolesByType: { "5s": "departmentHead" },
  };
  assert.deepEqual([...vmBox.getManagedAreaIds(mrNam, "safety-2026-11", "2026-11-04")], ["at-z13"]);
  assert.deepEqual([...vmBox.getManagedAreaIds(mrNam, "5s-2026-11", "2026-11-04")], ["5s-z13"]);

  // 3. Mrs Nga: Quản lý Zone 17 + Trưởng phòng Zone 16, 17 + Assessor ALL zones (including Zone 10)
  // Must ONLY return Zone 16 & 17, NOT Zone 10!
  const mrsNga = {
    id: "acc-nga",
    username: "ngattt",
    name: "Mrs Nga",
    employeeCode: "865",
    role: "assessorSafety",
    accessTypes: ["5s", "safety"],
    rolesByType: { "5s": "assessor5s", safety: "assessorSafety" },
  };
  assert.deepEqual([...vmBox.getManagedAreaIds(mrsNga, "safety-2026-11", "2026-11-04")].sort(), ["at-z16", "at-z17"]);
  assert.deepEqual([...vmBox.getManagedAreaIds(mrsNga, "5s-2026-11", "2026-11-04")].sort(), ["5s-z16", "5s-z17"]);

  // 4. Safety-only Zone 20 Manager sees Zone 20 in BOTH Safety and 5S Findings
  const safetyOnlyMgr = {
    id: "acc-s20",
    username: "s20",
    name: "Mr SafetyOnly",
    employeeCode: "2020",
    role: "zoneOwner",
    accessTypes: ["safety"],
    rolesByType: { safety: "zoneOwner" },
    safetyScorerId: "at-mgr-20",
  };
  assert.deepEqual([...vmBox.getManagedAreaIds(safetyOnlyMgr, "5s-2026-11", "2026-11-04")], ["5s-z20"]);
  assert.deepEqual([...vmBox.getManagedAreaIds(safetyOnlyMgr, "safety-2026-11", "2026-11-04")], ["at-z20"]);

  // 5. Pure Assessor (not managing any zone) -> empty
  const pureAssessor = {
    id: "acc-asr",
    username: "assessor1",
    name: "Assessor Only",
    employeeCode: "999",
    role: "assessor5s",
    accessTypes: ["5s", "safety"],
    rolesByType: { "5s": "assessor5s", safety: "assessorSafety" },
  };
  assert.equal(vmBox.getManagedAreaIds(pureAssessor, "safety-2026-11").size, 0);
  assert.equal(vmBox.getManagedAreaIds(pureAssessor, "5s-2026-11").size, 0);

  // 6. Pure Ban AT-5S (not managing any zone) -> empty (must NOT return all zones)
  const pureAt5s = {
    id: "acc-lai",
    username: "lai",
    name: "Mr Lai",
    employeeCode: "777",
    role: "at5s",
    accessTypes: ["5s", "safety"],
    rolesByType: { "5s": "at5s", safety: "at5s" },
  };
  assert.equal(vmBox.getManagedAreaIds(pureAt5s, "safety-2026-11").size, 0);
  assert.equal(vmBox.getManagedAreaIds(pureAt5s, "5s-2026-11").size, 0);

  // 7. Admin (not managing any zone) -> empty
  const admin = { id: "acc-admin", username: "admin", name: "Admin", role: "admin", accessTypes: ["5s", "safety"] };
  assert.equal(vmBox.getManagedAreaIds(admin, "safety-2026-11").size, 0);
  assert.equal(vmBox.getManagedAreaIds(admin, "5s-2026-11").size, 0);
});

test("Mobile Safety history: shows only years/months with reports (newest first), supports Zone/Status/Own-Zone filters", () => {
  const mobileCode = fs.readFileSync(path.join(__dirname, "..", "modules/pages/mobile-prototype.js"), "utf8");
  const listeners = new Map();
  const makeEl = (id) => ({
    id,
    value: "",
    checked: false,
    disabled: false,
    innerHTML: "",
    textContent: "",
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    style: {},
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      listeners.set(`${id}:${type}`, fn);
    },
  });

  const els = {
    "#mobileSafetyHistoryList": makeEl("mobileSafetyHistoryList"),
    "#mobileSafetyHistoryCount": makeEl("mobileSafetyHistoryCount"),
    "#mobileSafetyYearFilter": makeEl("mobileSafetyYearFilter"),
    "#mobileSafetyMonthFilter": makeEl("mobileSafetyMonthFilter"),
    "#mobileSafetyZoneFilter": makeEl("mobileSafetyZoneFilter"),
    "#mobileSafetyStatusFilter": makeEl("mobileSafetyStatusFilter"),
    "#mobileSafetyAssignedZoneFilter": makeEl("mobileSafetyAssignedZoneFilter"),
  };

  const screenEl = {
    id: "mobileScreenSafety",
    innerHTML: "",
    classList: { toggle() {} },
    firstElementChild: null,
    querySelector: (sel) => els[sel] || makeEl(sel),
    querySelectorAll: () => [],
  };
  const overlayEl = {
    id: "mobileProtoOverlay",
    dataset: {},
    querySelector: (sel) => (sel === "#mobileScreenSafety" ? screenEl : makeEl(sel)),
    querySelectorAll: () => [],
  };
  const mockWindow = {
    addEventListener: () => {},
    document: {
      body: { contains: () => true },
      getElementById: (id) => (id === "mobileProtoOverlay" ? overlayEl : null),
      querySelector: (sel) => (sel === "#mobileProtoOverlay" ? overlayEl : null),
      querySelectorAll: () => [],
    },
  };
  new Function("window", "document", mobileCode)(mockWindow, mockWindow.document);

  const vmBox = buildManagedZoneVm();
  const mrHuong = {
    id: "acc-huong",
    username: "huong",
    name: "Mr Hưởng",
    employeeCode: "1300",
    role: "zoneOwner",
    accessTypes: ["5s"],
    rolesByType: { "5s": "zoneOwner" },
    fiveSScorerId: "5s-mgr-13",
  };

  const safetyRecords = [
    { id: "r-nov-z13-open", periodId: "safety-2026-11", areaId: "at-z13", issueDate: "2026-11-04", issueStatus: "open", note: "Xe hàng để chắn lối đi" },
    { id: "r-nov-z10-closed", periodId: "safety-2026-11", areaId: "at-z10", issueDate: "2026-11-05", issueStatus: "closed", note: "Dây điện đã bọc" },
    { id: "r-sep-z13", periodId: "safety-2026-11", areaId: "at-z13", issueDate: "2026-09-12", issueStatus: "in_progress", note: "Mối nguy tháng 9" },
    { id: "r-2025-dec", periodId: "safety-2026-11", areaId: "at-z10", issueDate: "2025-12-20", issueStatus: "open", note: "Mối nguy 2025" },
  ];

  const ctx = {
    currentUser: mrHuong,
    state: { safetyRecords },
    SAFETY_PERIOD_TYPE: "safety",
    FIVE_S_PERIOD_TYPE: "5s",
    ISSUE_STATUS_OPTIONS: [
      { value: "open", label: "Chưa xử lý" },
      { value: "closed", label: "Đã xử lý" },
      { value: "in_progress", label: "Đang xử lý" },
      { value: "overdue", label: "Quá hạn" },
    ],
    isAdminAccount: () => false,
    isViewerAccount: () => false,
    isZoneOwnerAccount: () => true,
    hasAt5sRole: () => false,
    getPeriod: (id) => vmBox.getPeriod(id),
    getActivePeriodId: (type) => vmBox.getActivePeriodId(type),
    getAreasForPeriod: (id) => vmBox.getAreasForPeriod(id),
    getManagedAreaIds: (acc, pid, refDate) => vmBox.getManagedAreaIds(acc, pid, refDate),
    getManagedZoneCodes: (acc, pid, refDate) => vmBox.getManagedZoneCodes(acc, pid, refDate),
    getSafetyRecordIssueDate: (r) => r.issueDate,
    periodLabel: () => "Tháng 11/2026",
    todayIsoDate: () => "2026-11-30",
    escapeHtml: (s) => String(s ?? ""),
  };

  mockWindow.openMobilePrototype("safety", ctx);

  // Checkbox label updated
  assert.ok(screenEl.innerHTML.includes("Chỉ hiển thị zone của mình"));

  // Only years with reports (2026, 2025) newest -> oldest
  const yearValues = [...els["#mobileSafetyYearFilter"].innerHTML.matchAll(/value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(yearValues, ["2026", "2025"]);

  // Only months with reports in 2026 (11, 9 — NOT 10 or 12!) newest -> oldest
  const monthValues2026 = [...els["#mobileSafetyMonthFilter"].innerHTML.matchAll(/value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(monthValues2026, ["11", "9"]);
  assert.equal(els["#mobileSafetyHistoryCount"].textContent, "2 Mối nguy");

  // Check "Chỉ hiển thị zone của mình" for Mr Hưởng (5S Zone 13 manager) -> MUST show Zone 13 hazard!
  listeners.get("mobileSafetyAssignedZoneFilter:change")({ target: { checked: true } });
  assert.equal(els["#mobileSafetyHistoryCount"].textContent, "1 Mối nguy");
  assert.ok(els["#mobileSafetyHistoryList"].innerHTML.includes("Xe hàng để chắn lối đi"));
  assert.ok(!els["#mobileSafetyHistoryList"].innerHTML.includes("Dây điện đã bọc"));

  // Uncheck own-zone, filter by Status = closed -> shows only closed hazard
  listeners.get("mobileSafetyAssignedZoneFilter:change")({ target: { checked: false } });
  listeners.get("mobileSafetyStatusFilter:change")({ target: { value: "closed" } });
  assert.equal(els["#mobileSafetyHistoryCount"].textContent, "1 Mối nguy");
  assert.ok(els["#mobileSafetyHistoryList"].innerHTML.includes("Dây điện đã bọc"));

  // Reset status, filter by Zone 10 -> shows only Zone 10
  listeners.get("mobileSafetyStatusFilter:change")({ target: { value: "" } });
  listeners.get("mobileSafetyZoneFilter:change")({ target: { value: "code:10" } });
  assert.equal(els["#mobileSafetyHistoryCount"].textContent, "1 Mối nguy");
  assert.ok(els["#mobileSafetyHistoryList"].innerHTML.includes("Dây điện đã bọc"));

  // Switch year to 2025 -> month dropdown updates to ["12"], displays 2025 report
  listeners.get("mobileSafetyZoneFilter:change")({ target: { value: "" } });
  listeners.get("mobileSafetyYearFilter:change")({ target: { value: "2025" } });
  const monthValues2025 = [...els["#mobileSafetyMonthFilter"].innerHTML.matchAll(/value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(monthValues2025, ["12"]);
  assert.equal(els["#mobileSafetyHistoryCount"].textContent, "1 Mối nguy");
  assert.ok(els["#mobileSafetyHistoryList"].innerHTML.includes("Mối nguy 2025"));
});

test("Mobile 5S Findings: shows only years/months with findings (newest first), supports Zone/Status/Own-Zone filters", () => {
  const findingsCode = fs.readFileSync(path.join(__dirname, "..", "modules/pages/five-s-findings-page.js"), "utf8");
  const mockWindow = {
    PageRegistry: { register() {} },
    addEventListener: () => {},
  };
  const mockDocument = { querySelector: () => null };
  new Function("window", "document", findingsCode)(mockWindow, mockDocument);
  const page = mockWindow.FiveSFindingsPage;
  assert.ok(page, "FiveSFindingsPage must register on window");

  const vmBox = buildManagedZoneVm();
  // Mrs Nga: manages Zone 16 & 17, but is Assessor of Zone 10 too
  const mrsNga = {
    id: "acc-nga",
    username: "ngattt",
    name: "Mrs Nga",
    employeeCode: "865",
    role: "assessor5s",
    accessTypes: ["5s", "safety"],
    rolesByType: { "5s": "assessor5s", safety: "assessorSafety" },
  };

  const fiveSFindings = [
    {
      id: "f-nov-z17",
      periodId: "5s-2026-11",
      areaId: "5s-z17",
      area: "Zone 17",
      inspectionDate: "2026-11-10",
      inspector: "Mrs Nga",
      rows: [
        { problem: "Kệ chưa dán nhãn", countermeasure: "", progress: "0" },
        { problem: "Lối đi đã kẻ vạch", countermeasure: "Đã sơn mới", progress: "100" },
      ],
    },
    {
      id: "f-nov-z10",
      periodId: "5s-2026-11",
      areaId: "5s-z10",
      area: "Zone 10",
      inspectionDate: "2026-11-11",
      inspector: "Mrs Nga",
      rows: [
        { problem: "Vấn đề Zone 10 (đi chấm)", countermeasure: "", progress: "0" },
      ],
    },
    {
      id: "f-aug-z17",
      periodId: "5s-2026-10",
      areaId: "5s-z17",
      area: "Zone 17",
      inspectionDate: "2026-08-05",
      inspector: "Mrs Nga",
      rows: [
        { problem: "Vấn đề tháng 8", countermeasure: "", progress: "0" },
      ],
    },
    // Empty sheet in month 10 — must NOT appear in month dropdown!
    {
      id: "f-oct-empty",
      periodId: "5s-2026-10",
      areaId: "5s-z17",
      area: "Zone 17",
      inspectionDate: "2026-10-05",
      inspector: "Mrs Nga",
      rows: [{ problem: "", countermeasure: "", progress: "0" }],
    },
  ];

  const eventHandlers = new Map();
  const makeNode = (selector) => ({
    disabled: false,
    required: false,
    value: "",
    addEventListener(type, fn) { eventHandlers.set(`${selector}:${type}`, fn); },
    querySelector: () => makeNode(`${selector}>child`),
    querySelectorAll: () => [],
    closest: () => null,
    elements: {
      areaId: { disabled: false, value: "", addEventListener() {} },
      inspectionDate: { value: "", addEventListener() {} },
      inspector1: { value: "", addEventListener() {} },
      inspector2: { value: "", addEventListener() {} },
    },
  });

  const host = {
    id: "mobileScreenFindings",
    innerHTML: "",
    classList: { contains: () => false },
    closest: () => null,
    querySelector(sel) {
      return makeNode(sel);
    },
    querySelectorAll: () => [],
  };

  const ctx = {
    currentUser: mrsNga,
    state: { fiveSFindings },
    FIVE_S_PERIOD_TYPE: "5s",
    SAFETY_PERIOD_TYPE: "safety",
    escapeHtml: (s) => String(s ?? ""),
    isAdminAccount: () => false,
    isViewerAccount: () => false,
    hasAt5sRole: () => false,
    isDepartmentHeadAccount: () => false,
    hasDepartmentHeadRole: () => true,
    hasAccountAccessType: () => true,
    isZoneOwnerAccount: () => true,
    isFiveSAssessor: () => true,
    getPeriodsByType: (type) => vmBox.getPeriodsByType(type),
    getActivePeriodId: (type) => vmBox.getActivePeriodId(type),
    getPeriod: (id) => vmBox.getPeriod(id),
    getAreasForPeriod: (id) => vmBox.getAreasForPeriod(id),
    getAllowedAreaIds: () => new Set(["5s-z10", "5s-z16", "5s-z17"]), // includes Zone 10 as assessor!
    getManagedAreaIds: (acc, pid, refDate) => vmBox.getManagedAreaIds(acc, pid, refDate),
    getManagedZoneCodes: (acc, pid, refDate) => vmBox.getManagedZoneCodes(acc, pid, refDate),
    periodLabel: (p) => (p ? `Tháng ${p.month}/${p.year}` : ""),
    todayIsoDate: () => "2026-11-30",
    makeId: () => "f-new",
    hydrateAuthenticatedPhotos: () => {},
    getAccountDisplayName: () => "Mrs Nga",
    canManageFiveSFindingCountermeasure: () => false,
    isPeriodOpen: () => true,
  };

  page.mount(host, ctx);

  // Label check
  assert.ok(host.innerHTML.includes("Chỉ hiển thị zone của mình"));

  // Year/Month options ONLY include months with actual findings (11 and 8 — NOT 10 which only has an empty sheet!)
  const yearSelectMatch = host.innerHTML.match(/<select data-finding-year[^>]*>([\s\S]*?)<\/select>/);
  const monthSelectMatch = host.innerHTML.match(/<select data-finding-month[^>]*>([\s\S]*?)<\/select>/);
  assert.ok(yearSelectMatch && monthSelectMatch);
  assert.deepEqual([...yearSelectMatch[1].matchAll(/value="([^"]+)"/g)].map((m) => m[1]), ["2026"]);
  assert.deepEqual([...monthSelectMatch[1].matchAll(/value="([^"]+)"/g)].map((m) => m[1]), ["11", "8"]);

  // Initially shows all 3 issues in Nov 2026
  assert.ok(host.innerHTML.includes("3 vấn đề"));
  assert.ok(host.innerHTML.includes("Vấn đề Zone 10 (đi chấm)"));
  assert.ok(host.innerHTML.includes("Kệ chưa dán nhãn"));
  assert.ok(host.innerHTML.includes("Lối đi đã kẻ vạch"));

  // Check "Chỉ hiển thị zone của mình" -> Mrs Nga manages Zone 16 & 17, NOT Zone 10 (even though she assesses Zone 10!)
  eventHandlers.get("[data-findings-assigned-zone-filter]:change")({ target: { checked: true } });
  assert.ok(host.innerHTML.includes("2 vấn đề"));
  assert.ok(!host.innerHTML.includes("Vấn đề Zone 10 (đi chấm)"));
  assert.ok(host.innerHTML.includes("Kệ chưa dán nhãn"));
  assert.ok(host.innerHTML.includes("Lối đi đã kẻ vạch"));

  // Combine with Status = resolved -> only 1 resolved issue in Zone 17!
  eventHandlers.get("[data-finding-status-mobile]:change")({ target: { value: "resolved" } });
  assert.ok(host.innerHTML.includes("1 vấn đề"));
  assert.ok(!host.innerHTML.includes("Kệ chưa dán nhãn"));
  assert.ok(host.innerHTML.includes("Lối đi đã kẻ vạch"));

  // Switch Status = unresolved -> only 1 unresolved issue in Zone 17!
  eventHandlers.get("[data-finding-status-mobile]:change")({ target: { value: "unresolved" } });
  assert.ok(host.innerHTML.includes("1 vấn đề"));
  assert.ok(host.innerHTML.includes("Kệ chưa dán nhãn"));
  assert.ok(!host.innerHTML.includes("Lối đi đã kẻ vạch"));

  // Switch Month to 8 -> shows August finding in Zone 17
  eventHandlers.get("[data-finding-month]:change")({ target: { value: "8" } });
  assert.ok(host.innerHTML.includes("1 vấn đề"));
  assert.ok(host.innerHTML.includes("Vấn đề tháng 8"));

  // Clicking a mobile 5S finding card MUST open the edit / countermeasure modal without throwing ReferenceError
  let openedModalConfig = null;
  let cardClickHandler = null;
  const mockCardButton = {
    dataset: { openFinding: "f-aug-z17", issueIndex: "0" },
    addEventListener(type, fn) {
      if (type === "click") cardClickHandler = fn;
    },
  };
  host.querySelectorAll = (sel) => (sel === "[data-open-finding]" ? [mockCardButton] : []);
  ctx.parseDisplayDateToIso = (v) => String(v || "").trim();
  ctx.canManageFiveSFindingCountermeasure = () => true;
  ctx.elements = {
    modalBody: {
      querySelector: () => ({
        elements: {},
        querySelector: () => ({ value: "", required: false, textContent: "", hidden: true, closest: () => null, getAttribute: () => "", addEventListener() {} }),
        querySelectorAll: () => [],
        addEventListener() {},
      }),
    },
    modalActions: {
      querySelector: () => ({ remove() {}, before() {}, addEventListener() {}, textContent: "" }),
    },
    modalBackdrop: { querySelectorAll: () => [] },
  };
  ctx.openFormModal = (config) => {
    openedModalConfig = config;
  };
  page.mount(host, ctx);
  assert.equal(typeof cardClickHandler, "function", "Mobile 5S finding card must bind click handler");
  cardClickHandler();
  assert.ok(openedModalConfig, "Clicking mobile 5S finding card must open modal");
  assert.ok(openedModalConfig.html.includes("Vấn đề tháng 8"), "Opened modal must show clicked 5S finding details");
});
