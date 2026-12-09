"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("Unified Catalog page: merges 5S and AT into a single page with role filters, search, unified zones, email, and AT groups", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

  // Verify unified desktop grid order:
  // Row 1: period + person
  // Row 2: employee (full width, filterable by role + search)
  // Row 3: area (full width, unified 5S + AT zone panel)
  // Row 4: email + safety (AT department groups always visible)
  assert.match(
    css,
    /#tab-catalog \.catalog-grid\s*\{[^}]*"period person"\s*"employee employee"\s*"area area"\s*"email safety"/,
    "Unified catalog grid must arrange period/person, full-width employee directory, full-width area panel, and email/safety"
  );

  assert.match(
    css,
    /"period"\s*"person"\s*"employee"\s*"area"\s*"email"\s*"safety"/,
    "Mobile unified catalog grid must stack period, person, employee, area, email, safety in order"
  );

  // Guard against grid-column: auto regressing full-width panels back to half screen
  assert.match(
    css,
    /#tab-catalog \.catalog-employee-directory-panel\s*\{[^}]*grid-area:\s*employee;[^}]*grid-column:\s*1\s*\/\s*-1;/,
    "Employee directory panel must span full catalog width (grid-column: 1 / -1)"
  );
  assert.match(
    css,
    /#tab-catalog \.catalog-area-panel\s*\{[^}]*grid-area:\s*area;[^}]*grid-column:\s*1\s*\/\s*-1;/,
    "Zone & department head panel must span full catalog width (grid-column: 1 / -1)"
  );
  assert.match(
    css,
    /#tab-catalog \.area-meta-chip\s*\{[^}]*flex-wrap:\s*wrap;[^}]*white-space:\s*normal;/,
    "Zone card meta chips must wrap cleanly instead of overlapping text"
  );

  // Verify HTML removes the 2-page 5S/AT switcher and shows the unified catalog immediately
  const catalogSection = html.slice(html.indexOf('id="tab-catalog"'), html.indexOf('id="tab-accounts"'));
  assert.match(catalogSection, /id="catalog-scope-switch"[^>]*\bhidden\b/, "#catalog-scope-switch must be hidden");
  assert.match(catalogSection, /id="catalog-scope-detail"(?![^>]*\bhidden\b)/, "#catalog-scope-detail must be directly visible");
  assert.match(catalogSection, /id="safety-department-groups-panel"(?![^>]*\bhidden\b)/, "AT department groups panel must be directly visible");
  for (const roleKey of ["all", "zoneOwner", "departmentHead", "assessor5s", "assessorSafety", "at5s"]) {
    assert.ok(catalogSection.includes(`data-catalog-employee-filter="${roleKey}"`), `Employee directory must include filter chip for ${roleKey}`);
  }
  assert.ok(catalogSection.includes('id="catalog-employee-search"'), "Employee directory must include search input");
});

