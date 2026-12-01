const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const read = path => fs.readFileSync(path, "utf8");

test("sensitive verification forms link directly to the actual privacy policy", () => {
  const notice = read("components/SensitiveInformationNotice.tsx");
  assert.match(notice, /href="\/legal#privacy-policy"/);
  assert.match(notice, /rel="noopener noreferrer"/);
  assert.match(read("app/legal/page.tsx"), /id="privacy-policy"/);
  for (const path of ["app/verify/page.tsx", "app/list-your-vehicle/LegacyVehicleListingPage.tsx", "components/dealer/DealerVerification.tsx", "components/DriverProfileWizardV273.tsx"]) {
    assert.match(read(path), /<SensitiveInformationNotice\s*\/>/);
  }
  for (const path of ["components/VehicleSellerCameraCheck.tsx", "components/DriverCameraCheck.tsx"]) {
    assert.match(read(path), /<SensitiveInformationNotice biometric\s*\/>/);
  }
});

test("monthly limit prompt uses server values before sensitive documents are uploaded", () => {
  const source = read("app/list-your-vehicle/LegacyVehicleListingPage.tsx");
  const check = source.indexOf("setMonthlyLimitNotice({limit:pre.monthly_limit");
  assert.ok(check > source.indexOf('supabase.rpc("loadlink_vehicle_preflight"'));
  assert.ok(check < source.indexOf('const idPath = await uploadVerificationDocument', check));
  assert.match(source, /monthlyLimitNotice\.limit <= 5 \? "Pro" : "Dealer"/);
  assert.match(source, /setMonthlyLimitNotice\(null\)/);
  assert.match(source, /href="\/packages" target="_blank"/);
});

test("privacy policy does not imply current camera guidance is official liveness verification", () => {
  const policy = read("app/legal/page.tsx");
  assert.match(policy, /not a guarantee of identity, document authenticity or spoof-resistant liveness/);
  assert.match(policy, /Automatic deletion of existing verification evidence is not currently available/);
  assert.match(policy, /Information Regulator of South Africa/);
});

test("guided wizard observes the actual form, with new sections hidden until active", () => {
  const source = read("components/LoadLinkVehicleWizardController20260825.tsx");
  assert.match(source, /observer\.observe\(form, \{ childList: true, subtree: false \}\)/);
  assert.doesNotMatch(source, /section\.hidden = false/);
  assert.match(source, /section:not\(\[data-loadlink-wizard-active="true"\]\)/);
  assert.match(read("app/list-your-vehicle/LegacyVehicleListingPage.tsx"), /data-loadlink-guided-form="true"/);
});
test("verification entry is account aware and does not offer unsupported OTP", () => {
  const source=read("app/verify/page.tsx");
  assert.match(source, /from\("verification_requests"\)/);
  assert.match(source, /status==="verified"/);
  assert.match(source, /\["pending","under_review"\]/);
  assert.doesNotMatch(source, /verifyOtp|sendOtp|Check verification status|Company registration document/);
  assert.match(source, /accountCheck === "ready" && step === "documents"/);
});
test("notification bubble cannot cover posting or verification forms", () => {
  const source=read("components/NotificationCenter.tsx");
  assert.match(source,/if \(!signedIn \|\| !user \|\| formRoute\) return/);
  assert.match(source,/if \(authLoading \|\| !signedIn \|\| formRoute/);
});

test("manual identity uses protected RPC and no SMS prerequisite",()=>{const source=read("app/verify/page.tsx");assert.match(source,/loadlink_submit_manual_identity/);assert.match(source,/p_document_number: documentNumber/);assert.doesNotMatch(source,/!user\.phone_confirmed_at\|\|!user\.phone/);assert.match(read("app/admin/verifications/page.tsx"),/loadlink_review_manual_identity/);});
test("driver readiness requires email and current evidence, not unsupported OTP",()=>{assert.doesNotMatch(read("components/DriverVerificationPanel.tsx"),/verifyOtp|Send SMS code/);assert.match(read("lib/driverVerification.ts"),/emailVerified && value.identityReady/);});
