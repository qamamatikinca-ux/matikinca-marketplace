// SMS provider integration is intentionally suspended. No OTP can be sent or accepted.
export const dynamic="force-dynamic";
function disabled(){return Response.json({error:"SMS verification is not enabled."},{status:410,headers:{"Cache-Control":"private, no-store"}})}
export async function GET(){return disabled()}
export async function POST(){return disabled()}