test("App: Ban AT - 5S logic and synchronization", () => {
  const appJs = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

  // Verify getCatalogArrays includes at5sMembers
  assert.match(appJs, /at5sMembers:\s*source\?\.at5sMembers\s*\|\|\s*state\?\.at5sMembers\s*\|\|\s*\[\]/, "getCatalogArrays must include at5sMembers");

  // Verify getAt5sMembers function exists
  assert.match(appJs, /function getAt5sMembers\(\)/, "getAt5sMembers function must exist");

  // Verify syncAt5sMemberToSnapshots function exists
  assert.match(appJs, /function syncAt5sMemberToSnapshots\(/, "syncAt5sMemberToSnapshots function must exist");

  // Verify renderAt5sMemberList uses getAt5sMembers()
  assert.match(appJs, /const members = getAt5sMembers\(\);/, "renderAt5sMemberList must retrieve synced getAt5sMembers()");

  // Verify deleteAt5sMember syncs snapshots
  assert.match(appJs, /syncAt5sMemberToSnapshots\(member,\s*true\);/, "deleteAt5sMember must sync removal to snapshots");

  // Verify updateCatalogPersonIdentity updates at5sMembers
  assert.match(appJs, /updates\[`at5sMembers\/\$\{member\.id\}`\] = member;/, "updateCatalogPersonIdentity must update at5sMembers");
});

test("Accounts tab: shows create account form directly on top, account list with permissions below, and hides employees who already have an account", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const appJs = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

  const tabAccountsIdx = html.indexOf('id="tab-accounts"');
  const tabGuideIdx = html.indexOf('id="tab-guide-setup"');
  const accountsSection = html.slice(tabAccountsIdx, tabGuideIdx);

  // 1. #account-scope-detail is directly visible (not hidden) with #account-form on top and #account-list below
  assert.match(
    accountsSection,
    /id="account-scope-detail"[^>]*aria-label="Cấp tài khoản"(?![^>]*\bhidden\b)/,
    "#account-scope-detail must be visible by default when entering #tab-accounts"
  );
  const formIdx = accountsSection.indexOf('id="account-form"');
  const listIdx = accountsSection.indexOf('id="account-list"');
  assert.ok(formIdx > 0 && listIdx > formIdx, "#account-form (Tạo tài khoản) must appear above #account-list (Danh sách tài khoản)");

  // 2. populateAccountPersonOptions filters out employees who already have an account
  assert.ok(
    appJs.includes("function findExistingAccountForCatalogProfile("),
    "app.js must define findExistingAccountForCatalogProfile"
  );
  assert.ok(
    appJs.includes("!findExistingAccountForCatalogProfile(profile, allProfiles)"),
    "populateAccountPersonOptions must exclude employees who already have an account"
  );

  // 3. Account list displays each account and its full permissions in a filterable table sorted by employeeCode
  assert.ok(
    appJs.includes("function describeUnifiedAccountRolesAndZones("),
    "app.js must define describeUnifiedAccountRolesAndZones to show all permissions of each account"
  );
  assert.ok(
    appJs.includes("function renderAccountListTable("),
    "app.js must define renderAccountListTable to render the accounts table"
  );
  assert.ok(accountsSection.includes('id="account-role-filters"'), "Accounts panel must include role filter chips");
  assert.ok(accountsSection.includes('id="account-list-search"'), "Accounts panel must include search input");
  for (const roleKey of ["all", "admin", "zoneOwner", "departmentHead", "assessor5s", "assessorSafety", "at5s", "viewer"]) {
    assert.ok(accountsSection.includes(`data-account-role-filter="${roleKey}"`), `Accounts toolbar must include filter chip for ${roleKey}`);
  }
  for (const headerLabel of ["Mã nhân viên", "Tên nhân viên", "Tên hiển thị", "Tên tài khoản", "Quyền", "Thao tác"]) {
    assert.ok(appJs.includes(headerLabel), `Account permissions table must include column "${headerLabel}"`);
  }

  // 4. Execute renderAccountListTable end-to-end in a VM sandbox to prevent any ReferenceError and verify sorting + filtering
  const vm = require("node:vm");
  const extractFn = (name) => {
    const start = appJs.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `${name} must exist`);
    let depth = 0;
    for (let i = appJs.indexOf("{", start); i < appJs.length; i += 1) {
      if (appJs[i] === "{") depth += 1;
      else if (appJs[i] === "}") {
        depth -= 1;
        if (depth === 0) return appJs.slice(start, i + 1);
      }
    }
    throw new Error(`Unclosed function ${name}`);
  };
  const chipCounts = {};
  const chipActive = {};
  const elementsMock = {
    accountList: { innerHTML: "" },
    accountRoleFilters: {
      querySelector(sel) {
        const countMatch = sel.match(/data-account-filter-count="([^"]+)"/);
        if (countMatch) {
          const key = countMatch[1];
          return { set textContent(v) { chipCounts[key] = v; } };
        }
        const chipMatch = sel.match(/data-account-role-filter="([^"]+)"/);
        if (chipMatch) {
          const key = chipMatch[1];
          return { classList: { toggle(cls, flag) { chipActive[key] = Boolean(flag); } } };
        }
        return null;
      },
    },
  };
  const sandbox = {
    FIVE_S_PERIOD_TYPE: "5s",
    SAFETY_PERIOD_TYPE: "safety",
    ROLE_ZONE_OWNER: "manager",
    ROLE_DEPARTMENT_HEAD: "department_head",
    ROLE_ASSESSOR_5S: "assessor_5s",
    ROLE_ASSESSOR_SAFETY: "assessor_safety",
    elements: elementsMock,
    accountRoleFilter: "all",
    accountSearchQuery: "",
    accountCodeSortDir: "asc",
    state: {
      accounts: [
        { id: "a1", username: "thaolv", name: "Mr Thao", displayName: "Lê Văn Thao", employeeCode: "148", role: "manager" },
        { id: "a2", username: "duongbichngoc", name: "", displayName: "Đường Bích Ngọc", employeeCode: "", role: "admin" },
        { id: "a3", username: "laivt", name: "Mr Lai", displayName: "Mr Lai", employeeCode: "1", role: "at5s" },
        { id: "a4", username: "huongnv", name: "Mr Hường", displayName: "Mr Hường", employeeCode: "269", role: "manager" },
      ],
    },
    isAdminAccount: (a) => a?.role === "admin",
    isViewerAccount: (a) => a?.role === "viewer",
    hasAt5sRole: (a) => a?.role === "at5s",
    hasDepartmentHeadRole: () => false,
    getActivePeriodId: (type) => (type === "5s" ? "p5s" : "psafety"),
    getAreasForPeriod: (pid) => (
      pid === "p5s"
        ? [{ id: "z13", code: "13", scorerId: "m-huong" }, { id: "z14", code: "14", scorerId: "m-other" }, { id: "z18", code: "18.1", scorerId: "m-thao" }]
        : [{ id: "sz13", code: "13", scorerId: "m-huong" }, { id: "sz14", code: "14", scorerId: "m-huong" }]
    ),
    isReportableSafetyArea: () => true,
    getAccountRolesForType: (a, type) => (a?.role === "manager" ? ["manager"] : []),
    getAccountPersonIdsForRole: (a) => (a?.username === "huongnv" ? ["m-huong"] : a?.username === "thaolv" ? ["m-thao"] : []),
    isAreaManagedByDepartmentHead: () => false,
    getAccountAccessLabel: (a) => a?.role || "",
    accountZoneCodesForScope: () => [],
    sameEmployeeCode: (l, r) => String(l || "").trim() === String(r || "").trim(),
    accountMatchesCatalogPerson: () => false,
    getDepartmentHeadAccountName: () => "",
    getCatalogPersonProfiles: () => [],
    compareZoneCodesByOrder: (l, r) => String(l || "").localeCompare(String(r || ""), "vi", { numeric: true }),
    escapeHtml: (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
  };
  const code = [
    extractFn("normalizeAccountAreaCodeKey"),
    extractFn("getUnifiedAccountPermissionMeta"),
    extractFn("describeUnifiedAccountRolesAndZones"),
    extractFn("buildAccountTableRowData"),
    extractFn("accountRowMatchesRoleFilter"),
    extractFn("compareAccountRowsByEmployeeCode"),
    extractFn("renderAccountListTable"),
    "renderAccountListTable();",
  ].join("\n");
  vm.runInNewContext(code, sandbox);

  assert.equal(chipCounts.all, "4");
  assert.equal(chipCounts.admin, "1");
  assert.equal(chipCounts.zoneOwner, "2");
  assert.equal(chipCounts.at5s, "1");
  assert.ok(elementsMock.accountList.innerHTML.includes("account-permissions-table"), "Must render permissions table");
  assert.ok(elementsMock.accountList.innerHTML.includes("Lê Văn Thao"), "Must display displayName column");
  assert.ok(elementsMock.accountList.innerHTML.includes("Quản lý zone (Zone 13)"), "huongnv must only show canonical 5S Zone 13");
  assert.ok(!elementsMock.accountList.innerHTML.includes("Zone 14"), "huongnv must NOT show stale AT Zone 14");

  const idx1 = elementsMock.accountList.innerHTML.indexOf(">laivt<");
  const idx148 = elementsMock.accountList.innerHTML.indexOf(">thaolv<");
  const idx269 = elementsMock.accountList.innerHTML.indexOf(">huongnv<");
  const idxAdmin = elementsMock.accountList.innerHTML.indexOf(">duongbichngoc<");
  assert.ok(idx1 > 0 && idx1 < idx148 && idx148 < idx269 && idx269 < idxAdmin, "Rows must be sorted ascending by employeeCode (1 -> 148 -> 269 -> admin without code)");

  // Verify role filter works
  sandbox.accountRoleFilter = "admin";
  vm.runInNewContext("renderAccountListTable();", sandbox);
  assert.ok(elementsMock.accountList.innerHTML.includes(">duongbichngoc<"));
  assert.ok(!elementsMock.accountList.innerHTML.includes(">laivt<"));
});

