// Run only against a dedicated, explicitly authorised staging environment.
import http from 'k6/http';
import { check } from 'k6';
import { sleep } from 'k6';
const base=__ENV.STAGING_URL;
if(!base||__ENV.CONFIRM_STAGING_LOAD_TEST!=='yes'||base.includes('matikinca-marketplace.vercel.app'))throw Error('Dedicated staging URL and explicit confirmation required; do not load-test production.');
export const options={stages:[{duration:'2m',target:100},{duration:'3m',target:500},{duration:'3m',target:1000},{duration:'5m',target:1000},{duration:'2m',target:0}],thresholds:{http_req_failed:['rate<0.01'],http_req_duration:['p(95)<1500'],checks:['rate>0.99']}};
export default function(){const r=http.get(base+'/api/job-listings',{timeout:'10s'});check(r,{'public feed responds':x=>x.status===200,'feed contains rows':x=>{try{return Array.isArray(x.json('rows'))}catch{return false}}});sleep(5+Math.random()*5)}
