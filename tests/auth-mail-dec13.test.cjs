const test=require("node:test"), assert=require("node:assert/strict"), fs=require("node:fs"), ts=require("typescript"), vm=require("node:vm");
const e={};vm.runInNewContext(ts.transpileModule(fs.readFileSync("lib/authMailFeedback.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:e});
test("email provider failures are not blamed on user's connection",()=>{const m=e.mailErrorMessage({status:500,code:"unexpected_failure",message:"535 secret@example.com"},"recovery");assert.match(m,/email service is temporarily unavailable/);assert.doesNotMatch(m,/535|secret@example.com/);});
test("recovery does not expose a missing account",()=>assert.equal(e.mailErrorMessage({code:"user_not_found",status:400},"recovery"),e.recoveryAccepted));
test("confirmation uses same neutral response for unknown account",()=>assert.equal(e.mailErrorMessage({code:"user_not_found"},"confirmation"),e.confirmationAccepted));
test("expired security token and rate limit have distinct messages",()=>{assert.match(e.mailErrorMessage({code:"captcha_failed"},"recovery"),/expired/);assert.match(e.mailErrorMessage({status:429},"recovery"),/Too many/);});
test("PIN recovery is existing-account only and supplies captcha",()=>assert.match(fs.readFileSync("app/auth/mfa/page.tsx","utf8"),/shouldCreateUser: false, captchaToken/));
test("password recovery calls only recovery API",()=>{const s=fs.readFileSync("app/forgot-password/page.tsx","utf8");assert.match(s,/resetPasswordForEmail/);assert.doesNotMatch(s,/signUp\(|signInWithOtp\(/);});