test("Catalog tab: renders Employee Directory and Zone & Department Head as scrollable tables matching Accounts tab", () => {
  const vm = require("node:vm");
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const appJs = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

  assert.ok(html.includes('id="catalog-area-search"'), "Catalog Zone section must include search input");

  const extractFn = (name) => {
    const start = appJs.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `${name} must exist`);
    let depth = 0;
    for (let i = appJs.indexOf("{", start); i < appJs.length; i += 1) {
      if (appJs[i] === "{") depth += 1;
      else if (appJs[i] === "}") {
        depth -= 1;
        if (depth === 0) return appJs.slice(start, i + 1);
      }
    }
    throw new Error(`Unclosed function ${name}`);
  };

  const empCounts = {};
  const elementsMock = {
    catalogEmployeeList: { innerHTML: "" },
    catalogEmployeeRoleFilters: {
      querySelector(sel) {
        const cm = sel.match(/data-filter-count="([^"]+)"/);
        if (cm) return { set textContent(v) { empCounts[cm[1]] = v; } };
        const fm = sel.match(/data-catalog-employee-filter="([^"]+)"/);
        if (fm) return { classList: { toggle() {} } };
        return null;
      },
    },
    areaList: { innerHTML: "" },
  };
  const sandbox = {
    FIVE_S_PERIOD_TYPE: "5s",
    SAFETY_PERIOD_TYPE: "safety",
    ROLE_ZONE_OWNER: "manager",
    ROLE_DEPARTMENT_HEAD: "department_head",
    ROLE_ASSESSOR_5S: "assessor_5s",
    ROLE_ASSESSOR_SAFETY: "assessor_safety",
    ROLE_AT5S: "at5s",
    elements: elementsMock,
    catalogEmployeeRoleFilter: "all",
    catalogEmployeeSearchQuery: "",
    catalogEmployeeCodeSortDir: "asc",
    catalogAreaSearchQuery: "",
    state: {
      accounts: [
        { id: "a1", username: "laivt", employeeCode: "1", name: "Mr Lai", role: "at5s" },
        { id: "a2", username: "huongnv", employeeCode: "269", name: "Mr Hường", role: "manager" },
      ],
    },
    isAdminAccount: () => false,
    isViewerAccount: () => false,
    accountMatchesCatalogPerson: (acc, p) => String(acc.employeeCode || "") === String(p.employeeCode || ""),
    getCatalogPersonProfiles: () => [
      {
        key: "p269",
        employeeCode: "269",
        name: "Mr Hường",
        rolesByType: { "5s": ["manager"], safety: ["manager"] },
        zoneCodesByRole: { manager: ["13"], department_head: [], assessor_5s: [], assessor_safety: [] },
      },
      {
        key: "p1",
        employeeCode: "1",
        name: "Mr Lai",
        rolesByType: { "5s": ["at5s"], safety: ["at5s"] },
        zoneCodesByRole: { manager: [], department_head: [], assessor_5s: [], assessor_safety: [] },
      },
    ],
    getActivePeriodId: (t) => (t === "5s" ? "p5s" : "psafety"),
    normalizeCatalogType: (t) => t,
    getAreasForPeriod: (pid) => (
      pid === "p5s"
        ? [
          { id: "z18", code: "18.1", departmentHead: "Mr Phong", summaryGroup: "Mr Việt Anh", highlight: true },
          { id: "z1", code: "1", departmentHead: "Mr Lĩnh", summaryGroup: "Mr Lĩnh" },
          { id: "z4", code: "4", departmentHead: "Mr Lĩnh", summaryGroup: "Mr Lĩnh" },
        ]
        : [{ id: "sz18", code: "18.1", departmentHead: "Mr Phong" }]
    ),
    getAreaAllAssessorNamesForPeriod: (_pid, _a, type) => (type === "5s" ? ["Mr Tiến"] : ["Mr Văn", "Mr Hùng"]),
    getAreaConfiguredAssessorNameForPeriod: () => "Mr Tiến",
    getAreaResponsibleNameForPeriod: () => "Mr Thao",
    escapeHtml: (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
  };
  const code = [
    extractFn("parseZoneNumberParts"),
    extractFn("compareZoneCodesByOrder"),
    extractFn("getCatalogEmployeeRoleOptions"),
    extractFn("catalogEmployeeMatchesRoleFilter"),
    extractFn("renderCatalogEmployeeList"),
    extractFn("renderAreaList"),
    "renderCatalogEmployeeList();",
    "renderAreaList();",
  ].join("\n");
  vm.runInNewContext(code, sandbox);

  assert.equal(empCounts.all, "2");
  assert.ok(elementsMock.catalogEmployeeList.innerHTML.includes("catalog-employee-table"), "Employee list must render table");
  assert.ok(elementsMock.catalogEmployeeList.innerHTML.indexOf(">laivt<") < elementsMock.catalogEmployeeList.innerHTML.indexOf(">huongnv<"), "Employee table must sort ascending by employeeCode");
  const areaHtml = elementsMock.areaList.innerHTML;
  assert.ok(areaHtml.includes("catalog-area-table"), "Area list must render table");
  assert.ok(areaHtml.includes("Zone 18.1") && areaHtml.includes("Mr Thao") && areaHtml.includes("Mr Văn, Mr Hùng"));
  assert.ok(areaHtml.indexOf("Zone 1<") < areaHtml.indexOf("Zone 4<") && areaHtml.indexOf("Zone 4<") < areaHtml.indexOf("Zone 18.1<"), "Zones must sort ascending by numeric code (1 -> 4 -> 18.1)");
  assert.ok(areaHtml.indexOf("Assessor AT</th>") < areaHtml.indexOf("Nhóm tổng điểm (5S)</th>"), "Nhóm tổng điểm (5S) column must be placed to the right of Assessor AT");
});

