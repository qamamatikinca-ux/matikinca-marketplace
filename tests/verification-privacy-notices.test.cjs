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
