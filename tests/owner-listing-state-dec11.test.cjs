const test=require("node:test"); const assert=require("node:assert/strict"); const fs=require("node:fs");
const source=fs.readFileSync("app/my-posts/page.tsx","utf8");
const match=source.match(/function postStateLabel\(listing: MyListing, now = Date\.now\(\)\) \{[\s\S]*?\n\}/);
assert.ok(match,"owner listing state helper exists");
const classify=new Function(match[0].replace("listing: MyListing","listing")+"; return postStateLabel;")();
const base={status:"active",moderation_status:"approved",lifecycle_status:"live",stock_status:"available"};
const cases=[
[{}, "Live"],[{moderation_status:"pending"},"Submitted"],[{moderation_status:"rejected"},"Needs changes"],
[{lifecycle_status:"draft"},"Draft"],[{lifecycle_status:null},"Not published"],[{status:"closed"},"Closed"],[{status:"filled"},"Filled"],
[{stock_status:"sold"},"Sold"],[{stock_status:"reserved"},"Reserved"],[{stock_status:"removed"},"Hidden"],[{stock_status:"unavailable"},"Unavailable"],
[{stock_status:"leased"},"Leased"],[{stock_status:"archived"},"Archived"],[{stock_status:"expired"},"Expired"],[{stock_status:"paused"},"Paused"],
[{expires_at:"2025-01-01"},"Expired"],[{expires_at:"not a date"},"Expired"],[{expires_at:"2099-01-01"},"Live"],[{status:null},"Not published"]
];
for(const [delta,want] of cases)test("Owner listing state: "+JSON.stringify(delta)+" -> "+want,()=>assert.equal(classify({...base,...delta},Date.parse("2026-12-11")),want));
test("active list and count use the same classification",()=>{assert.match(source,/filter === "active"\) return \["Live", "Reserved"\]\.includes\(postStateLabel\(listing\)\)/);assert.match(source,/activeCount = listings\.filter\(\(item\) => \["Live", "Reserved"\]\.includes\(postStateLabel\(item\)\)\)/);});