test("Accounts tab: leaving employee fields blank with username + password creates a Viewer account", async () => {
  const vm = require("node:vm");
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const appJs = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

  assert.match(
    html,
    /<select id="account-display-name"(?![^>]*\brequired\b)[^>]*>/,
    "#account-display-name must not be required so viewer accounts can be created without selecting an employee"
  );

  const start = appJs.indexOf("async function handleAccountSubmit(");
  assert.ok(start >= 0, "handleAccountSubmit must exist");
  let depth = 0;
  let fnSrc = "";
  for (let i = appJs.indexOf("{", start); i < appJs.length; i += 1) {
    if (appJs[i] === "{") depth += 1;
    else if (appJs[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        fnSrc = appJs.slice(start, i + 1);
        break;
      }
    }
  }

  const savedPaths = [];
  const toasts = [];
  const elementsMock = {
    accountUsername: { value: "khachxem01" },
    accountPersonSearch: { value: "" },
    accountDisplayName: { value: "" },
    accountPassword: { value: "123456" },
    accountForm: { reset() {} },
  };
  const sandbox = {
    FIVE_S_PERIOD_TYPE: "5s",
    SAFETY_PERIOD_TYPE: "safety",
    ROLE_VIEWER: "viewer",
    ROLE_ZONE_OWNER: "manager",
    ROLE_ASSESSOR_5S: "assessor_5s",
    ROLE_DEPARTMENT_HEAD: "department_head",
    ROLE_AT5S: "at5s",
    activeAccountScope: "5s",
    elements: elementsMock,
    state: { accounts: [], at5sMembers: [] },
    requireAdminAction: () => true,
    getCatalogPersonProfiles: () => [],
    showToast: (msg, isErr) => toasts.push({ msg, isErr: Boolean(isErr) }),
    makeId: (prefix) => `${prefix}-test-1`,
    dbRef: (refPath) => ({
      async set(val) {
        savedPaths.push({ refPath, val });
      },
    }),
    populateAccountRoleOptions: () => {},
    syncAccountRoleFields: () => {},
    renderAll: () => {},
    logAdminChange: async () => {},
    describeAccountForScope: (acc) => `${acc.username} · Người xem`,
  };

  vm.runInNewContext(`${fnSrc}; this.runSubmit = handleAccountSubmit;`, sandbox);

  // Case 1: Empty employee search & dropdown + valid username & password -> Viewer account
  await sandbox.runSubmit({ preventDefault() {} });
  assert.equal(savedPaths.length, 1, "Viewer account must be saved");
  const savedViewer = JSON.parse(JSON.stringify(savedPaths[0].val));
  assert.equal(savedViewer.role, "viewer");
  assert.deepEqual(savedViewer.accessTypes, ["5s", "safety"]);
  assert.deepEqual(savedViewer.rolesByType, { "5s": "viewer", safety: "viewer" });
  assert.equal(savedViewer.username, "khachxem01");
  assert.equal(savedViewer.displayName, "khachxem01");
  assert.equal(savedViewer.employeeCode, "");
  assert.equal(sandbox.state.accounts.length, 1);

  // Case 2: Unmatched non-empty search text + empty dropdown -> rejected instead of accidentally creating viewer
  elementsMock.accountUsername.value = "khachxem02";
  elementsMock.accountPersonSearch.value = "9999";
  elementsMock.accountDisplayName.value = "";
  elementsMock.accountPassword.value = "123456";
  await sandbox.runSubmit({ preventDefault() {} });
  assert.equal(savedPaths.length, 1, "Unmatched employee search must not silently create a viewer account");
  assert.equal(toasts[toasts.length - 1].isErr, true);

  // Case 3: When dbRef.set triggers realtime sync into state.accounts before resolving, do NOT push a duplicate entry
  sandbox.makeId = () => "account-realtime-dup-check";
  sandbox.dbRef = (refPath) => ({
    async set(val) {
      savedPaths.push({ refPath, val });
      // Simulate realtime dataWatch replacing/updating state.accounts with normalized server copy
      sandbox.state.accounts.push({ ...val, name: val.displayName });
    },
  });
  elementsMock.accountUsername.value = "Dashboard2";
  elementsMock.accountPersonSearch.value = "";
  elementsMock.accountDisplayName.value = "";
  elementsMock.accountPassword.value = "123456";
  await sandbox.runSubmit({ preventDefault() {} });
  const dashboard2Matches = sandbox.state.accounts.filter((acc) => acc.username === "Dashboard2");
  assert.equal(dashboard2Matches.length, 1, "Account created when dataWatch already synced must appear exactly ONCE without refresh");
});
