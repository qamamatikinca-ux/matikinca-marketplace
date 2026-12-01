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
    assert.match(read(path), /<SensitiveInformationNotice(?:\s+[^>]*)?\s*\/>/);
  }
  for (const path of ["components/VehicleSellerCameraCheck.tsx", "components/DriverCameraCheck.tsx"]) {
    assert.match(read(path), /<SensitiveInformationNotice biometric\s*\/>/);
  }
});

test("monthly limit prompt uses server values before sensitive documents are uploaded", () => {
  const source = read("app/list-your-vehicle/LegacyVehicleListingPage.tsx");
  const check = source.indexOf("setMonthlyLimitNotice({limit:pre.monthly_limit");
  assert.ok(check > source.indexOf('supabase.rpc("loadlink_vehicle_preflight"'));
  const registrationUpload = source.indexOf('const registrationPath = await uploadVerificationDocument', check);
  assert.ok(registrationUpload > check);
  assert.doesNotMatch(source, /uploadVerificationDocument\(documents\.idDocument/);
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

test("vehicle wizard visibility is owned by React for all four steps",()=>{const source=read("app/list-your-vehicle/LegacyVehicleListingPage.tsx");for(let i=0;i<4;i++){assert.ok(source.includes("hidden={activeWizardStep !== "+i+"}"));assert.ok(source.includes("data-loadlink-wizard-step=\""+(i+1)+"\""));}const controller=read("components/LoadLinkVehicleWizardController20260825.tsx");assert.doesNotMatch(controller,/MutationObserver|section\.hidden\s*=/);assert.match(controller,/onStepChange/);});
test("all driver steps and other personal information forms include a privacy notice",()=>{assert.match(read("components/DriverProfileWizardV273.tsx"),/<SensitiveInformationNotice purpose=\{step === 4/);for(const path of ["app/complete-profile/page.tsx","app/jobs/list/page.tsx","app/contracts/post/page.tsx","app/jobs/driver/post/page.tsx","app/login/page.tsx","app/signup/page.tsx","app/account/settings/page.tsx"])assert.match(read(path),/<SensitiveInformationNotice purpose=/);});
test("driver portal hero is before private profile summary",()=>{const source=read("app/driver-portal/page.tsx");assert.ok(source.indexOf("Find a driver or build your profile")<source.indexOf("<OwnDriverProfileCard"));assert.match(source,/<OwnDriverProfileCard darkMode=\{darkMode\} compact/);});
test("verification entry is account aware and does not offer unsupported OTP", () => {
  const source=read("app/verify/page.tsx");
  assert.match(source, /from\("verification_requests"\)/);
  assert.match(source, /status==="verified"/);
  assert.match(source, /\["pending","under_review"\]/);
  assert.doesNotMatch(source, /verifyOtp|sendOtp|Check verification status|Company registration document/);
  assert.match(source, /accountCheck === "ready"/);
  assert.match(source, /step==="details"\?<form onSubmit=\{advance\}/);
  assert.match(source, /step!=="documents"/);
});
test("notification bubble cannot cover posting or verification forms", () => {
  const source=read("components/NotificationCenter.tsx");
  assert.match(source,/if \(!signedIn \|\| !user \|\| formRoute\) return/);
  assert.match(source,/if \(authLoading \|\| !signedIn \|\| formRoute/);
});

test("manual identity uses protected RPC and no SMS prerequisite",()=>{const source=read("app/verify/page.tsx");assert.match(source,/loadlink_submit_identity_with_contact/);assert.match(source,/p_document_number: documentNumber/);assert.doesNotMatch(source,/!user\.phone_confirmed_at\|\|!user\.phone/);assert.match(read("app/admin/verifications/page.tsx"),/loadlink_review_manual_identity/);});
test("driver readiness requires email and current evidence, not unsupported OTP",()=>{assert.doesNotMatch(read("components/DriverVerificationPanel.tsx"),/verifyOtp|Send SMS code/);assert.match(read("lib/driverVerification.ts"),/emailVerified && value.identityReady/);});
